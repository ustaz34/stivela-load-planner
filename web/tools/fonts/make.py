"""Makes the fonts that the PDF report embeds.

The program's own web fonts are variable and split by script. A PDF needs plain TrueType,
so every face the report uses becomes one small static file with Latin, Latin Extended,
Cyrillic and the Greek letters of formulas together. The condensed faces get figures of equal
width, because they set the numbers in tables; Cyrillic gets the Russian letter forms instead of the Bulgarian ones the
font starts with. Run it again only when a face or a weight changes:

    python3 -m venv /tmp/fonts && /tmp/fonts/bin/pip install fonttools brotli skia-pathops
    /tmp/fonts/bin/python web/tools/fonts/make.py

Sofia Sans and Sofia Sans Condensed: SIL Open Font License 1.1, no reserved font name. The
licence text goes along with the files.
"""
import shutil
import struct
import unicodedata
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.filterPen import DecomposingFilterPen
from fontTools.pens.roundingPen import RoundingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables.DefaultTable import DefaultTable
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2] / 'src'
SOURCE = ROOT / 'styles' / 'fonts'
OUT = ROOT / 'report' / 'fonts'
SCRIPTS = ['latin', 'latin-ext', 'cyrillic', 'greek']
# Names in Greek are set as pictures, like those in any other script the fonts do not know.
GREEK = 'αβμ'
FACES = [
    # file, web font, weight, family, style, figures of equal width
    ('sans', 'sofia-sans', 400, 'Sofia Sans', 'Regular', False),
    ('sans-bold', 'sofia-sans', 700, 'Sofia Sans', 'Bold', False),
    ('narrow', 'sofia-sans-condensed', 450, 'Sofia Sans Condensed', 'Regular', True),
    ('narrow-bold', 'sofia-sans-condensed', 700, 'Sofia Sans Condensed', 'Bold', True),
]
DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
# Pairs closer to zero than this cannot be seen in print.
LEAST_KERN = 8


def kerning(font):
    """All pairs of the kern feature, written out glyph by glyph."""
    table = font['GPOS'].table
    lookups = sorted({i for r in table.FeatureList.FeatureRecord if r.FeatureTag == 'kern' for i in r.Feature.LookupListIndex})
    names, out = font.getGlyphOrder(), {}
    step = lambda v: getattr(v, 'XAdvance', 0) or 0
    for i in lookups:
        # The first subtable that knows a pair decides it.
        seen = {}
        for s in table.LookupList.Lookup[i].SubTable:
            s = s.ExtSubTable if s.LookupType == 9 else s
            if s.Format == 1:
                for a, second in zip(s.Coverage.glyphs, s.PairSet):
                    for r in second.PairValueRecord:
                        seen.setdefault((a, r.SecondGlyph), step(r.Value1))
            else:
                first, last = s.ClassDef1.classDefs, s.ClassDef2.classDefs
                for a in s.Coverage.glyphs:
                    row = s.Class1Record[first.get(a, 0)].Class2Record
                    for b in names:
                        seen.setdefault((a, b), step(row[last.get(b, 0)].Value1))
        for pair, v in seen.items():
            out[pair] = out.get(pair, 0) + v
    return out


def class_table(first, values):
    return struct.pack('>HH', first, len(values)) + struct.pack(f'>{len(values)}H', *values)


def kern_subtable(pairs, gid):
    """Format 2 of the TrueType kern table: glyphs with equal pairs share a row or a column."""
    left, right = {}, {}
    for (a, b), v in pairs.items():
        left.setdefault(a, {})[b] = v
        right.setdefault(b, {})[a] = v
    sort = lambda side: sorted({tuple(sorted(r.items())) for r in side.values()})
    rows = [()] + sort(left)
    columns = [()] + sort(right)
    row_of = {a: rows.index(tuple(sorted(r.items()))) for a, r in left.items()}
    column_of = {b: columns.index(tuple(sorted(r.items()))) for b, r in right.items()}
    width = 2 * len(columns)
    head = 14
    array = head
    cells = bytearray(len(rows) * width)
    for (a, b), v in pairs.items():
        struct.pack_into('>h', cells, row_of[a] * width + column_of[b] * 2, v)
    span = lambda side: (min(gid[g] for g in side), max(gid[g] for g in side))
    (l0, l1), (r0, r1) = span(left), span(right)
    by_gid = {n: g for g, n in gid.items()}
    lefts = class_table(l0, [array + row_of.get(by_gid[g], 0) * width for g in range(l0, l1 + 1)])
    rights = class_table(r0, [column_of.get(by_gid[g], 0) * 2 for g in range(r0, r1 + 1)])
    body = bytes(cells) + lefts + rights
    return struct.pack('>HHHHHHH', 0, head + len(body), 0x0201, width, array + len(cells), array + len(cells) + len(lefts), array) + body


def extras(glyf, cmap, glyphs, widths):
    """Signs the web fonts lack, made from signs they have."""
    def make(cp, parts, width):
        pen = TTGlyphPen(None)
        for name, matrix in parts:
            glyphs[name].draw(DecomposingFilterPen(TransformPen(RoundingPen(pen), matrix), glyphs))
        name = f'uni{cp:04X}'
        glyf[name], cmap[cp], widths[name] = pen.glyph(), name, width

    def middle(name):
        pen = BoundsPen(glyphs)
        glyphs[name].draw(pen)
        x0, y0, x1, y1 = pen.bounds
        return (x0 + x1) / 2, (y0 + y1) / 2, y1 - y0
    minus, up = cmap[0x2212], cmap[0x2191]
    bar_x, bar_y, bar = middle(minus)
    for cp, sign in ((0x2264, 'less'), (0x2265, 'greater')):
        x, y, tall = middle(sign)
        lift = 1.5 * bar
        make(cp, [(sign, Transform(1, 0, 0, 1, 0, lift)), (minus, Transform(1, 0, 0, 1, x - bar_x, y - tall / 2 - bar_y))], widths[sign])
    x, y, long = middle(up)
    for cp, turn in ((0x2190, 1), (0x2192, -1)):
        wide = round(long + 80)
        make(cp, [(up, Transform(0, turn, -turn, 0, wide / 2 + turn * y, bar_y - turn * x))], wide)
    for cp in (0x2009, 0x202F):
        make(cp, [], 190)


def face(file, source, weight, family, style, even):
    fonts = []
    for script in SCRIPTS:
        f = TTFont(SOURCE / f'{source}-{script}-wght-normal.woff2')
        fonts.append(instancer.instantiateVariableFont(f, {'wght': weight}, overlap=instancer.OverlapMode.REMOVE))
    glyf, widths, cmap, pairs = {}, {}, {}, {}
    for f in fonts:
        glyphs, shapes = f.getGlyphSet(), {}
        for cp, name in f.getBestCmap().items():
            if cp in cmap or unicodedata.category(chr(cp)) in ('Cc', 'Cf') or (0x370 <= cp < 0x400 and chr(cp) not in GREEK):
                continue
            shape = name + '.loclRUS' if name + '.loclRUS' in glyphs else name
            shapes[shape] = name
            width = round(glyphs[shape].width)
            # The font's own even figures are set very wide; its normal ones on one width suit
            # narrow columns better.
            even_width = round(max(glyphs[d].width for d in DIGITS)) if even and name in DIGITS else width
            pen = TTGlyphPen(None)
            glyphs[shape].draw(DecomposingFilterPen(TransformPen(RoundingPen(pen), (1, 0, 0, 1, (even_width - width) // 2, 0)), glyphs))
            glyf[name], widths[name], cmap[cp] = pen.glyph(), even_width, name
        for (a, b), v in kerning(f).items():
            if a in shapes and b in shapes:
                pairs.setdefault((shapes[a], shapes[b]), v)
    if even:
        pairs = {k: v for k, v in pairs.items() if not (k[0] in DIGITS and k[1] in DIGITS)}
    # Letters with marks that came from different files are spaced like their plain letters.
    plain = {}
    for cp, name in cmap.items():
        base = {0x131: 'i'}.get(cp) or unicodedata.normalize('NFD', chr(cp))[0]
        plain[name] = cmap.get(ord(base), name)
    for a in list(glyf):
        for b in list(glyf):
            if (a, b) not in pairs and (plain[a], plain[b]) in pairs:
                pairs[a, b] = pairs[plain[a], plain[b]]
    pairs = {k: v for k, v in pairs.items() if abs(v) >= LEAST_KERN and k[0] in glyf and k[1] in glyf}

    latin = fonts[0]
    extras(glyf, cmap, latin.getGlyphSet(), widths)
    pen = TTGlyphPen(None)
    latin.getGlyphSet()['.notdef'].draw(RoundingPen(pen))
    glyf['.notdef'], widths['.notdef'] = pen.glyph(), round(latin.getGlyphSet()['.notdef'].width)
    order = ['.notdef'] + sorted(set(cmap.values()), key=lambda n: min(c for c, m in cmap.items() if m == n))
    gid = {n: i for i, n in enumerate(order)}

    b = FontBuilder(latin['head'].unitsPerEm, isTTF=True)
    b.setupGlyphOrder(order)
    b.setupCharacterMap(cmap)
    b.setupGlyf({n: glyf[n] for n in order})
    b.setupHorizontalMetrics({n: (widths[n], getattr(glyf[n], 'xMin', 0) or 0) for n in order})
    b.setupHorizontalHeader(ascent=latin['hhea'].ascent, descent=latin['hhea'].descent)
    os2 = latin['OS/2']
    b.setupOS2(usWeightClass=weight, fsType=0, sTypoAscender=os2.sTypoAscender, sTypoDescender=os2.sTypoDescender, sTypoLineGap=0,
               usWinAscent=os2.usWinAscent, usWinDescent=os2.usWinDescent, sCapHeight=os2.sCapHeight, sxHeight=os2.sxHeight)
    b.setupNameTable({'familyName': family, 'styleName': style, 'psName': f'{family.replace(" ", "")}-{style}',
                      'copyright': latin['name'].getDebugName(0), 'licenseDescription': 'SIL Open Font License, Version 1.1', 'licenseInfoURL': 'https://openfontlicense.org'})
    b.setupPost(keepGlyphNames=False)
    cyrillic = lambda n: any(0x400 <= c < 0x530 for c, m in cmap.items() if m == n)
    script = {n: cyrillic(n) for n in order}
    parts = [{k: v for k, v in pairs.items() if (script[k[0]] or script[k[1]]) == c} for c in (False, True)]
    kern = DefaultTable('kern')
    kern.data = struct.pack('>HH', 0, 2) + b''.join(kern_subtable(p, gid) for p in parts)
    b.font['kern'] = kern
    b.font['head'].created = b.font['head'].modified = 0
    b.font.recalcTimestamp = False
    path = OUT / f'{file}.ttf'
    b.save(path)
    print(f'{path.name}: {len(order)} glyphs, {len(pairs)} pairs, {path.stat().st_size} bytes')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for f in FACES:
        face(*f)
    shutil.copy(SOURCE / 'OFL.txt', OUT / 'OFL.txt')
