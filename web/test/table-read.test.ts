// @ts-expect-error: the types here are those of a browser, not of Node.
import { readFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { BLANKS, LIMITS, Trouble, decode, readText, separator, split, tabular, tidy } from '../src/io/csv'
import { Markup, lookOf, openBook, openText, readMarkup, readXlsx } from '../src/io/xlsx'

const file = (name: string) => new Uint8Array(readFileSync(new URL(`./tables/${name}`, import.meta.url)))
const trouble = (run: () => unknown) => { try { run() } catch (e) { return e instanceof Trouble ? e.code : e } return 'no error' }

/** A workbook made by hand, for what openpyxl does not write. */
function book(sheets: Record<string, string>, { strings = '', styles = '', state = {} as Record<string, string>, extra = {} as Record<string, string>, props = '' } = {}) {
  const names = Object.keys(sheets), ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  const link = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`
  const parts: Record<string, string> = {
    '_rels/.rels': `<Relationships>${link('a', 'officeDocument', 'xl/workbook.xml')}</Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0"?><workbook ${ns}>${props}<sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}"${state[n] ? ` state="${state[n]}"` : ''} r:id="s${i}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names.map((_, i) => link(`s${i}`, 'worksheet', i % 2 ? `/xl/worksheets/sheet${i}.xml` : `worksheets/sheet${i}.xml`)).join('')}${link('t', 'sharedStrings', 'sharedStrings.xml')}${link('u', 'styles', 'styles.xml')}</Relationships>`,
    'xl/sharedStrings.xml': `<sst ${ns}>${strings}</sst>`,
    'xl/styles.xml': `<styleSheet ${ns}>${styles}</styleSheet>`,
    ...extra,
  }
  names.forEach((n, i) => { parts[`xl/worksheets/sheet${i}.xml`] = sheets[n].startsWith('<') ? `<worksheet ${ns}>${sheets[n]}</worksheet>` : sheets[n] })
  return zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])), { level: 1 })
}

describe('markup', () => {
  it('steps through tags, quotes, comments and character data', () => {
    const x = new Markup(`<?xml version="1.0"?><!DOCTYPE a [<!ENTITY b "bb">]><!-- <c> --><x:row r="1" note="a > b"><c t='s'/>1 &lt; 2 &amp; &#252; &uuml;<![CDATA[<raw>]]></x:row>`)
    const seen: string[] = []
    while (x.next()) seen.push(x.kind === 'text' ? x.text : `${x.kind}:${x.tag}${x.alone ? '/' : ''}${x.attr('note') ?? ''}${x.attr('t') ?? ''}`)
    expect(seen.filter(s => s !== ']>')).toEqual(['open:rowa > b', 'open:c/s', '1 < 2 & ü ü', '<raw>', 'close:row'])
  })
  it('does not expand entities a file brings along', () => {
    const x = new Markup('<a>&lol9;</a>')
    x.next(); x.next()
    expect(x.text).toBe('&lol9;')
  })
})

describe('cells of a workbook', () => {
  it('reads shared, inline and rich text, numbers, booleans, errors and formula results', () => {
    const [g] = readXlsx(book({
      Liste: `<sheetData><row r="3"><c r="A3" t="s"><v>0</v></c><c r="C3" t="s"><v>1</v></c><c r="D3" t="inlineStr"><is><r><t>Kol</t></r><r><t>i</t></r></is></c></row>
        <row r="5"><c r="A5"><v>12.5</v></c><c r="B5" t="b"><v>1</v></c><c r="C5" t="e"><v>#N/A</v></c><c r="D5" t="str"><f>"a"</f><v>son &amp; uç</v></c><c r="E5"><f>1+1</f><v>2</v></c><c r="F5"><f>1+2</f></c></row></sheetData>`,
    }, { strings: '<si><r><rPr><b/></rPr><t>Ürün </t></r><r><t xml:space="preserve"> adı</t></r><rPh><t>yok</t></rPh></si><si><t>_x000D_Boy\n(cm)</t></si>' }))
    expect(g.rows).toEqual([['Ürün adı', null, 'Boy (cm)', 'Koli'], [12.5, true, '#N/A', 'son & uç', 2]])
    expect(g.lines).toEqual([3, 5])
    expect(g.stale).toBe(1)
  })
  it('reads cells without references and tags with a prefix', () => {
    const [g] = readXlsx(book({ A: '<x:sheetData><x:row><x:c><x:v>1</x:v></x:c><x:c><x:v>2</x:v></x:c></x:row><x:row><x:c/><x:c><x:v>4</x:v></x:c></x:row></x:sheetData>' }))
    expect(g.rows).toEqual([[1, 2], [null, 4]])
  })
  it('understands number formats', () => {
    expect([lookOf(9), lookOf(14), lookOf(0), lookOf(164, '0.0" kg"'), lookOf(164, '#,##0.00\\ \\c\\m'), lookOf(164, '0.0%'), lookOf(164, 'dd.mm.yyyy'), lookOf(164, '[Red]#,##0;-#,##0'), lookOf(164, 'General')])
      .toEqual(['%', 'date', '', 'kg', 'cm', '%', 'date', '', ''])
    const styles = '<numFmts><numFmt numFmtId="164" formatCode="0.0&quot; kg&quot;"/></numFmts><cellStyleXfs><xf numFmtId="9"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="10"/><xf numFmtId="14"/></cellXfs>'
    const [g] = readXlsx(book({ A: '<sheetData><row r="1"><c r="A1" s="1"><v>12.5</v></c><c r="B1" s="2"><v>0.953</v></c><c r="C1" s="3"><v>46370</v></c><c r="D1" s="0"><v>7</v></c></row></sheetData>' }, { styles }))
    expect(g.rows).toEqual([['12.5 kg', '95.3%', '2026-12-14', 7]])
  })
  it('keeps merged cells, hidden rows and hidden sheets apart', () => {
    const one = '<sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>'
    const grids = readXlsx(book({
      Bir: '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row><row r="2" hidden="1"><c r="B2"><v>2</v></c></row><row r="9"/><row r="10"><c r="B10"><v>3</v></c></row></sheetData><mergeCells><mergeCell ref="A1:A10"/><mergeCell ref="C5:D5"/></mergeCells>',
      Gizli: one, Boş: '<sheetData/>', Uç: one,
    }, { state: { Gizli: 'veryHidden' } }))
    expect(grids.map(g => g.name)).toEqual(['Bir', 'Uç'])
    expect(grids[0].merged).toEqual([[0, 0, 2, 0]])
    expect(grids[0].hidden).toEqual([1])
    expect(readXlsx(book({ Gizli: one }, { state: { Gizli: 'hidden' } })).map(g => g.name)).toEqual(['Gizli'])
  })
  it('stops at the limits and says so', () => {
    const rows = Array.from({ length: LIMITS.rows + 5 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c>${i ? '' : '<c r="GR1"><v>200</v></c><c r="GS1"><v>201</v></c><c r="XFD1"><v>9</v></c>'}</row>`).join('')
    const [g] = readXlsx(book({ A: `<sheetData>${rows}</sheetData><mergeCells><mergeCell ref="A2:B2"/></mergeCells>` }))
    expect(g.rows).toHaveLength(LIMITS.rows)
    expect(g.rows[0]).toHaveLength(LIMITS.columns)
    expect([g.cutRows, g.cutColumns, g.merged]).toEqual([true, true, [[1, 0, 1, 1]]])
  })
  it('reads the same list as text, as formulas with results and in a file of LibreOffice', () => {
    const [g] = openBook(file('formul.xlsx'))
    expect(g.rows[1]).toEqual(['Gardırop paketi', 185.5, 55, 17, 40, '87 kg', 3480])
    expect(g.rows[4]).toEqual(['Toplam', null, null, null, 250, null, 10230])
    expect(g.stale).toBe(0)
    expect(openBook(file('formul-sonucsuz.xlsx'))[0].stale).toBe(5)
  })
})

describe('files that cannot be read', () => {
  const good = file('tekstil-tr.xlsx')
  it.each<[string, () => Uint8Array, string]>([
    ['nothing', () => new Uint8Array(), 'empty'],
    ['random bytes', () => new Uint8Array(3000).map((_, i) => (i * 7919) % 251), 'unknown'],
    ['a workbook that was cut off', () => good.slice(0, good.length * 0.7), 'broken'],
    ['a zip without a workbook', () => zipSync({ 'a.txt': strToU8('a') }), 'unknown'],
    ['a Word file', () => zipSync({ '_rels/.rels': strToU8('<Relationships><Relationship Id="1" Type="x/officeDocument" Target="word/document.xml"/></Relationships>'), 'word/document.xml': strToU8('<a/>') }), 'word'],
    ['a file of LibreOffice', () => file('liste.ods'), 'ods'],
    ['a file of Numbers', () => zipSync({ 'Index/Document.iwa': strToU8('a') }), 'numbers'],
    ['a binary workbook', () => zipSync({ '_rels/.rels': strToU8('<Relationships><Relationship Id="1" Type="x/officeDocument" Target="xl/workbook.bin"/></Relationships>'), 'xl/workbook.bin': strToU8('a') }), 'xlsb'],
    ['Excel 97', () => file('eski.xls'), 'xls'],
    ['a password', () => new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(500).fill(0), ...[...'EncryptedPackage'].flatMap(c => [c.charCodeAt(0), 0]), 0, 0]), 'locked'],
    ['a PDF', () => strToU8('%PDF-1.7 ...'), 'pdf'],
    ['a workbook without content', () => book({ A: '<sheetData/>' }), 'empty'],
    ['a sheet that ends in the middle', () => book({ A: '<worksheet><sheetData><row r="1"><c r="A1"><v>1</v>'.replace('<worksheet>', ' <worksheet>') }), 'broken'],
    ['blank text', () => strToU8(' \n\n \t\n'), 'empty'],
  ])('%s', (_, make, code) => expect(trouble(() => openBook(make()))).toBe(code))

  it('a file that is too large', () => expect(trouble(() => openBook(new Uint8Array(LIMITS.file + 1)))).toBe('big'))

  /** Writes another unpacked size into the directory of the archive. */
  const lie = (zip: Uint8Array, part: string, size: number) => {
    const out = zip.slice(), v = new DataView(out.buffer), name = strToU8(part)
    for (let i = 0; i < out.length - 46; i++) if (v.getUint32(i, true) === 0x02014b50 && name.every((b, k) => out[i + 46 + k] === b)) v.setUint32(i + 24, size, true)
    return out
  }
  const big = book({ A: `<sheetData>${Array.from({ length: 12000 }, (_, i) => `<row><c><v>${Math.sin(i)}</v></c></row>`).join('')}</sheetData>` })
  it('an archive that unpacks to more than is allowed', () => expect(trouble(() => openBook(lie(big, 'xl/worksheets/sheet0.xml', LIMITS.unpacked + 1)))).toBe('bomb'))
  it('an archive that says less than it holds', () => expect(trouble(() => openBook(lie(big, 'xl/worksheets/sheet0.xml', 2000)))).toBe('broken'))
})

describe('text', () => {
  it('knows UTF-8, UTF-16 and the Turkish code page', () => {
    const turkish = new Uint8Array([0xdc, 0x72, 0xfc, 0x6e, 0x3b, 0xdd, 0xfe, 0x3b, 0xd0, 0xf0, 0x3b, 0xdf])
    expect(decode(turkish)).toBe('Ürün;İş;Ğğ;ß')
    expect(decode(strToU8('\ufeffÜrün'))).toBe('Ürün')
    expect(decode(new Uint8Array([0xff, 0xfe, 0xdc, 0, 0x5e, 1]))).toBe('ÜŞ')
    expect(decode(new Uint8Array([0xfe, 0xff, 0, 0xdc, 1, 0x5e]))).toBe('ÜŞ')
  })
  it('cuts quoted cells, doubled quotes and line breaks in cells', () => {
    expect(split('a;"b;1";"c ""x"" d"\r\n"zwei\nZeilen";2;\n', ';')).toEqual([['a', 'b;1', 'c "x" d'], ['zwei\nZeilen', '2', '']])
    // Inches: a quote in the middle of a cell or one that is never closed is part of the text.
    expect(split('24" monitör\t5\n"açık\t6', '\t')).toEqual([['24" monitör', '5'], ['"açık', '6']])
  })
  it.each([['a\tb\n1\t2', '\t'], ['a;b;c\n1,5;2,5;3', ';'], ['a,b,c\n1.5,2.5,3', ','], ['a|b\n1|2', '|'], ['Ad,Ölçü\nKoli,"1,5"\n', ','], ['bir cümle', ''], ['Çay    60x40x40    13\nKahve    60x40x40    13,5', BLANKS], ['Ad;  Kg\nÇay;  13,5\nKahve;  14', ';']])('guesses the separator of %j', (text, sep) => expect(separator(text)).toBe(sep))
  it('keeps empty columns, drops empty rows and counts lines like a spreadsheet', () => {
    const g = readText('\n;;b;\n\n1;;2\n')
    expect(g.rows).toEqual([[null, null, 'b'], ['1', null, '2']])
    expect(g.lines).toEqual([2, 4])
  })
  it('honours the line that names the separator', () => expect(readText('sep=|\na|b;c\n').rows).toEqual([['a', 'b;c']]))
  it('reads rows lined up with blanks, as copied from a PDF', () => expect(readText('Ürün adı   Koli   Kg\nHavlu   72   16').rows).toEqual([['Ürün adı', 'Koli', 'Kg'], ['Havlu', '72', '16']]))
  it('lets a line begin a little further in, or lack its first cell', () => {
    expect(readText('No   Ad      Kg\n 9   Havlu   12,5\n10   Bornoz  14\n         Çarşaf  16').rows).toEqual([['No', 'Ad', 'Kg'], ['9', 'Havlu', '12,5'], ['10', 'Bornoz', '14'], [null, 'Çarşaf', '16']])
  })
  it('cleans cells', () => expect(tidy(' \u00a0a\u200b\t b\ufeff ')).toBe('a b'))
  it('stops at the limits', () => {
    const g = readText('x\n'.repeat(LIMITS.rows + 1) + '1;'.repeat(300))
    expect([g.rows.length, g.cutRows]).toEqual([LIMITS.rows, true])
    expect(readText(`${'1;'.repeat(300)}\n${'1;'.repeat(300)}`)).toMatchObject({ cutColumns: true })
    expect(tidy('x'.repeat(9000))).toHaveLength(LIMITS.cell)
  })
  it.each([['Havlu\t72', true], ['a;1\nb;2', true], ['72', false], ['Merhaba, 3 gibi oradayım.', false], ['bir\tiki', false], ['Tel. 5\nAdres, no 3', false]])('%j is a table: %s', (text, is) => expect(tabular(text)).toBe(is))
})

describe('tables in HTML and old XML', () => {
  it('reads what Excel and Outlook put on the clipboard', () => {
    const [g] = openText(`<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><style>td{color:red}</style></head><body><table>
      <tr><td rowspan=2>&Uuml;r&uuml;n</td><td colspan="2">&Ouml;l&ccedil;&uuml;</td></tr><tr><td>En</td><td>Boy</td></tr>
      <tr><td><p>Havlu<br>beyaz</p></td><td x:num="0.4">0,40 m</td><td align=right x:num>60</td></tr><tr style='display:none'><td>gizli<td>1<td>2</tr></table></body></html>`)
    expect(g.rows).toEqual([['Ürün', 'Ölçü'], [null, 'En', 'Boy'], ['Havlu beyaz', 0.4, 60], ['gizli', '1', '2']])
    expect(g.merged).toEqual([[0, 0, 1, 0], [0, 1, 0, 2]])
    expect(g.hidden).toEqual([3])
  })
  it('takes the number behind the text, but shows dates and percentages as they are', () => {
    expect(openText('<table><tr><td x:num="46370">14.12.2026</td><td x:num="0.953">95%</td><td sdval="1152.5" sdnum="1055;">1.152,50</td><td>1.152,50</td></tr></table>')[0].rows).toEqual([['14.12.2026', '95%', 1152.5, '1.152,50']])
  })
  it('reads a table inside a table on its own', () => expect(readMarkup('<table><tr><td>dış<table><tr><td>iç</td></tr></table></td><td>2</td></tr></table>').map(g => g.rows)).toEqual([[['iç']], [['dış', '2']]]))
  it('reads the XML of Excel 2003', () => {
    const [g] = openText(`<?xml version="1.0"?><Workbook xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Liste"><Table>
      <Row ss:Index="3"><Cell><Data ss:Type="String">Ürün</Data></Cell><Cell ss:Index="3"><Data ss:Type="Number">1.5</Data></Cell></Row></Table></Worksheet></Workbook>`)
    expect(g).toMatchObject({ name: 'Liste', rows: [['Ürün', null, 1.5]], lines: [3] })
  })
  it('bounds spans', () => expect(readMarkup('<table><tr><td rowspan=999999999>a</td></tr><tr><td colspan=999999999>b</td></tr></table>')[0].rows).toEqual([['a'], [null, 'b']]))
})
