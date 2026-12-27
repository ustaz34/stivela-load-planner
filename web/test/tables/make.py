#!/usr/bin/env python3
"""Packing lists for the tests of the table import. All firms, orders and quantities are
invented; sizes and weights follow published packing data. Run: python3 make.py
With --office LibreOffice also makes the files only a spreadsheet program can write."""
import datetime, shutil, subprocess, sys, tempfile
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

HERE = Path(__file__).parent
BOLD = Font(bold=True)


def put(ws, row, values, col=1, bold=False):
    for i, v in enumerate(values):
        if v is None:
            continue
        c = ws.cell(row=row, column=col + i, value=v)
        if bold:
            c.font = BOLD
            c.fill = PatternFill('solid', fgColor='DDDDDD')
            c.alignment = Alignment(wrap_text=True, horizontal='center')


def textile_tr():
    """Çeki listesi of a textile exporter: letterhead, carton numbers, pieces per carton."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'ÇEKİ LİSTESİ'
    ws.merge_cells('A1:L1')
    ws['A1'] = 'ÖRNEK TEKSTİL SANAYİ VE TİCARET LTD. ŞTİ.'
    ws.merge_cells('A2:L2')
    ws['A2'] = 'ÇEKİ LİSTESİ'
    ws['A4'] = 'FATURA NO: ORN2026000123'
    ws['H4'] = 'TARİH: 14.12.2026'
    ws['A5'] = 'ALICI: Beispiel Textil GmbH, Köln'
    put(ws, 7, ['KOLİ NO', 'STOK KODU', 'ÜRÜN ADI', 'RENK', 'KOLİ İÇİ\nADET', 'KOLİ\nADEDİ', 'TOPLAM\nADET', 'KOLİ ÖLÇÜSÜ (CM)', 'NET KG', 'BRÜT KG', 'T. NET', 'T. BRÜT'], bold=True)
    rows = [('152.01', 'Tişört', 'BEYAZ', 65, 72, '60x40x35', 13.9, 15), ('152.02', 'Tişört', 'SİYAH', 65, 180, '60x40x35', 13.9, 15),
            ('153.10', 'Sweatshirt', 'GRİ', 24, 144, '60x40x40', 11.1, 12), ('201.44', 'Havlu', 'EKRU', 30, 72, '60 x 40 x 40', 15, 16),
            ('310.07', 'Kot pantolon', 'İNDİGO', 20, 210, '60*40*30', 12.2, 13), ('410.33', 'Nevresim takımı', 'MAVİ', 10, 144, '60X40X30 CM', 9.1, 10),
            ('500.12', 'Çorap', 'KARIŞIK', 120, 112, '40x30x30', 4.6, 5)]
    r, no = 8, 1
    for code, name, color, inner, qty, size, net, gross in rows:
        put(ws, r, [f'{no}-{no + qty - 1}', code, name, color, inner, qty, inner * qty, size, net, gross, net * qty, gross * qty])
        no += qty
        r += 1
    put(ws, r, ['TOPLAM', None, None, None, None, sum(x[4] for x in rows), sum(x[3] * x[4] for x in rows), None, None, None, sum(x[6] * x[4] for x in rows), sum(x[7] * x[4] for x in rows)], bold=True)
    ws.cell(row=r + 2, column=1, value='Toplam koli adedi ve ağırlıklar tarafımızca kontrol edilmiştir.')
    ws.cell(row=r + 4, column=9, value='KAŞE / İMZA')
    wb.save(HERE / 'tekstil-tr.xlsx')


def appliances_tr():
    """Two heading rows with merged groups, millimetres, numbers stored as text, stops merged downwards."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Sevkiyat'
    ws['A1'] = 'Sevkiyat planı 51. hafta'
    for ref in ['A3:A4', 'B3:B4', 'C3:C4', 'D3:F3', 'G3:G4', 'H3:I3', 'J3:J4', 'K3:K4', 'L3:L4', 'J5:J9', 'J10:J14']:
        ws.merge_cells(ref)
    put(ws, 3, ['Sıra', 'Stok Kodu', 'Malzeme Açıklaması', 'Ambalaj Ölçüleri (mm)', None, None, 'Miktar', 'Brüt Ağırlık (kg)', None, 'Varış Yeri', 'Dik Taşınmalı', 'İstif (kat)'], bold=True)
    put(ws, 4, ['En', 'Boy', 'Yükseklik'], col=4, bold=True)
    put(ws, 4, ['Birim', 'Toplam'], col=8, bold=True)
    rows = [('7001', 'Kombi buzdolabı 191 cm', 580, 630, 1910, 16, '59', 'E', 1), ('7002', 'Çamaşır makinesi 8 kg', 600, 650, 880, 27, '71', 'E', 3),
            ('7003', 'Bulaşık makinesi 60 cm', 644, 661, 889, 18, '45,6', 'E', 3), ('7004', 'Ankastre fırın 60 cm', 660, 660, 655, 12, '33,2', 'E', 4),
            ('7005', 'Tost makinesi 4\'lü koli', 410, 600, 330, 65, '13,6', 'H', 7), ('7001', 'Kombi buzdolabı 191 cm', 580, 630, 1910, 16, '59', 'E', 1),
            ('7006', 'Kurutma makinesi 8 kg', 585, 650, 880, 12, '41,5', 'E', 3), ('7007', 'Mikrodalga fırın', 568, 578, 340, 20, '20,8', 'E', 5),
            ('7008', 'Elektrikli süpürge', 365, 570, 380, 12, '9,6', 'H', 9), ('7009', 'Türk kahvesi makinesi', 330, 348, 520, 30, '9', 'E', 8)]
    for i, (code, name, w, l, h, qty, kg, up, stack) in enumerate(rows):
        put(ws, 5 + i, [i + 1, code, name, w, l, h, qty, kg, round(float(kg.replace(',', '.')) * qty, 1), 'Hamburg' if i == 0 else 'Rotterdam' if i == 5 else None, up, stack])
    put(ws, 15, [None, None, 'Genel Toplam', None, None, None, sum(x[5] for x in rows), None, round(sum(float(x[6].replace(',', '.')) * x[5] for x in rows), 1)], bold=True)
    wb.save(HERE / 'beyaz-esya-tr.xlsx')


def catalogue_tr():
    """Four mistakes real lists make: millimetres among centimetres, net above
    gross, the weight of one piece instead of the carton."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Katalog'
    put(ws, 1, ['ÜRÜN ADI', 'KOLİ İÇİ ADET', 'NET KG', 'BRÜT KG', 'EN', 'BOY', 'YÜKSEKLİK', 'KOLİ ADEDİ'], bold=True)
    rows = [('Ekmek kızartma makinesi', 6, 1.64, 1.85, 614, 356, 458, 40), ('Izgara ve tost makinesi', 4, 3.6, 3.3, 41, 60, 33, 60), ('Granit ızgara', 4, 3.4, 13.6, 41, 60, 33, 65),
            ('Çay makinesi', 4, 7, 8, 44, 44, 40, 25), ('Elektrikli süpürge', 1, 8.4, 9.6, 36.5, 57, 38, 12), ('Mini fırın 50 L', 1, 15.9, 17.3, 51, 63, 37.5, 24), ('Buharlı ütü', 6, 8.9, 9.8, 33, 40.5, 35, 60)]
    for i, x in enumerate(rows):
        put(ws, 2 + i, x)
    wb.save(HERE / 'katalog-tr.xlsx')


def packing_list_en():
    """English packing list: weights are totals of the line, volume column, text numbers."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'PACKING LIST'
    ws.merge_cells('A1:I1')
    ws['A1'] = 'EXAMPLE EXPORT CO.'
    ws.merge_cells('A2:I2')
    ws['A2'] = 'PACKING LIST'
    ws['A3'] = 'Invoice No.: EX-2026-0457'
    ws['G3'] = 'Date: 2026-12-14'
    ws['A4'] = 'Port of loading: Izmir'
    put(ws, 6, ['C/NO.', 'DESCRIPTION OF GOODS', 'QTY (PCS)', 'PCS/CTN', 'CTNS', 'N.W. (KGS)', 'G.W. (KGS)', 'CARTON SIZE (CM)', 'MEAS. (CBM)'], bold=True)
    rows = [('T-shirts, 100% cotton', 65, 100, 60, 40, 35, 13.9, 15), ('Hooded sweatshirts', 24, 144, 60, 40, 40, 11.1, 12), ('Bath towels', 30, 72, 60, 40, 40, 15, 16),
            ('Denim trousers', 20, 210, 60, 40, 30, 12.2, 13), ('Bed linen sets', 10, 96, 60, 40, 30, 9.1, 10)]
    no, r = 1, 7
    for name, inner, ctn, l, w, h, net, gross in rows:
        put(ws, r, [f'{no}~{no + ctn - 1}', name, f'{inner * ctn:,}', inner, ctn, f'{net * ctn:,.2f}', f'{gross * ctn:,.2f}', f'{l}*{w}*{h}', round(l * w * h * ctn / 1e6, 3)])
        no += ctn
        r += 1
    put(ws, r, [None, 'GRAND TOTAL', f'{sum(x[1] * x[2] for x in rows):,}', None, sum(x[2] for x in rows), f'{sum(x[6] * x[2] for x in rows):,.2f}', f'{sum(x[7] * x[2] for x in rows):,.2f}', None, round(sum(x[3] * x[4] * x[5] * x[2] for x in rows) / 1e6, 3)], bold=True)
    ws.cell(row=r + 2, column=2, value='SAY TOTAL SIX HUNDRED TWENTY TWO CARTONS ONLY')
    wb.save(HERE / 'packing-list-en.xlsx')


def parts_de():
    """German export of an ERP system: every number is text, yes and no in German."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Lieferung'
    put(ws, 1, ['Pos.', 'Artikel-Nr.', 'Bezeichnung', 'Menge', 'ME', 'Länge [mm]', 'Breite [mm]', 'Höhe [mm]', 'Gewicht kg/Stk', 'Gesamtgewicht', 'Entladestelle', 'stapelbar', 'kippbar'], bold=True)
    de = lambda v, d=0: f'{v:,.{d}f}'.replace(',', '#').replace('.', ',').replace('#', '.')
    rows = [('10', 'KLT-6147', 'Kleinladungsträger 6147', 240, 'KLT', 594, 396, 148, 15, 'Werk Stuttgart', 'ja', 'nein'), ('20', 'KLT-6280', 'Kleinladungsträger 6280', 120, 'KLT', 594, 396, 280, 15, 'Werk Stuttgart', 'ja', 'nein'),
            ('30', 'GLT-1045', 'Großladungsträger leicht', 20, 'PAL', 1140, 790, 1045, 240, 'Werk München', 'ja', 'nein'), ('40', 'GLT-750', 'Großladungsträger schwer', 12, 'PAL', 1140, 980, 750, 450.5, 'Werk München', 'nein', 'nein'),
            ('50', 'M-0815', 'Regalpaket zerlegt', 60, 'KRT', 2060, 300, 130, 36.85, 'Werk Stuttgart', 'ja', 'ja')]
    for i, (pos, code, name, qty, me, l, w, h, kg, stop, stack, tilt) in enumerate(rows):
        put(ws, 2 + i, [pos, code, name, de(qty), me, de(l), de(w), de(h), de(kg, 2), de(kg * qty, 2), stop, stack, tilt])
    put(ws, 7, [None, None, 'Summe', de(sum(x[3] for x in rows)), None, None, None, None, None, de(sum(x[8] * x[3] for x in rows), 2)], bold=True)
    wb.save(HERE / 'teile-de.xlsx')


def pallets_de():
    """One row per pallet, no quantity column, all sizes in one cell, units in the cells."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Palettenliste'
    ws['A1'] = 'Palettenliste Tour 12'
    put(ws, 3, ['Paletten-Nr.', 'Inhalt', 'Ladungsträger', 'Maße (LxBxH)', 'Bruttogewicht', 'Entladestelle'], bold=True)
    rows = [('Granatapfel', 1834, 415, 8, 'Köln'), ('Orangen', 1944, 697, 15, 'Hannover'), ('Mandarinen', 1584, 697, 10, 'Hamburg')]
    r = 4
    for name, h, kg, n, stop in rows:
        for _ in range(n):
            put(ws, r, [r - 3, name, 'EUR-Palette', f'1200 x 800 x {h} mm', f'{kg} kg', stop])
            r += 1
    wb.save(HERE / 'paletten-de.xlsx')


def pallets_us():
    """Inches and pounds, English yes and no."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Load'
    put(ws, 1, ['Item', 'Pallets', 'L (in)', 'W (in)', 'H (in)', 'Weight (lbs)', 'Ship To', 'Stackable', 'Unit Price', 'Notes'], bold=True)
    for i, x in enumerate([('Ceramic tile', 10, 48, 40, 32, 2040, 'Newark, NJ', 'N', 480, 'fragile'), ('Bathroom sets', 8, 48, 40, 60, 620.5, 'Newark, NJ', 'Y', 910, None), ('Olive oil, 12 x 1 L', 14, 48, 32, 60, 1587, 'Baltimore, MD', 'N', 1320, None)]):
        put(ws, 2 + i, x)
    wb.save(HERE / 'pallets-us.xlsx')


def no_heading():
    wb = Workbook()
    ws = wb.active
    for i, x in enumerate([('Bornoz', 60, 40, 40, 14, 260), ('Havlu', 60, 40, 30, 13, 320), ('Nevresim', 50, 40, 35, 12, 280), ('Battaniye', 60, 50, 45, 11.5, 130), ('Yastık', 70, 50, 40, 6, 90)]):
        put(ws, 1 + i, x)
    wb.save(HERE / 'basliksiz.xlsx')


def two_sheets():
    """The invoice comes first, the packing list second, a hidden sheet third."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Fatura'
    put(ws, 1, ['Ürün', 'Miktar', 'Birim Fiyat', 'Tutar'], bold=True)
    for i, x in enumerate([('Portakal', 600, 11.2, 6720), ('Mandalina', 640, 8.4, 5376), ('Nar', 624, 6.1, 3806.4)]):
        put(ws, 2 + i, x)
    ws = wb.create_sheet('Çeki listesi')
    put(ws, 2, ['Ürün', 'Ebat', 'Kap Adedi', 'Net Kg', 'Brüt Kg'], bold=True)
    for i, x in enumerate([('Portakal', '60x40x18', 600, 9600, 10080), ('Mandalina', '40x30x18', 640, 6400, 6720), ('Nar', '50x30x13', 624, 2808, 3120)]):
        put(ws, 3 + i, x)
    put(ws, 6, ['Toplam', None, 1864, 18808, 19920])
    ws = wb.create_sheet('Hesap')
    ws.sheet_state = 'hidden'
    put(ws, 1, ['Gizli', 1, 2, 3])
    wb.save(HERE / 'iki-sayfa.xlsx')


def mixed_cartons():
    """Rows hidden by a filter, cartons with several articles in merged cells, a page heading that repeats."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Liste'
    head = ['Koli No', 'Ürün', 'Koli Adedi', 'En', 'Boy', 'Yükseklik', 'Brüt Kg']
    put(ws, 1, head, bold=True)
    put(ws, 2, ['1-10', 'Gömlek S', 10, 40, 60, 40, 12.5])
    put(ws, 3, [None, 'Gömlek M'])
    put(ws, 4, [None, 'Gömlek L'])
    for c in 'ACDEFG':
        ws.merge_cells(f'{c}2:{c}4')
    put(ws, 5, ['11-15', 'Kaban', 5, 50, 80, 45, 14])
    put(ws, 6, ['16-20', 'İptal edilen kalem', 5, 50, 80, 45, 14])
    ws.row_dimensions[6].hidden = True
    put(ws, 7, head)
    put(ws, 8, ['21-40', 'Pantolon', 20, 40, 60, 30, 13])
    wb.save(HERE / 'karma-koli-tr.xlsx')


def formulas():
    """Totals and weights as formulas. As openpyxl writes it the results are missing."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Formül'
    put(ws, 1, ['Ürün', 'Uzunluk (cm)', 'Genişlik (cm)', 'Yükseklik (cm)', 'Adet', 'Brüt kg', 'Toplam brüt kg'], bold=True)
    for i, x in enumerate([('Gardırop paketi', 185.5, 55, 17, 40, 87), ('Şifonyer paketi', 89.4, 57.4, 12, 120, 30), ('TV sehpası paketi', 119.5, 47.5, 13.5, 90, 35)]):
        put(ws, 2 + i, [*x, f'=E{2 + i}*F{2 + i}'])
        ws.cell(row=2 + i, column=6).number_format = '0.0" kg"'
    put(ws, 5, ['Toplam', None, None, None, '=SUM(E2:E4)', None, '=SUM(G2:G4)'])
    wb.save(HERE / 'formul-sonucsuz.xlsx')


def subtotals_tr():
    """Bilingual heading with line breaks, a total after every product, a grand total and a summary below."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'ÇEKİ LİSTESİ'
    ws.merge_cells('A1:K1')
    ws['A1'] = 'ÖRNEK EV TEKSTİLİ A.Ş.'
    ws.merge_cells('A2:K2')
    ws['A2'] = 'ÇEKİ LİSTESİ / PACKING LIST'
    put(ws, 4, ['Sayın / Messrs:', 'Beispiel Heimtextil GmbH', None, None, None, None, None, 'Tarih / Date:', '21.12.2026'])
    put(ws, 7, ['KOLİ NO\nCTN NO', 'MODEL NO\nSTYLE NO', 'CİNSİ\nDESCRIPTION', 'RENK\nCOLOUR', 'KOLİ ADEDİ\nCTNS', 'KOLİ İÇİ ADET\nPCS/CTN', 'TOPLAM ADET\nTOTAL PCS', 'NET KG\nN.W.', 'BRÜT KG\nG.W.', 'KOLİ EBADI\nCTN SIZE (CM)', 'M3\nCBM'], bold=True)
    tr = lambda v, d: f'{v:,.{d}f}'.replace(',', '#').replace('.', ',').replace('#', '.')
    r, no, kg, all_ctn, all_pcs, all_net, all_gross, all_m3 = 8, 1, None, 0, 0, 0, 0, 0
    for name, code, inner, net, gross, colours in [('Havlu 50x90', 'HV-100', 60, 15.2, 16.05, [('Beyaz', 40), ('Ekru', 32)]), ('Bornoz', 'BR-210', 12, 13.1, 14, [('Beyaz', 48), ('Gri', 30)])]:
        for colour, ctn in colours:
            put(ws, r, [f'{no}-{no + ctn - 1}', code, name, colour, ctn, inner, ctn * inner, tr(net, 2), tr(gross, 2), '60 X 40 X 40', tr(ctn * .096, 3)])
            no += ctn
            r += 1
        n = sum(c for _, c in colours)
        put(ws, r, [None, None, f'{name.split()[0].upper()} TOPLAM', None, n, None, n * inner, tr(n * net, 2), tr(n * gross, 2), None, tr(n * .096, 3)], bold=True)
        r += 1
        all_ctn, all_pcs, all_net, all_gross, all_m3 = all_ctn + n, all_pcs + n * inner, all_net + n * net, all_gross + n * gross, all_m3 + n * .096
    put(ws, r, ['GENEL TOPLAM / GRAND TOTAL', None, None, None, all_ctn, None, all_pcs, tr(all_net, 2), tr(all_gross, 2), None, tr(all_m3, 3)], bold=True)
    put(ws, r + 3, ['TOPLAM KOLİ / TOTAL CARTONS', None, None, all_ctn])
    put(ws, r + 4, ['TOPLAM BRÜT / TOTAL G.W.', None, None, f'{tr(all_gross, 2)} KG'])
    wb.save(HERE / 'ara-toplam-tr.xlsx')


def two_shipments_tr():
    """Two trucks below each other, each with a caption, a heading and a total."""
    wb = Workbook()
    ws = wb.active
    ws.title = '52. hafta'
    ws['A1'] = '52. HAFTA SEVKİYATLARI'
    head = ['Ürün', 'Koli Adedi', 'En', 'Boy', 'Yük.', 'Brüt Kg (koli)', 'Toplam Brüt Kg']
    r, both = 3, [0, 0]
    for caption, rows in [('1. SEVKİYAT - HAMBURG (34 ABC 123)', [('Portakal', 600, 40, 60, 18, 16.8), ('Mandalina', 320, 30, 40, 18, 10.5)]), ('2. SEVKİYAT - MÜNİH (34 DEF 456)', [('Portakal', 200, 40, 60, 18, 16.8), ('Nar', 624, 30, 50, 13, 5)])]:
        ws.cell(row=r, column=1, value=caption).font = BOLD
        put(ws, r + 1, head, bold=True)
        r += 2
        for x in rows:
            put(ws, r, [*x, round(x[1] * x[5], 1)])
            r += 1
        n, kg = sum(x[1] for x in rows), round(sum(x[1] * x[5] for x in rows), 1)
        put(ws, r, ['TOPLAM', n, None, None, None, None, kg], bold=True)
        both = [both[0] + n, both[1] + kg]
        r += 2
    put(ws, r, ['GENEL TOPLAM', both[0], None, None, None, None, both[1]], bold=True)
    wb.save(HERE / 'iki-sevkiyat-tr.xlsx')


def dispatch_plan_tr():
    """One table for the whole week; a column says which shipment a row belongs to. The words say
    neither whether the weight is that of one pallet nor of the line."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Sevk planı'
    put(ws, 1, ['Sevk No', 'Tarih', 'Müşteri', 'Teslim Yeri', 'Ürün', 'Kap', 'Kap Cinsi', 'En', 'Boy', 'Yükseklik', 'Kg'], bold=True)
    rows = [('S-101', 28, 'Müller AG', 'Köln', 'Seramik karo', 10, 'PALET', 80, 120, 75, 925), ('S-101', 28, 'Müller AG', 'Köln', 'Yapıştırıcı', 4, 'PALET', 80, 120, 110, 1040), ('S-101', 28, 'Schmidt KG', 'Essen', 'Seramik karo', 8, 'PALET', 80, 120, 75, 925),
            ('S-102', 29, 'Dupont SA', 'Lyon', 'Lavabo', 60, 'KOLİ', 50, 62, 22, 14.5), ('S-102', 29, 'Dupont SA', 'Lyon', 'Klozet', 40, 'KOLİ', 40, 70, 48, 31), ('S-103', 30, 'Rossi SRL', 'Milano', 'Batarya', 120, 'KOLİ', 30, 40, 20, 6.2)]
    for i, (no, day, *x) in enumerate(rows):
        put(ws, 2 + i, [no, datetime.date(2026, 12, day), *x])
    wb.save(HERE / 'sevk-plani-tr.xlsx')


def hidden_columns_tr():
    """An old size, prices and the supplier are hidden."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Liste'
    put(ws, 1, ['Stok Kodu', 'Ürün Adı', 'Eski Koli Ölçüsü', 'Koli Ölçüsü', 'Koli Adedi', 'Birim Fiyat', 'Net Kg', 'Brüt Kg', 'Tedarikçi'], bold=True)
    for i, x in enumerate([('A1', 'Çay makinesi', '45x45x40', '44 X 44 X 40', 120, 480.5, 7, 8, 'Örnek Metal'), ('A2', 'Izgara ve tost makinesi', '45x45x40', '41 X 60 X 33', 80, 710, 12.4, 13.6, 'Örnek Metal'), ('A3', 'Buharlı ütü', '45x45x40', '33 X 40,5 X 35', 60, 95, 8.9, 9.8, 'Örnek Ev')]):
        put(ws, 2 + i, x)
    for c in 'CFI':
        ws.column_dimensions[c].hidden = True
    wb.save(HERE / 'gizli-sutun-tr.xlsx')


def size_run_tr():
    """Clothes: first and last carton number, a column for every size, "Koli Adet" are the pieces in
    a carton and "Koli Sayısı" the cartons."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'PACKING'
    ws['A1'] = 'MODEL: 4471 ERKEK GÖMLEK'
    ws.merge_cells('A4:B4')
    put(ws, 4, ['KOLİ NO', None, 'RENK', 'S', 'M', 'L', 'XL', 'XXL', 'KOLİ ADET', 'KOLİ SAYISI', 'TOPLAM ADET', 'BRÜT KG', 'NET KG', 'EBAT'], bold=True)
    put(ws, 5, ['İLK', 'SON'], bold=True)
    rows = [(12, 'MAVİ', [4, 8, 8, 4, None], 9.8, 8.9, '60*40*30'), (8, 'MAVİ', [None, 8, 8, 4, 4], 9.8, 8.9, '60*40*30'), (10, 'BEYAZ', [4, 8, 8, 4, None], 9.7, 8.8, '60*40*30'), (1, 'BEYAZ', [2, 3, 3, 1, None], 4.6, 3.8, '40*30*30')]
    no = 1
    for i, (n, colour, run, gross, net, size) in enumerate(rows):
        inner = sum(x or 0 for x in run)
        put(ws, 6 + i, [no, no + n - 1, colour, *run, inner, n, inner * n, gross, net, size])
        no += n
    put(ws, 10, ['TOPLAM', None, None, *[sum((x[2][k] or 0) * x[0] for x in rows) for k in range(5)], None, no - 1, sum(sum(v or 0 for v in x[2]) * x[0] for x in rows)], bold=True)
    wb.save(HERE / 'beden-tr.xlsx')


def groupage_tr():
    """Groupage list of a forwarder: senders instead of goods, weights of the line, warnings in words."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Parsiyel'
    put(ws, 1, ['PARSİYEL YÜKLEME LİSTESİ', None, None, 'Araç: 34 XYZ 34', None, None, 'Yükleme: 23.12.2026'])
    put(ws, 3, ['S.NO', 'GÖNDERİCİ', 'ALICI', 'VARIŞ', 'KAP', 'CİNSİ', 'EBAT', 'KG', 'M3', 'LDM', 'AÇIKLAMA'], bold=True)
    rows = [('Örnek Mermer', 'Stone GmbH', 'Stuttgart', 6, 'SANDIK', '120x100x60', 5400, 4.32, 3.0, 'istiflenmez'), ('Örnek Oto Yan San.', 'Autoteile KG', 'München', 4, 'PALET', '120x80x140', 1860, 5.376, 1.6, None),
            ('Örnek Havlu', 'Heimtex', 'Augsburg', 85, 'KOLİ', '60x40x40', 1275, 8.16, 1.4, None), ('Örnek Mobilya', 'Möbel Haus', 'Ulm', 12, 'PAKET', '206x30x13', 442.2, 0.964, 1.2, 'yan yatırılmaz')]
    for i, x in enumerate(rows):
        put(ws, 4 + i, [i + 1, *x])
    put(ws, 8, [None, None, None, 'TOPLAM', sum(x[3] for x in rows), None, None, sum(x[6] for x in rows)], bold=True)
    wb.save(HERE / 'parsiyel-tr.xlsx')


def pallets_of_cartons_tr():
    """Pallets with several articles in merged cells: the cartons are counted, the pallets are measured."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Palet listesi'
    put(ws, 1, ['PALET NO', 'ÜRÜN KODU', 'ÜRÜN ADI', 'KOLİ ADEDİ', 'KOLİ İÇİ ADET', 'TOPLAM ADET', 'PALET EBADI (CM)', 'PALET BRÜT KG', 'PALET NET KG'], bold=True)
    for i, x in enumerate([(1, 'K-10', 'Kablo 3x1,5', 24, 5, 120, '80x120x145', 612, 586), (None, 'K-12', 'Kablo 3x2,5', 12, 5, 60), (2, 'K-10', 'Kablo 3x1,5', 36, 5, 180, '80x120x145', 640, 614),
                           (3, 'K-20', 'Priz', 60, 100, 6000, '80x120x160', 310, 285), (None, 'K-21', 'Anahtar', 30, 100, 3000), (None, 'K-22', 'Çerçeve', 30, 200, 6000), ('TOPLAM', 3, None, 192, None, 15360, None, 1562, 1485)]):
        put(ws, 2 + i, x)
    for a, b in [(2, 3), (5, 7)]:
        for c in 'AGHI':
            ws.merge_cells(f'{c}{a}:{c}{b}')
    wb.save(HERE / 'palet-koli-tr.xlsx')


def carton_dates_tr():
    """Excel took some carton numbers for dates: 1-5 became the first of May, 11-20 November 2020."""
    wb = Workbook()
    ws = wb.active
    ws.title = 'Sayfa1'
    put(ws, 1, ['Koli No', 'Ürün', 'Ebat (cm)', 'Brüt Kg'], bold=True)
    for i, (no, look, *x) in enumerate([(datetime.date(2026, 5, 1), 'd-mmm', 'Havlu', '60x40x40', 16), (datetime.date(2026, 10, 6), 'd-mmm', 'Bornoz', '60x40x40', 14), (datetime.date(2020, 11, 1), 'mmm-yy', 'Kot pantolon', '60x40x30', 13), ('21-40', None, 'Nevresim takımı', '60x40x30', 10)]):
        put(ws, 2 + i, [no, *x])
        if look:
            ws.cell(row=2 + i, column=1).number_format = look
    wb.save(HERE / 'tarih-koli-tr.xlsx')


def with_libreoffice():
    """Files only a real spreadsheet program can make: computed formulas, the old .xls, .ods and a password."""
    if not shutil.which('soffice'):
        return
    with tempfile.TemporaryDirectory() as tmp:
        profile = f'-env:UserInstallation=file://{tmp}/profile'
        run = lambda kind, source, out: (subprocess.run(['soffice', profile, '--headless', '--convert-to', kind, '--outdir', tmp, str(HERE / source)], check=True, capture_output=True, timeout=120), shutil.move(Path(tmp) / (Path(source).stem + '.' + kind.split(':')[0]), HERE / out))
        run('xlsx', 'formul-sonucsuz.xlsx', 'formul.xlsx')
        run('xls', 'basliksiz.xlsx', 'eski.xls')
        run('ods', 'basliksiz.xlsx', 'liste.ods')


if __name__ == '__main__':
    for f in [textile_tr, appliances_tr, catalogue_tr, packing_list_en, parts_de, pallets_de, pallets_us, no_heading, two_sheets, mixed_cartons, formulas,
              subtotals_tr, two_shipments_tr, dispatch_plan_tr, hidden_columns_tr, size_run_tr, groupage_tr, pallets_of_cartons_tr, carton_dates_tr]:
        f()
    if '--office' in sys.argv:
        with_libreoffice()
    print(*sorted(p.name for p in HERE.glob('*.*')), sep='\n')
