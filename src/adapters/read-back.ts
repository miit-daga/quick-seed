import { InsertOptions, Row } from './base-adapter';

/**
 * The queries an adapter must provide so inserted rows can be read back on
 * databases or ORMs without RETURNING (MySQL, Prisma createMany).
 */
export interface ReadBackStore {
  /** Largest key in the table, or null when the table is empty. */
  maxKey(): Promise<unknown>;
  allKeys(): Promise<unknown[]>;
  insert(rows: Row[]): Promise<void>;
  rowsWithKeys(keys: unknown[]): Promise<Row[]>;
  /** Rows with a key greater than `key`, ordered by key; every row when `key` is null. */
  rowsAfterKey(key: unknown): Promise<Row[]>;
}

const hasValue = (value: unknown) => value !== undefined && value !== null;

/** A comparable form of a key; binary keys (Buffers) are compared by content. */
const keyId = (key: unknown) => (Buffer.isBuffer(key) ? `hex:${key.toString('hex')}` : `${typeof key}:${String(key)}`);

async function insertWithGivenKeys(store: ReadBackStore, rows: Row[], pk: string): Promise<Row[]> {
  await store.insert(rows);
  return store.rowsWithKeys(rows.map(row => row[pk]));
}

/** Compares the key lists from before and after the insert; works for any key type. */
async function insertAndLookUp(store: ReadBackStore, rows: Row[]): Promise<Row[]> {
  const existing = new Set((await store.allKeys()).map(keyId));
  await store.insert(rows);
  const newKeys = (await store.allKeys()).filter(key => !existing.has(keyId(key)));
  return store.rowsWithKeys(newKeys);
}

async function insertSequential(store: ReadBackStore, rows: Row[]): Promise<Row[]> {
  const lastKey = await store.maxKey();
  await store.insert(rows);
  return store.rowsAfterKey(lastKey);
}

type ReadBackPath = 'given keys' | 'lookup' | 'sequential';

/** What to check when the rows read back do not match the rows inserted, per read-back path. */
const MISMATCH_ADVICE: Record<ReadBackPath, (pk: string) => string> = {
  'given keys': pk =>
    `The rows were looked up by the "${pk}" values the schema generated. Check that those values fit the column ` +
    `(an integer key rounds fractions, a short text key truncates) and are unique.`,
  sequential: pk =>
    `With strategy "sequential" the primary key "${pk}" must grow with every insert (auto-increment). ` +
    `For keys the database generates in any order (UUIDs), set "options": { "strategy": "lookup" } on this table, ` +
    `or generate the key in the schema.`,
  lookup: () => 'Rows were found by comparing the table\'s keys before and after the insert.',
};

/**
 * Inserts rows and returns them as stored. Run it inside a transaction: on a
 * mismatch it throws, and the caller's rollback undoes the insert.
 * @throws When the rows read back are not exactly the rows inserted.
 */
export async function insertAndReadBack(store: ReadBackStore, tableName: string, rows: Row[], options: InsertOptions = {}): Promise<Row[]> {
  const pk = options.pk ?? 'id';
  const path: ReadBackPath = rows.every(row => hasValue(row[pk])) ? 'given keys' : (options.strategy ?? 'sequential');
  const inserted =
    path === 'given keys' ? await insertWithGivenKeys(store, rows, pk)
    : path === 'lookup' ? await insertAndLookUp(store, rows)
    : await insertSequential(store, rows);

  if (inserted.length !== rows.length) {
    throw new Error(
      `Inserted ${rows.length} rows into "${tableName}" but read back ${inserted.length}. ${MISMATCH_ADVICE[path](pk)} ` +
        `Another process inserting into the table at the same time also causes this.`
    );
  }
  return inserted;
}
