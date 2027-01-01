import { crc32, inflateRawSync } from 'node:zlib';
import type { TestApp } from '../helpers/app';

/**
 * Test-side reader for the admin Excel exports. It opens the file the way a spreadsheet program does (through the
 * zip central directory, checking every size and CRC) and returns typed cells, so the specs can assert on what a
 * person would see in Excel.
 */
export function unzip(buf: Buffer): Map<string, Buffer> {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('not a zip: no end-of-central-directory record');
  const count = buf.readUInt16LE(eocd + 10);
  const size = buf.readUInt32LE(eocd + 12);
  let p = buf.readUInt32LE(eocd + 16);
  if (p + size !== eocd) throw new Error('zip: central directory does not end at the end record');
  if (eocd + 22 !== buf.length) throw new Error('zip: bytes after the end record');
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip: bad central directory header');
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compressed = buf.readUInt32LE(p + 20);
    const uncompressed = buf.readUInt32LE(p + 24);
    const nameLength = buf.readUInt16LE(p + 28);
    const extraLength = buf.readUInt16LE(p + 30);
    const commentLength = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLength);
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`zip: bad local header of ${name}`);
    if (buf.toString('utf8', local + 30, local + 30 + buf.readUInt16LE(local + 26)) !== name) throw new Error(`zip: name mismatch of ${name}`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compressed);
    const data = method === 8 ? inflateRawSync(raw) : Buffer.from(raw);
    if (data.length !== uncompressed) throw new Error(`zip: size mismatch of ${name}`);
    if (crc32(data) !== crc) throw new Error(`zip: CRC mismatch of ${name}`);
    if (out.has(name)) throw new Error(`zip: duplicate entry ${name}`);
    out.set(name, data);
    p += 46 + nameLength + extraLength + commentLength;
  }
  if (p !== eocd) throw new Error('zip: central directory size mismatch');
  return out;
}

export interface Cell {
  kind: 'text' | 'number';
  value: string | number;
  /** Number format of the cell as Excel shows it, e.g. "@", "0", "#,##0.00", "dd.mm.yyyy hh:mm". */
  format: string;
}

export interface Sheet {
  name: string;
  path: string;
  /** rows[0] is the header row; cells are indexed by column, missing cells are undefined. */
  rows: Array<Array<Cell | undefined>>;
  autoFilter: string | null;
  frozenHeader: boolean;
  xml: string;
}

export interface Workbook {
  parts: Map<string, string>;
  sheets: Sheet[];
}

function unescapeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const BUILTIN_FORMATS: Record<number, string> = { 0: 'General', 1: '0', 2: '0.00', 4: '#,##0.00', 49: '@' };

function parseFormats(styles: string): string[] {
  const custom = new Map<number, string>();
  for (const m of styles.matchAll(/<numFmt numFmtId="(\d+)" formatCode="([^"]*)"\/>/g)) {
    custom.set(Number(m[1]), unescapeXml(m[2]!).replace(/\\/g, ''));
  }
  const xfs = /<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? '';
  return [...xfs.matchAll(/<xf numFmtId="(\d+)"/g)].map((m) => custom.get(Number(m[1])) ?? BUILTIN_FORMATS[Number(m[1])] ?? `numFmt ${m[1]}`);
}

const CELL = /<c r="([A-Z]+)(\d+)" s="(\d+)"(?: t="inlineStr"><is><t xml:space="preserve">([\s\S]*?)<\/t><\/is>|><v>([^<]*)<\/v>)<\/c>/g;

function parseRows(xml: string, formats: string[]): Array<Array<Cell | undefined>> {
  const rows: Array<Array<Cell | undefined>> = [];
  for (const m of xml.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)) {
    const row: Array<Cell | undefined> = [];
    let rest = m[2]!;
    for (const c of m[2]!.matchAll(CELL)) {
      if (c[2] !== m[1]) throw new Error(`xlsx: cell ${c[1]}${c[2]} sits in row ${m[1]}`);
      const format = formats[Number(c[3])];
      if (format === undefined) throw new Error(`xlsx: cell ${c[1]}${c[2]} uses unknown style ${c[3]}`);
      row[columnIndex(c[1]!)] = c[4] !== undefined ? { kind: 'text', value: unescapeXml(c[4]), format } : { kind: 'number', value: Number(c[5]), format };
      rest = rest.replace(c[0], '');
    }
    if (rest !== '') throw new Error(`xlsx: row ${m[1]} has content that is not a cell: ${rest.slice(0, 80)}`);
    if (rows[Number(m[1]) - 1]) throw new Error(`xlsx: row ${m[1]} appears twice`);
    rows[Number(m[1]) - 1] = row;
  }
  return rows;
}

export function readXlsx(buf: Buffer): Workbook {
  const parts = new Map([...unzip(buf)].map(([name, data]) => [name, data.toString('utf8')]));
  const need = (name: string): string => {
    const part = parts.get(name);
    if (part === undefined) throw new Error(`xlsx: part ${name} is missing`);
    return part;
  };
  const types = need('[Content_Types].xml');
  if (!need('_rels/.rels').includes('Target="xl/workbook.xml"')) throw new Error('xlsx: the package does not point at xl/workbook.xml');
  const formats = parseFormats(need('xl/styles.xml'));
  const targets = new Map(
    [...need('xl/_rels/workbook.xml.rels').matchAll(/<Relationship Id="([^"]+)" Type="[^"]*" Target="([^"]+)"\/>/g)].map((m) => [m[1]!, m[2]!]),
  );
  const sheets = [...need('xl/workbook.xml').matchAll(/<sheet name="([^"]*)" sheetId="\d+" r:id="([^"]+)"\/>/g)].map((m) => {
    const path = `xl/${targets.get(m[2]!)}`;
    const xml = need(path);
    if (!types.includes(`PartName="/${path}"`)) throw new Error(`xlsx: ${path} has no content type`);
    return {
      name: unescapeXml(m[1]!),
      path,
      rows: parseRows(xml, formats),
      autoFilter: /<autoFilter ref="([^"]+)"\/>/.exec(xml)?.[1] ?? null,
      frozenHeader: xml.includes('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'),
      xml,
    };
  });
  if (sheets.length === 0) throw new Error('xlsx: the workbook has no sheets');
  return { parts, sheets };
}

/** Header texts of a sheet. */
export function headers(sheet: Sheet): string[] {
  return (sheet.rows[0] ?? []).map((c) => String(c?.value ?? ''));
}

/** Data rows keyed by header text; empty cells are null. */
export function table(sheet: Sheet): Array<Record<string, string | number | null>> {
  const head = headers(sheet);
  return sheet.rows.slice(1).map((row) => Object.fromEntries(head.map((h, i) => [h, row[i]?.value ?? null])));
}

/** The cell under `header` in data row `index` (0-based, header row excluded). */
export function cell(sheet: Sheet, index: number, header: string): Cell | undefined {
  const col = headers(sheet).indexOf(header);
  if (col < 0) throw new Error(`xlsx: no column "${header}" in [${headers(sheet).join(' | ')}]`);
  return sheet.rows[index + 1]?.[col];
}

/** Wall-clock time a date cell shows, "2026-10-20 12:15:00". Exports write Baku time. */
export function clockOf(serial: number | string | null | undefined): string | null {
  if (typeof serial !== 'number') return null;
  return new Date(Math.round((serial - 25_569) * 86_400_000)).toISOString().replace('T', ' ').slice(0, 19);
}

/** Every part of the file as one string, for "this must appear nowhere" checks. */
export function allText(wb: Workbook): string {
  return [...wb.parts.values()].join('\n');
}

/** Everything a person can read in the file: every cell of every sheet, headers included. */
export function cellText(wb: Workbook): string {
  return wb.sheets
    .flatMap((s) => s.rows.flatMap((row) => row.filter((c): c is Cell => c !== undefined).map((c) => String(c.value))))
    .join('\n');
}

export interface Download {
  status: number;
  headers: Headers;
  body: Buffer;
}

/** GET /admin/exports/<kind> as a browser would send it. */
export async function download(
  t: TestApp,
  token: string | null,
  kind: string,
  query: Record<string, string> = {},
  locale: 'az' | 'ru' | 'en' = 'az',
): Promise<Download> {
  const url = new URL(`${t.baseUrl}/admin/exports/${kind}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Accept-Language': locale } });
  return { status: res.status, headers: res.headers, body: Buffer.from(await res.arrayBuffer()) };
}

export function errorCode(d: Download): string | undefined {
  return (JSON.parse(d.body.toString('utf8')) as { error?: { code?: string } }).error?.code;
}
