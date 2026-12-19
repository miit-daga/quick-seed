import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { SqliteAdapter } from '../sqlite-adapter';

let file = '';

async function fileAdapter(ddl: string): Promise<SqliteAdapter> {
  file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'qs-sqlite-')), 'test.db');
  const setup = new Database(file);
  setup.exec(ddl);
  setup.close();
  const adapter = new SqliteAdapter();
  await adapter.connect(file);
  return adapter;
}

const count = (table: string) => {
  const db = new Database(file, { readonly: true });
  const result = db.prepare(`SELECT count(*) AS n FROM ${table}`).get();
  db.close();
  return result;
};

describe('SqliteAdapter', () => {
  it('converts dates, booleans and objects, and returns rows with keys', async () => {
    const adapter = await fileAdapter('CREATE TABLE t (id INTEGER PRIMARY KEY, at TEXT, ok INTEGER, meta TEXT, blob BLOB)');
    const rows = await adapter.insert('t', [{ at: new Date('2024-01-02T03:04:05Z'), ok: true, meta: { a: 1 }, blob: Buffer.from('hi') }]);
    expect(rows).toEqual([{ id: 1, at: '2024-01-02T03:04:05.000Z', ok: 1, meta: '{"a":1}', blob: Buffer.from('hi') }]);
    await adapter.disconnect();
  });

  it('quotes keyword table and column names', async () => {
    const adapter = await fileAdapter('CREATE TABLE "order" (id INTEGER PRIMARY KEY, "group" TEXT)');
    await expect(adapter.insert('order', [{ group: 'a' }])).resolves.toEqual([{ id: 1, group: 'a' }]);
    await adapter.disconnect();
  });

  it('inserts a table atomically', async () => {
    const adapter = await fileAdapter('CREATE TABLE u (id INTEGER PRIMARY KEY, code TEXT UNIQUE)');
    await expect(adapter.insert('u', [{ code: 'a' }, { code: 'b' }, { code: 'a' }])).rejects.toThrow('UNIQUE');
    await adapter.disconnect();
    expect(count('u')).toEqual({ n: 0 });
  });

  it('refuses a database file that does not exist', async () => {
    await expect(new SqliteAdapter().connect('./no-such-dir/typo.db')).rejects.toThrow('SQLite database file not found');
  });

  it('explains a call before connect', async () => {
    await expect(new SqliteAdapter().insert('t', [{ a: 1 }])).rejects.toThrow('called before connect');
  });
});
