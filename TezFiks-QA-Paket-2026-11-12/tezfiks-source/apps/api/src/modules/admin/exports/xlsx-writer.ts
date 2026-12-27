import { constants, crc32, deflateRawSync } from 'node:zlib';
import { BAKU_OFFSET_MINUTES } from '@tezfiks/shared';

/**
 * Streaming .xlsx writer without dependencies: rows go to the sink as they arrive, so memory stays flat however many
 * rows an export has.
 *
 * The file is an ordinary Office Open XML workbook (a zip of XML parts). Sheet parts are streamed in deflate chunks
 * with a data descriptor; the small workbook parts follow, because the number of sheets is known only at the end
 * (a sheet rolls over to the next one at `maxRowsPerSheet`, below Excel's limit of 1,048,576 rows).
 *
 * Cells are typed: text is an inline string (never evaluated, so a value that starts with "=" cannot run as a
 * formula), numbers and dates are real numeric cells with a number format.
 */
export type XlsxCellType = 'text' | 'int' | 'money' | 'decimal' | 'datetime' | 'date';

export interface XlsxColumn {
  header: string;
  type: XlsxCellType;
  /** Column width in characters. */
  width?: number;
}

/**
 * Cell input by column type: text takes a string; int and decimal a number; money integer qəpik (written as AZN with
 * two decimals); datetime a Date or ISO string (shown in Baku time); date a "YYYY-MM-DD" string. Null, undefined
 * and "" leave the cell empty.
 */
export type XlsxValue = string | number | Date | null | undefined;

/** Where the bytes go. `write` resolves when the destination can take more (backpressure). */
export interface XlsxSink {
  write(chunk: Buffer): Promise<void>;
}

export interface XlsxOptions {
  sheetName: string;
  columns: readonly XlsxColumn[];
  /** File timestamps inside the zip. */
  createdAt: Date;
  /** Data rows per sheet before a new sheet starts. */
  maxRowsPerSheet?: number;
}

export const XLSX_MAX_ROWS_PER_SHEET = 1_000_000;
const MAX_CELL_CHARS = 32_767;
const FLUSH_CHARS = 64 * 1024;
const MS_PER_DAY = 86_400_000;
/** Excel serial number of 1970-01-01. */
const EPOCH_SERIAL = 25_569;
const ZIP_LIMIT = 0xffff_ffff;

/** cellXfs indexes in styles.xml. */
const STYLE = { header: 1, datetime: 2, date: 3, money: 4, int: 5, text: 6, decimal: 7 } as const;
const DEFAULT_WIDTH: Record<XlsxCellType, number> = { text: 24, int: 10, money: 14, decimal: 10, datetime: 18, date: 12 };

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

// Not allowed in XML 1.0: C0 controls other than tab / LF / CR, lone surrogates, U+FFFE and U+FFFF.
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function xmlEscape(value: string): string {
  return value
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Text of an inline string cell: XML-safe, within Excel's cell limit, and literal "_xHHHH_" kept literal. */
function cellText(value: string): string {
  const cut = value.length > MAX_CELL_CHARS ? value.slice(0, MAX_CELL_CHARS) : value;
  return xmlEscape(cut.replace(/\r\n?/g, '\n')).replace(/_x([0-9A-Fa-f]{4})_/g, '_x005F_x$1_');
}

/** "A", "B", ... "Z", "AA", ... for a 0-based column index. */
export function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Excel serial number of an instant, as the wall clock in Baku shows it. */
export function excelDateTime(value: Date | string | number, offsetMinutes = BAKU_OFFSET_MINUTES): number | null {
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return Number(((ms + offsetMinutes * 60_000) / MS_PER_DAY + EPOCH_SERIAL).toFixed(9));
}

/** Excel serial number of a calendar day "YYYY-MM-DD" (or of the Baku day of a Date). */
export function excelDate(value: Date | string): number | null {
  if (value instanceof Date) {
    const serial = excelDateTime(value);
    return serial === null ? null : Math.floor(serial);
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? Math.round(ms / MS_PER_DAY) + EPOCH_SERIAL : null;
}

/** Integer qəpik as a decimal AZN literal ("-12.05"), without going through floats. */
export function qepikToDecimal(qepik: number): string | null {
  if (!Number.isFinite(qepik)) return null;
  const q = Math.round(qepik);
  const abs = Math.abs(q);
  return `${q < 0 ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/** A sheet name Excel accepts: no []:*?/\ characters, at most 31 characters, not empty, no apostrophe at the ends. */
export function sheetTitle(name: string, index = 0): string {
  const suffix = index > 0 ? ` (${index + 1})` : '';
  const clean = name
    .replace(INVALID_XML, '')
    .replace(/[[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s']+|[\s']+$/g, '');
  return `${(clean || 'Sheet').slice(0, 31 - suffix.length).trimEnd()}${suffix}`;
}

function numberCell(ref: string, style: number, literal: string | null): string {
  return literal === null ? '' : `<c r="${ref}" s="${style}"><v>${literal}</v></c>`;
}

function finite(value: XlsxValue): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function cellXml(ref: string, type: XlsxCellType, value: XlsxValue): string {
  if (value === null || value === undefined || value === '') return '';
  switch (type) {
    case 'int': {
      const n = finite(value);
      return numberCell(ref, STYLE.int, n === null ? null : String(Math.round(n)));
    }
    case 'decimal': {
      const n = finite(value);
      return numberCell(ref, STYLE.decimal, n === null ? null : String(Number(n.toFixed(4))));
    }
    case 'money': {
      const n = finite(value);
      return numberCell(ref, STYLE.money, n === null ? null : qepikToDecimal(n));
    }
    case 'datetime': {
      const serial = excelDateTime(value);
      return numberCell(ref, STYLE.datetime, serial === null ? null : String(serial));
    }
    case 'date': {
      const serial = typeof value === 'number' ? null : excelDate(value);
      return numberCell(ref, STYLE.date, serial === null ? null : String(serial));
    }
    default: {
      const text = value instanceof Date ? value.toISOString() : String(value);
      return `<c r="${ref}" s="${STYLE.text}" t="inlineStr"><is><t xml:space="preserve">${cellText(text)}</t></is></c>`;
    }
  }
}

const STYLES_XML = `${XML_HEAD}<styleSheet xmlns="${NS_MAIN}">
<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\\.mm\\.yyyy\\ hh:mm"/><numFmt numFmtId="165" formatCode="dd\\.mm\\.yyyy"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2E2E2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const ROOT_RELS_XML = `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}"><Relationship Id="rId1" Type="${NS_REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

interface ZipEntry {
  name: Buffer;
  flags: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
}

/** Minimal zip writer (deflate only, no zip64): whole small files, or one streamed file at a time. */
class ZipWriter {
  private offset = 0;
  private readonly entries: ZipEntry[] = [];
  private open: ZipEntry | null = null;
  private readonly time: number;
  private readonly date: number;

  constructor(
    private readonly sink: XlsxSink,
    stamp: Date,
  ) {
    const d = new Date(stamp.getTime() + BAKU_OFFSET_MINUTES * 60_000);
    const year = Math.min(Math.max(d.getUTCFullYear(), 1980), 2107);
    this.time = (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | (d.getUTCSeconds() >> 1);
    this.date = ((year - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate();
  }

  private async put(chunk: Buffer): Promise<void> {
    this.offset += chunk.length;
    if (this.offset > ZIP_LIMIT) throw new Error('XLSX_TOO_LARGE');
    await this.sink.write(chunk);
  }

  private localHeader(e: ZipEntry): Buffer {
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(e.flags, 6);
    h.writeUInt16LE(8, 8);
    h.writeUInt16LE(this.time, 10);
    h.writeUInt16LE(this.date, 12);
    h.writeUInt32LE(e.crc, 14);
    h.writeUInt32LE(e.compressed, 18);
    h.writeUInt32LE(e.size, 22);
    h.writeUInt16LE(e.name.length, 26);
    h.writeUInt16LE(0, 28);
    return Buffer.concat([h, e.name]);
  }

  /** A complete small file. */
  async file(name: string, content: string): Promise<void> {
    const raw = Buffer.from(content, 'utf8');
    const data = deflateRawSync(raw);
    const e: ZipEntry = { name: Buffer.from(name, 'utf8'), flags: 0, crc: crc32(raw), compressed: data.length, size: raw.length, offset: this.offset };
    this.entries.push(e);
    await this.put(this.localHeader(e));
    await this.put(data);
  }

  /** Starts a file whose size is not known yet (sizes follow it in a data descriptor). */
  async begin(name: string): Promise<void> {
    const e: ZipEntry = { name: Buffer.from(name, 'utf8'), flags: 0x0008, crc: 0, compressed: 0, size: 0, offset: this.offset };
    this.open = e;
    await this.put(this.localHeader(e));
  }

  /**
   * Adds content to the open file. Each chunk is compressed on its own and ends on a byte boundary (sync flush), so
   * the chunks concatenate into one valid deflate stream; `last` writes the final block.
   */
  async chunk(content: string, last: boolean): Promise<void> {
    const e = this.open;
    if (!e) throw new Error('XLSX_NO_OPEN_ENTRY');
    const raw = Buffer.from(content, 'utf8');
    const data = deflateRawSync(raw, { finishFlush: last ? constants.Z_FINISH : constants.Z_SYNC_FLUSH });
    e.crc = crc32(raw, e.crc);
    e.size += raw.length;
    e.compressed += data.length;
    if (e.size > ZIP_LIMIT) throw new Error('XLSX_TOO_LARGE');
    await this.put(data);
    if (!last) return;
    const d = Buffer.alloc(16);
    d.writeUInt32LE(0x08074b50, 0);
    d.writeUInt32LE(e.crc, 4);
    d.writeUInt32LE(e.compressed, 8);
    d.writeUInt32LE(e.size, 12);
    this.entries.push(e);
    this.open = null;
    await this.put(d);
  }

  /** Central directory and end record. */
  async end(): Promise<void> {
    const start = this.offset;
    const parts: Buffer[] = [];
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(20, 4);
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(e.flags, 8);
      h.writeUInt16LE(8, 10);
      h.writeUInt16LE(this.time, 12);
      h.writeUInt16LE(this.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.compressed, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.name.length, 28);
      h.writeUInt32LE(e.offset, 42);
      parts.push(h, e.name);
    }
    const directory = Buffer.concat(parts);
    const tail = Buffer.alloc(22);
    tail.writeUInt32LE(0x06054b50, 0);
    tail.writeUInt16LE(this.entries.length, 8);
    tail.writeUInt16LE(this.entries.length, 10);
    tail.writeUInt32LE(directory.length, 12);
    tail.writeUInt32LE(start, 16);
    await this.put(Buffer.concat([directory, tail]));
  }
}

export class XlsxWriter {
  private readonly zip: ZipWriter;
  private readonly columns: readonly XlsxColumn[];
  private readonly letters: string[];
  private readonly maxRows: number;
  /** One entry per finished or open sheet: its title and its last row number (header = row 1). */
  private readonly sheets: Array<{ title: string; lastRow: number }> = [];
  private buffer: string[] = [];
  private buffered = 0;
  private sheetOpen = false;
  private finished = false;
  private total = 0;

  constructor(
    sink: XlsxSink,
    private readonly options: XlsxOptions,
  ) {
    if (options.columns.length === 0) throw new Error('XLSX_NO_COLUMNS');
    this.zip = new ZipWriter(sink, options.createdAt);
    this.columns = options.columns;
    this.letters = options.columns.map((_c, i) => columnLetter(i));
    this.maxRows = Math.min(Math.max(options.maxRowsPerSheet ?? XLSX_MAX_ROWS_PER_SHEET, 1), 1_048_575);
  }

  /** Data rows written so far, over all sheets. */
  get rows(): number {
    return this.total;
  }

  async addRow(cells: readonly XlsxValue[]): Promise<void> {
    if (this.finished) throw new Error('XLSX_FINISHED');
    const current = this.sheets[this.sheets.length - 1];
    if (!this.sheetOpen || !current || current.lastRow - 1 >= this.maxRows) await this.startSheet();
    const sheet = this.sheets[this.sheets.length - 1]!;
    const r = ++sheet.lastRow;
    let xml = `<row r="${r}">`;
    for (let i = 0; i < this.columns.length; i++) xml += cellXml(`${this.letters[i]}${r}`, this.columns[i]!.type, cells[i]);
    this.push(`${xml}</row>`);
    this.total++;
    if (this.buffered >= FLUSH_CHARS) await this.flush(false);
  }

  /** Completes the workbook. A workbook without data rows still has its header row. */
  async finish(): Promise<void> {
    if (this.finished) return;
    if (!this.sheetOpen) await this.startSheet();
    await this.endSheet();
    this.finished = true;
    const n = this.sheets.length;
    const lastCol = this.letters[this.letters.length - 1]!;
    await this.zip.file('xl/styles.xml', STYLES_XML);
    await this.zip.file(
      'xl/workbook.xml',
      `${XML_HEAD}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><bookViews><workbookView/></bookViews><sheets>${this.sheets
        .map((s, i) => `<sheet name="${xmlEscape(s.title)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('')}</sheets><definedNames>${this.sheets
        .map(
          (s, i) =>
            `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xmlEscape(`'${s.title.replace(/'/g, "''")}'`)}!$A$1:$${lastCol}$${s.lastRow}</definedName>`,
        )
        .join('')}</definedNames></workbook>`,
    );
    await this.zip.file(
      'xl/_rels/workbook.xml.rels',
      `${XML_HEAD}<Relationships xmlns="${NS_PKG_REL}">${this.sheets
        .map((_s, i) => `<Relationship Id="rId${i + 1}" Type="${NS_REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
        .join('')}<Relationship Id="rId${n + 1}" Type="${NS_REL}/styles" Target="styles.xml"/></Relationships>`,
    );
    await this.zip.file('_rels/.rels', ROOT_RELS_XML);
    await this.zip.file(
      '[Content_Types].xml',
      `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>${this.sheets
        .map((_s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`)
        .join('')}</Types>`,
    );
    await this.zip.end();
  }

  private push(xml: string): void {
    this.buffer.push(xml);
    this.buffered += xml.length;
  }

  private async flush(last: boolean): Promise<void> {
    const content = this.buffer.join('');
    this.buffer = [];
    this.buffered = 0;
    if (content.length > 0 || last) await this.zip.chunk(content, last);
  }

  private async startSheet(): Promise<void> {
    if (this.sheetOpen) await this.endSheet();
    const index = this.sheets.length;
    this.sheets.push({ title: sheetTitle(this.options.sheetName, index), lastRow: 1 });
    this.sheetOpen = true;
    await this.zip.begin(`xl/worksheets/sheet${index + 1}.xml`);
    const cols = this.columns
      .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? DEFAULT_WIDTH[c.type]}" customWidth="1"/>`)
      .join('');
    const header = this.columns
      .map((c, i) => `<c r="${this.letters[i]}1" s="${STYLE.header}" t="inlineStr"><is><t xml:space="preserve">${cellText(c.header)}</t></is></c>`)
      .join('');
    this.push(
      `${XML_HEAD}<worksheet xmlns="${NS_MAIN}"><sheetViews><sheetView workbookViewId="0"${index === 0 ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData><row r="1">${header}</row>`,
    );
  }

  private async endSheet(): Promise<void> {
    const sheet = this.sheets[this.sheets.length - 1]!;
    this.push(`</sheetData><autoFilter ref="A1:${this.letters[this.letters.length - 1]}${sheet.lastRow}"/></worksheet>`);
    await this.flush(true);
    this.sheetOpen = false;
  }
}
