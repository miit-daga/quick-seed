import type { Pool } from 'pg';
import { IDatabaseAdapter, InsertOptions, Row } from './base-adapter';
import { loadDriver } from './load-driver';
import { chunkRows, columnNames, quoteIdentifier } from './sql-builder';
import { runInTransaction } from './transaction';

/** PostgreSQL's limit on bound parameters in one statement. */
const PG_MAX_PARAMS = 65535;

/** Builds `($1, $2), ($3, $4), ...` for a multi-row insert. */
function valuePlaceholders(rowCount: number, columnCount: number): string {
  return Array.from({ length: rowCount }, (_, row) => {
    const params = Array.from({ length: columnCount }, (__, col) => `$${row * columnCount + col + 1}`);
    return `(${params.join(', ')})`;
  }).join(', ');
}

function insertStatement(tableName: string, columns: string[], rowCount: number): string {
  const table = quoteIdentifier(tableName);
  if (columns.length === 0) {
    // A zero-column SELECT inserts rows made only of column defaults.
    return `INSERT INTO ${table} SELECT FROM generate_series(1, ${rowCount}) RETURNING *`;
  }
  const columnList = columns.map(name => quoteIdentifier(name)).join(', ');
  return `INSERT INTO ${table} (${columnList}) VALUES ${valuePlaceholders(rowCount, columns.length)} RETURNING *`;
}

/** An adapter for PostgreSQL using pg. Each table is inserted in batches inside one transaction. */
export class PostgresAdapter implements IDatabaseAdapter<string> {
  private pool?: Pool;

  /** @param connectionString - e.g. 'postgresql://user:password@host:5432/database' */
  public async connect(connectionString: string): Promise<void> {
    const pg = loadDriver<typeof import('pg')>('pg', 'PostgresAdapter');
    this.pool = new pg.Pool({ connectionString });
    // An idle client whose connection drops emits 'error'; without a listener that crashes the process. The pool discards it.
    this.pool.on('error', () => undefined);
    (await this.pool.connect()).release();
  }

  /** `options` is accepted for a uniform API; RETURNING makes pk and strategy unnecessary here. */
  public async insert(tableName: string, rows: Row[], _options?: InsertOptions): Promise<Row[]> {
    if (rows.length === 0) return [];
    if (!this.pool) throw new Error('PostgresAdapter.insert called before connect.');
    const columns = columnNames(rows);

    const client = await this.pool.connect();
    // A dropped connection also rejects the running query; this listener only stops the 'error' event crashing the process.
    const ignore = () => undefined;
    client.on('error', ignore);
    const control = {
      begin: () => client.query('BEGIN'),
      commit: () => client.query('COMMIT'),
      rollback: () => client.query('ROLLBACK'),
      release: (broken: boolean) => {
        client.off('error', ignore);
        client.release(broken);
      },
    };
    return runInTransaction(control, async () => {
      const inserted: Row[] = [];
      for (const chunk of chunkRows(rows, columns.length, PG_MAX_PARAMS)) {
        const values = chunk.flatMap(row => columns.map(column => row[column]));
        inserted.push(...(await client.query(insertStatement(tableName, columns, chunk.length), values)).rows);
      }
      return inserted;
    });
  }

  public async disconnect(): Promise<void> {
    await this.pool?.end();
    this.pool = undefined;
  }
}
