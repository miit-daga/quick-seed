import fs from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';
import { IDatabaseAdapter, InsertOptions, Row } from './base-adapter';
import { loadDriver } from './load-driver';
import { columnNames, quoteIdentifier, toJsonIfStructured, toSqliteScalar } from './sql-builder';

/** better-sqlite3 binds only numbers, strings, bigints, buffers and null. */
const toSqliteValue = (value: unknown) => toJsonIfStructured(toSqliteScalar(value));

/** An adapter for SQLite files using better-sqlite3. Each table is inserted in one transaction. */
export class SqliteAdapter implements IDatabaseAdapter<string> {
  private db?: Database.Database;

  /** @param dbPath - Path to an existing database file, or ':memory:'. */
  public async connect(dbPath: string): Promise<void> {
    const Driver = loadDriver<typeof Database>('better-sqlite3', 'SqliteAdapter');
    // Seeding needs existing tables, so a mistyped path is an error instead of a new empty file.
    if (dbPath !== ':memory:' && !fs.existsSync(dbPath)) {
      throw new Error(`SQLite database file not found: ${path.resolve(dbPath)}`);
    }
    this.db = new Driver(dbPath);
  }

  /** `options` is accepted for a uniform API; RETURNING makes pk and strategy unnecessary here. */
  public async insert(tableName: string, rows: Row[], _options?: InsertOptions): Promise<Row[]> {
    if (rows.length === 0) return [];
    const db = this.db;
    if (!db) throw new Error('SqliteAdapter.insert called before connect.');
    const columns = columnNames(rows);
    const table = quoteIdentifier(tableName);
    const statement = db.prepare(
      columns.length === 0
        ? `INSERT INTO ${table} DEFAULT VALUES RETURNING *`
        : `INSERT INTO ${table} (${columns.map(name => quoteIdentifier(name)).join(', ')}) VALUES (${columns.map(() => '?').join(', ')}) RETURNING *`
    );
    const insertAll = db.transaction((all: Row[]) => all.map(row => statement.get(columns.map(column => toSqliteValue(row[column]))) as Row));
    return insertAll(rows);
  }

  public async disconnect(): Promise<void> {
    this.db?.close();
    this.db = undefined;
  }
}
