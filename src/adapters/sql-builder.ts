import type { Row } from './base-adapter';

/**
 * Quotes a table or column name for SQL. Dotted names ("schema.table") are
 * quoted part by part, and the quote character is doubled inside each part.
 * @param name - The identifier, optionally schema-qualified.
 * @param quote - '"' for SQLite/PostgreSQL, '`' for MySQL.
 */
export function quoteIdentifier(name: string, quote: '"' | '`' = '"'): string {
  return name
    .split('.')
    .map(part => `${quote}${part.split(quote).join(quote + quote)}${quote}`)
    .join('.');
}

/**
 * Splits rows into chunks so one statement never exceeds a database's limit
 * on bound parameters.
 * @param rows - The rows to split.
 * @param columnCount - Number of bound values per row.
 * @param maxParams - The database's parameter limit for one statement.
 * @param maxRows - Upper bound on rows per chunk, to keep statements a sane size.
 */
export function chunkRows<T>(rows: T[], columnCount: number, maxParams: number, maxRows = 1000): T[][] {
  const size = Math.max(1, Math.min(maxRows, Math.floor(maxParams / Math.max(1, columnCount))));
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += size) {
    chunks.push(rows.slice(i, i + size));
  }
  return chunks;
}

/**
 * Column names for an insert, taken from the first row (every generated row has the same fields).
 * Empty when the table's `fields` are empty, which inserts rows made only of column defaults.
 */
export function columnNames(rows: Row[]): string[] {
  return Object.keys(rows[0] ?? {});
}

/** True for plain objects and arrays, which drivers without JSON support need as JSON text. */
export function isStructured(value: unknown): value is object {
  return typeof value === 'object' && value !== null && !(value instanceof Date) && !Buffer.isBuffer(value);
}

/** Encodes plain objects and arrays as JSON text and leaves every other value alone. */
export function toJsonIfStructured(value: unknown): unknown {
  return isStructured(value) ? JSON.stringify(value) : value;
}

/** better-sqlite3 cannot bind Dates or booleans: Dates become ISO text, booleans 1/0. */
export function toSqliteScalar(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}
