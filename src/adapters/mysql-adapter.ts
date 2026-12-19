import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { IDatabaseAdapter, InsertOptions, Row } from './base-adapter';
import { loadDriver } from './load-driver';
import { insertAndReadBack, ReadBackStore } from './read-back';
import { chunkRows, columnNames, quoteIdentifier, toJsonIfStructured } from './sql-builder';
import { runInTransaction } from './transaction';

/** Rows per INSERT statement, to stay well under max_allowed_packet. */
const MAX_ROWS_PER_INSERT = 1000;

const q = (name: string) => quoteIdentifier(name, '`');

function mysqlStore(conn: PoolConnection, tableName: string, pk: string): ReadBackStore {
  const table = q(tableName);
  const key = q(pk);
  const select = async (sql: string, params: unknown[] = []) => (await conn.query<RowDataPacket[]>(sql, params))[0] as Row[];

  return {
    maxKey: async () => (await select(`SELECT MAX(${key}) AS k FROM ${table}`))[0]?.k ?? null,
    allKeys: async () => (await select(`SELECT ${key} AS k FROM ${table}`)).map(row => row.k),
    insert: async rows => {
      const columns = columnNames(rows);
      const sql = `INSERT INTO ${table} (${columns.map(q).join(', ')}) VALUES ?`;
      for (const chunk of chunkRows(rows, columns.length, Infinity, MAX_ROWS_PER_INSERT)) {
        await (columns.length === 0
          ? conn.query(`INSERT INTO ${table} () VALUES ${chunk.map(() => '()').join(', ')}`)
          : conn.query(sql, [chunk.map(row => columns.map(column => toJsonIfStructured(row[column])))]));
      }
    },
    rowsWithKeys: async keys => (keys.length ? select(`SELECT * FROM ${table} WHERE ${key} IN (?) ORDER BY ${key}`, [keys]) : []),
    rowsAfterKey: k =>
      k === null
        ? select(`SELECT * FROM ${table} ORDER BY ${key}`)
        : select(`SELECT * FROM ${table} WHERE ${key} > ? ORDER BY ${key}`, [k]),
  };
}

/**
 * Adds the likely fix to MySQL's "Unknown column" error when it is about the primary key used for
 * reading rows back. Not when the key is one of the schema's fields: then that field is the problem.
 */
function explainMissingKey(error: unknown, tableName: string, pk: string, rows: Row[]): unknown {
  const isMissingKey =
    (error as { code?: string }).code === 'ER_BAD_FIELD_ERROR' && String((error as Error).message).includes(`'${pk}'`) && !(pk in rows[0]);
  if (!isMissingKey) return error;
  return new Error(`Table "${tableName}" has no column "${pk}". Set options.pk to its primary key column, e.g. { "options": { "pk": "user_id" } }.`, { cause: error });
}

/**
 * An adapter for MySQL / MariaDB using mysql2. MySQL has no RETURNING, so
 * inserted rows are read back by primary key inside the same transaction.
 */
export class MysqlAdapter implements IDatabaseAdapter<string> {
  private pool?: Pool;

  /** @param connectionUri - e.g. 'mysql://user:password@host:3306/database' */
  public async connect(connectionUri: string): Promise<void> {
    const mysql = loadDriver<typeof import('mysql2/promise')>('mysql2/promise', 'MysqlAdapter');
    this.pool = mysql.createPool(connectionUri);
    (await this.pool.getConnection()).release();
  }

  public async insert(tableName: string, rows: Row[], options: InsertOptions = {}): Promise<Row[]> {
    if (rows.length === 0) return [];
    if (!this.pool) throw new Error('MysqlAdapter.insert called before connect.');
    const pk = options.pk ?? 'id';
    const conn = await this.pool.getConnection();
    const control = {
      begin: () => conn.beginTransaction(),
      commit: () => conn.commit(),
      rollback: () => conn.rollback(),
      release: (broken: boolean) => (broken ? conn.destroy() : conn.release()),
    };
    try {
      return await runInTransaction(control, () => insertAndReadBack(mysqlStore(conn, tableName, pk), tableName, rows, options));
    } catch (error) {
      throw explainMissingKey(error, tableName, pk, rows);
    }
  }

  public async disconnect(): Promise<void> {
    await this.pool?.end();
    this.pool = undefined;
  }
}
