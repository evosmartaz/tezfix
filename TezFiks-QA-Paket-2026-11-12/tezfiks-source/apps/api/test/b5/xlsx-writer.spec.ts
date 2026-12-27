import { describe, expect, it } from 'vitest';
import {
  XlsxWriter,
  columnLetter,
  excelDate,
  excelDateTime,
  qepikToDecimal,
  sheetTitle,
  type XlsxColumn,
  type XlsxValue,
} from '../../src/modules/admin/exports/xlsx-writer';
import { cell, clockOf, headers, readXlsx, table, unzip } from './xlsx-reader';

async function build(columns: XlsxColumn[], rows: XlsxValue[][], opts: { sheetName?: string; maxRowsPerSheet?: number } = {}) {
  const chunks: Buffer[] = [];
  const writer = new XlsxWriter(
    {
      write: async (chunk) => {
        chunks.push(chunk);
      },
    },
    { sheetName: opts.sheetName ?? 'Sifarişlər', columns, createdAt: new Date('2026-12-27T10:00:00.000Z'), maxRowsPerSheet: opts.maxRowsPerSheet },
  );
  for (const row of rows) await writer.addRow(row);
  await writer.finish();
  return { file: Buffer.concat(chunks), chunks, writer };
}

const TEXT: XlsxColumn[] = [{ header: 'Mətn', type: 'text' }];

describe('admin export .xlsx writer', () => {
  it('writes a workbook whose every part a zip reader can verify', async () => {
    const { file } = await build(
      [
        { header: '№', type: 'int' },
        { header: 'Müştəri', type: 'text', width: 30 },
      ],
      [[1, 'Günel Əhmədova']],
    );
    expect(file.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    expect([...unzip(file).keys()].sort()).toEqual(
      ['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].sort(),
    );
    const wb = readXlsx(file);
    expect(wb.sheets.map((s) => s.name)).toEqual(['Sifarişlər']);
    const sheet = wb.sheets[0]!;
    expect(headers(sheet)).toEqual(['№', 'Müştəri']);
    expect(table(sheet)).toEqual([{ '№': 1, 'Müştəri': 'Günel Əhmədova' }]);
    expect(sheet.frozenHeader).toBe(true);
    expect(sheet.autoFilter).toBe('A1:B2');
    expect(sheet.xml).toContain('<col min="2" max="2" width="30" customWidth="1"/>');
    expect(wb.parts.get('xl/workbook.xml')).toContain(`<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Sifarişlər'!$A$1:$B$2</definedName>`);
  });

  it('keeps Azerbaijani and Russian letters, emoji and XML special characters intact', async () => {
    const values = ['Əli Şıxəliyev & "Oğlu" <MMC> ğüşıöçə ĞÜŞİÖÇƏ', 'Привет, мастер', 'Kran 🔧 təmiri', "O'Brien"];
    const { file } = await build(
      TEXT,
      values.map((v) => [v]),
    );
    const sheet = readXlsx(file).sheets[0]!;
    expect(table(sheet).map((r) => r['Mətn'])).toEqual(values);
    expect(sheet.xml).toContain('Əli Şıxəliyev &amp; &quot;Oğlu&quot; &lt;MMC&gt;');
  });

  it('never turns text into a formula, and drops what XML cannot carry', async () => {
    const { file } = await build(TEXT, [
      ['=HYPERLINK("http://evil.example","bax")'],
      ['+994501234567'],
      ['-1+2'],
      ['@SUM(A1)'],
      ['a\u0001b\u000Bc'],
      ['sətir 1\r\nsətir 2'],
      ['hərfi _x000D_ mətn'],
      ['\uD83D yarım'],
    ]);
    const sheet = readXlsx(file).sheets[0]!;
    expect(sheet.xml).not.toContain('<f>');
    for (let i = 0; i < 8; i++) expect(cell(sheet, i, 'Mətn')).toMatchObject({ kind: 'text', format: '@' });
    expect(table(sheet).map((r) => r['Mətn'])).toEqual([
      '=HYPERLINK("http://evil.example","bax")',
      '+994501234567',
      '-1+2',
      '@SUM(A1)',
      'abc',
      'sətir 1\nsətir 2',
      'hərfi _x000D_ mətn',
      ' yarım',
    ]);
  });

  it('cuts a text at the Excel cell limit', async () => {
    const { file } = await build(TEXT, [['x'.repeat(40_000)]]);
    expect(String(table(readXlsx(file).sheets[0]!)[0]!['Mətn'])).toHaveLength(32_767);
  });

  it('writes money from integer qəpik as an AZN number with two decimals', async () => {
    const { file } = await build([{ header: 'Məbləğ (AZN)', type: 'money' }], [[1000], [1], [-995], [0], [123_456_789], [null]]);
    const sheet = readXlsx(file).sheets[0]!;
    expect(table(sheet).map((r) => r['Məbləğ (AZN)'])).toEqual([10, 0.01, -9.95, 0, 1_234_567.89, null]);
    expect(cell(sheet, 0, 'Məbləğ (AZN)')).toEqual({ kind: 'number', value: 10, format: '#,##0.00' });
    expect(sheet.xml).toContain('<v>10.00</v>');
    expect(sheet.xml).toContain('<v>-9.95</v>');
    expect(sheet.xml).toContain('<v>1234567.89</v>');
    expect(qepikToDecimal(-5)).toBe('-0.05');
  });

  it('writes whole numbers and decimals as numbers', async () => {
    const { file } = await build(
      [
        { header: 'Say', type: 'int' },
        { header: 'Reytinq', type: 'decimal' },
      ],
      [
        [2847, 4.75],
        [0, null],
      ],
    );
    const sheet = readXlsx(file).sheets[0]!;
    expect(cell(sheet, 0, 'Say')).toEqual({ kind: 'number', value: 2847, format: '0' });
    expect(cell(sheet, 0, 'Reytinq')).toEqual({ kind: 'number', value: 4.75, format: '0.00' });
    expect(cell(sheet, 1, 'Say')).toEqual({ kind: 'number', value: 0, format: '0' });
    expect(cell(sheet, 1, 'Reytinq')).toBeUndefined();
  });

  it('writes instants as Excel dates in Baku time and calendar days as dates', async () => {
    const { file } = await build(
      [
        { header: 'Yaradılıb', type: 'datetime' },
        { header: 'Tarix', type: 'date' },
      ],
      [
        ['2026-12-31T20:30:00.000Z', '2026-03-08'],
        [new Date('2026-10-20T08:15:00.000Z'), null],
        ['bu tarix deyil', 'yox'],
      ],
    );
    const sheet = readXlsx(file).sheets[0]!;
    expect(cell(sheet, 0, 'Yaradılıb')).toMatchObject({ kind: 'number', format: 'dd.mm.yyyy hh:mm' });
    expect(clockOf(cell(sheet, 0, 'Yaradılıb')!.value)).toBe('2027-01-01 00:30:00');
    expect(clockOf(cell(sheet, 1, 'Yaradılıb')!.value)).toBe('2026-10-20 12:15:00');
    expect(cell(sheet, 0, 'Tarix')).toEqual({ kind: 'number', value: 46_089, format: 'dd.mm.yyyy' });
    expect(sheet.rows[3]).toEqual([]);
    expect(excelDateTime('2025-12-31T20:00:00.000Z')).toBe(46_023);
    expect(excelDate('2026-01-01')).toBe(46_023);
  });

  it('leaves empty cells out and keeps the other cells in their columns', async () => {
    const cols: XlsxColumn[] = ['A', 'B', 'C', 'D', 'E'].map((header) => ({ header, type: 'text' }));
    const { file } = await build(cols, [[null, 'x', undefined, '', 'y']]);
    const sheet = readXlsx(file).sheets[0]!;
    expect(table(sheet)).toEqual([{ A: null, B: 'x', C: null, D: null, E: 'y' }]);
    expect(sheet.xml).toContain('<row r="2"><c r="B2"');
  });

  it('a workbook without rows still has its header row', async () => {
    const { file, writer } = await build(TEXT, []);
    const sheet = readXlsx(file).sheets[0]!;
    expect(headers(sheet)).toEqual(['Mətn']);
    expect(table(sheet)).toEqual([]);
    expect(sheet.autoFilter).toBe('A1:A1');
    expect(writer.rows).toBe(0);
  });

  it('starts a new sheet when a sheet is full', async () => {
    const rows = Array.from({ length: 25 }, (_v, i) => [i + 1, `sətir ${i + 1}`]);
    const { file, writer } = await build(
      [
        { header: '№', type: 'int' },
        { header: 'Mətn', type: 'text' },
      ],
      rows,
      { maxRowsPerSheet: 10 },
    );
    const wb = readXlsx(file);
    expect(wb.sheets.map((s) => s.name)).toEqual(['Sifarişlər', 'Sifarişlər (2)', 'Sifarişlər (3)']);
    expect(wb.sheets.map((s) => table(s).length)).toEqual([10, 10, 5]);
    expect(wb.sheets.map((s) => s.autoFilter)).toEqual(['A1:B11', 'A1:B11', 'A1:B6']);
    for (const s of wb.sheets) expect(headers(s)).toEqual(['№', 'Mətn']);
    expect(wb.sheets.flatMap((s) => table(s).map((r) => r['№']))).toEqual(rows.map((r) => r[0]));
    expect(writer.rows).toBe(25);
  });

  it('streams a large sheet in many compressed pieces that join into one valid sheet', async () => {
    const rows = Array.from({ length: 6000 }, (_v, i) => [i + 1, `Müştəri ${i + 1} — Bakı şəhəri, Nizami küçəsi ${i % 97}`, i * 105]);
    const { file, chunks } = await build(
      [
        { header: '№', type: 'int' },
        { header: 'Müştəri', type: 'text' },
        { header: 'Məbləğ (AZN)', type: 'money' },
      ],
      rows,
    );
    // Far more writes than the handful of headers and trailers: the sheet left in pieces while it was being built.
    expect(chunks.length).toBeGreaterThan(20);
    const out = table(readXlsx(file).sheets[0]!);
    expect(out).toHaveLength(6000);
    expect(out[0]).toEqual({ '№': 1, 'Müştəri': 'Müştəri 1 — Bakı şəhəri, Nizami küçəsi 0', 'Məbləğ (AZN)': 0 });
    expect(out[5999]).toEqual({ '№': 6000, 'Müştəri': 'Müştəri 6000 — Bakı şəhəri, Nizami küçəsi 82', 'Məbləğ (AZN)': 6298.95 });
  });

  it('waits for the destination before it writes more (backpressure)', async () => {
    let inFlight = 0;
    let overlapped = false;
    let writes = 0;
    const writer = new XlsxWriter(
      {
        write: async () => {
          if (inFlight > 0) overlapped = true;
          inFlight++;
          writes++;
          await new Promise((resolve) => setTimeout(resolve, 1));
          inFlight--;
        },
      },
      { sheetName: 'Yavaş', columns: TEXT, createdAt: new Date('2026-12-27T10:00:00.000Z') },
    );
    for (let i = 0; i < 3000; i++) await writer.addRow([`çox uzun sətir ${i} `.repeat(4)]);
    await writer.finish();
    expect(writes).toBeGreaterThan(5);
    expect(overlapped).toBe(false);
  });

  it('refuses rows after the workbook is finished', async () => {
    const { writer } = await build(TEXT, [['x']]);
    await expect(writer.addRow(['y'])).rejects.toThrow('XLSX_FINISHED');
  });

  it('makes sheet names Excel accepts', () => {
    expect(sheetTitle('Hesab/faktura: [2026]*?')).toBe('Hesab faktura 2026');
    expect(sheetTitle("'Ustalar'")).toBe('Ustalar');
    expect(sheetTitle('')).toBe('Sheet');
    expect(sheetTitle('x'.repeat(40))).toHaveLength(31);
    const second = sheetTitle('x'.repeat(40), 1);
    expect(second).toHaveLength(31);
    expect(second.endsWith(' (2)')).toBe(true);
  });

  it('names columns like Excel', () => {
    expect([0, 25, 26, 51, 52, 701, 702].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });
});
