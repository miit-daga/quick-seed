import type { Column, DrizzleEntityClass, Table } from 'drizzle-orm';
import { IDatabaseAdapter, InsertOptions, Row } from './base-adapter';
import { loadDriver } from './load-driver';
import { insertAndReadBack, ReadBackStore } from './read-back';
import { chunkRows, isStructured, toSqliteScalar } from './sql-builder';

/**
 * A Drizzle database instance (node-postgres, mysql2, better-sqlite3, ...).
 * Exception to the no-`any` rule: Drizzle's query builders are generic per dialect
 * and its `dialect` field is not in its public types, so no narrower type accepts all of them.
 */
type DrizzleDatabase = any;

export interface DrizzleConnection {
  db: DrizzleDatabase;
  /** Your Drizzle schema module; table keys in the seed schema are its export names. */
  schema: Record<string, unknown>;
}

type Dialect = 'pg' | 'mysql' | 'sqlite';

interface DrizzleModules {
  core: typeof import('drizzle-orm');
  dialects: Record<Dialect, DrizzleEntityClass<unknown>>;
  /** Synchronous SQLite drivers (better-sqlite3) need a synchronous transaction. */
  syncSqlite: DrizzleEntityClass<unknown>;
}

let drizzleModules: DrizzleModules | undefined;

/** drizzle-orm is an optional peer dependency, loaded the first time a DrizzleAdapter is used. */
function drizzle(): DrizzleModules {
  const load = <T>(name: string) => loadDriver<T>(name, 'DrizzleAdapter');
  drizzleModules ??= {
    core: load<typeof import('drizzle-orm')>('drizzle-orm'),
    dialects: {
      pg: load<typeof import('drizzle-orm/pg-core')>('drizzle-orm/pg-core').PgDialect,
      mysql: load<typeof import('drizzle-orm/mysql-core')>('drizzle-orm/mysql-core').MySqlDialect,
      sqlite: load<typeof import('drizzle-orm/sqlite-core')>('drizzle-orm/sqlite-core').SQLiteDialect,
    },
    syncSqlite: load<typeof import('drizzle-orm/sqlite-core')>('drizzle-orm/sqlite-core').SQLiteSyncDialect,
  };
  return drizzleModules;
}

/** Bound-parameter limit of one statement, per dialect. */
const MAX_PARAMS: Record<Dialect, number> = { pg: 65535, mysql: 65535, sqlite: 32766 };

function detectDialect(db: DrizzleDatabase): Dialect {
  const { core, dialects } = drizzle();
  const match = (Object.keys(dialects) as Dialect[]).find(name => core.is(db.dialect, dialects[name]));
  if (!match) {
    throw new Error('Unsupported Drizzle database: expected a PostgreSQL, MySQL or SQLite Drizzle instance.');
  }
  return match;
}

/** Closes the driver behind a Drizzle instance: `end()` for pg and mysql2, `close()` for SQLite drivers. */
async function closeClient(client: { end?: () => unknown; close?: () => unknown } | undefined): Promise<void> {
  if (typeof client?.end === 'function') {
    await client.end();
  } else if (typeof client?.close === 'function') {
    await client.close();
  }
}

/** Drizzle encodes values for these column types itself (JSON columns, PostgreSQL array columns). */
const SELF_ENCODING_TYPES = new Set(['json', 'array']);

/** SQLite columns in Drizzle's 'timestamp' or 'boolean' mode convert Dates and booleans themselves. */
const SQLITE_SELF_MAPPING_TYPES = new Set(['date', 'boolean']);

/**
 * Objects and arrays become JSON text, except for columns Drizzle encodes itself.
 * On SQLite, Dates and booleans in plain columns are converted as better-sqlite3 cannot bind them.
 */
function serializeForColumns(table: Table, rows: Row[], dialect: Dialect): Row[] {
  const columns: Record<string, Column> = drizzle().core.getTableColumns(table);
  const encode = (column: string, value: unknown) => {
    const type = columns[column]?.dataType;
    if (isStructured(value)) return SELF_ENCODING_TYPES.has(type) ? value : JSON.stringify(value);
    return dialect === 'sqlite' && !SQLITE_SELF_MAPPING_TYPES.has(type) ? toSqliteScalar(value) : value;
  };
  return rows.map(row => Object.fromEntries(Object.entries(row).map(([column, value]) => [column, encode(column, value)])));
}

/**
 * Drizzle silently skips values whose key is not a property of the table, so
 * a field named after the database column (full_name instead of fullName)
 * would insert NULL. Reject those up front, naming the property to use.
 */
function assertKnownFields(table: Table, tableName: string, row: Row): void {
  const columns: Record<string, Column> = drizzle().core.getTableColumns(table);
  const problems = Object.keys(row)
    .filter(field => !(field in columns))
    .map(field => unknownPropertyProblem(columns, field));
  if (problems.length > 0) {
    throw new Error(`Drizzle table "${tableName}": ${problems.join('; ')}. Field names must be the table's property names: ${Object.keys(columns).join(', ')}.`);
  }
}

/** Explains a name that is not a table property, pointing to the property when it is a database column name. */
function unknownPropertyProblem(columns: Record<string, Column>, name: string): string {
  const property = Object.keys(columns).find(key => columns[key].name === name);
  return property ? `"${name}" is a database column name; use the property name "${property}"` : `"${name}" is not a column`;
}

function drizzleMysqlStore(tx: DrizzleDatabase, table: Table, key: Column, batches: (rows: Row[]) => Row[][]): ReadBackStore {
  const { desc, gt, inArray } = drizzle().core;
  const selectAll = () => tx.select().from(table);
  return {
    maxKey: async () => (await tx.select({ k: key }).from(table).orderBy(desc(key)).limit(1))[0]?.k ?? null,
    allKeys: async () => (await tx.select({ k: key }).from(table)).map((row: Row) => row.k),
    insert: async rows => {
      for (const batch of batches(rows)) await tx.insert(table).values(batch);
    },
    rowsWithKeys: async keys => {
      const found: Row[] = [];
      for (const batch of chunkRows(keys, 1, MAX_PARAMS.mysql, MAX_PARAMS.mysql)) {
        found.push(...(await selectAll().where(inArray(key, batch))));
      }
      return found;
    },
    rowsAfterKey: k => (k === null ? selectAll() : selectAll().where(gt(key, k))).orderBy(key),
  };
}

/** An adapter that inserts through a Drizzle database instance and its schema. */
export class DrizzleAdapter implements IDatabaseAdapter<DrizzleConnection> {
  private db: DrizzleDatabase;
  private schema: Record<string, unknown> = {};
  private dialect: Dialect = 'pg';

  public async connect(connection: DrizzleConnection): Promise<void> {
    const { db, schema } = connection ?? {};
    if (!db || typeof schema !== 'object' || schema === null) {
      throw new Error('DrizzleAdapter needs { db, schema }: your Drizzle database instance and your Drizzle schema module.');
    }
    this.db = db;
    this.schema = schema;
    this.dialect = detectDialect(db);
  }

  public async insert(tableName: string, rows: Row[], options: InsertOptions = {}): Promise<Row[]> {
    if (rows.length === 0) return [];
    if (!this.db) throw new Error('DrizzleAdapter.insert called before connect.');
    const table = this.getTable(tableName);
    assertKnownFields(table, tableName, rows[0]);
    const values = serializeForColumns(table, rows, this.dialect);
    const columnCount = Object.keys(drizzle().core.getTableColumns(table)).length;
    const batches = (all: Row[]) => chunkRows(all, columnCount, MAX_PARAMS[this.dialect]);

    if (this.dialect === 'mysql') {
      const key = this.getKeyColumn(table, tableName, options.pk ?? 'id');
      return this.db.transaction((tx: DrizzleDatabase) => insertAndReadBack(drizzleMysqlStore(tx, table, key, batches), tableName, values, options));
    }
    const { core, syncSqlite } = drizzle();
    if (core.is(this.db.dialect, syncSqlite)) {
      // better-sqlite3 cannot await inside a transaction, so its batches run synchronously with .all().
      return this.db.transaction((tx: DrizzleDatabase) => batches(values).flatMap(batch => tx.insert(table).values(batch).returning().all()));
    }
    return this.db.transaction((tx: DrizzleDatabase) => insertBatchesReturning(tx, table, batches(values)));
  }

  public async disconnect(): Promise<void> {
    await closeClient(this.db?.$client);
  }

  private getTable(tableName: string): Table {
    const table = this.schema[tableName];
    const { is, Table } = drizzle().core;
    if (!is(table, Table)) {
      throw new Error(`Table "${tableName}" not found in the Drizzle schema. Use the schema export name as the table key.`);
    }
    return table;
  }

  private getKeyColumn(table: Table, tableName: string, pk: string): Column {
    const columns: Record<string, Column> = drizzle().core.getTableColumns(table);
    const key: Column | undefined = columns[pk];
    if (!key) {
      throw new Error(`Drizzle table "${tableName}", options.pk: ${unknownPropertyProblem(columns, pk)}. Set options.pk to the property name of the primary key.`);
    }
    return key;
  }
}

async function insertBatchesReturning(db: DrizzleDatabase, table: Table, batches: Row[][]): Promise<Row[]> {
  const inserted: Row[] = [];
  for (const batch of batches) {
    inserted.push(...(await db.insert(table).values(batch).returning()));
  }
  return inserted;
}
