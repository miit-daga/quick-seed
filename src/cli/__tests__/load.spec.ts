import fs from 'fs';
import os from 'os';
import path from 'path';
import { PostgresAdapter } from '../../adapters/postgres-adapter';
import { loadConfig, loadSchemas } from '../load';

function folder(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-load-'));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(root, name), content);
  return root;
}

const cjsConfig = (adapter: string) => `module.exports = { adapter: ${JSON.stringify(adapter)}, connection: 'x' };`;

describe('loadConfig', () => {
  it('resolves a built-in adapter name', async () => {
    const dir = folder({ 'c.cjs': cjsConfig('postgres') });
    const config = await loadConfig(path.join(dir, 'c.cjs'));
    expect(config.adapter).toBeInstanceOf(PostgresAdapter);
    expect(config.connection).toBe('x');
  });

  it.each(['toString', 'oracle'])('rejects the unknown adapter "%s"', async name => {
    const dir = folder({ 'c.cjs': cjsConfig(name) });
    await expect(loadConfig(path.join(dir, 'c.cjs'))).rejects.toThrow(`Unknown adapter "${name}"`);
  });

  it('rejects an object that is not an adapter', async () => {
    const dir = folder({ 'c.cjs': `module.exports = { adapter: { connect() {} }, connection: 'x' };` });
    await expect(loadConfig(path.join(dir, 'c.cjs'))).rejects.toThrow('must be an adapter name or an adapter instance');
  });

  it('explains a missing connection, e.g. an unset environment variable', async () => {
    const dir = folder({ 'c.cjs': `module.exports = { adapter: 'postgres', connection: undefined };` });
    await expect(loadConfig(path.join(dir, 'c.cjs'))).rejects.toThrow('check the variable is set');
  });
});

describe('loadSchemas', () => {
  it('merges several files', async () => {
    const dir = folder({ 'a.json': '{"users":{"count":1,"fields":{}}}', 'b.cjs': 'module.exports = { posts: { count: 2, fields: {} } };' });
    const schema = await loadSchemas([path.join(dir, 'a.json'), path.join(dir, 'b.cjs')]);
    expect(Object.keys(schema)).toEqual(['users', 'posts']);
  });

  it('rejects a table defined in two files', async () => {
    const dir = folder({ 'a.json': '{"users":{"count":1,"fields":{}}}', 'b.json': '{"users":{"count":2,"fields":{}}}' });
    await expect(loadSchemas([path.join(dir, 'a.json'), path.join(dir, 'b.json')])).rejects.toThrow('Table "users" is defined in both');
  });

  it('rejects unsupported file types and missing files', async () => {
    const dir = folder({ 's.yaml': 'users: {}' });
    await expect(loadSchemas([path.join(dir, 's.yaml')])).rejects.toThrow('Unsupported file type');
    await expect(loadSchemas([path.join(dir, 'nope.json')])).rejects.toThrow('File not found');
  });
});

describe('loader nits', () => {
  it('rejects a schema file that exports null', async () => {
    const dir = folder({ 's.cjs': 'module.exports = null;' });
    await expect(loadSchemas([path.join(dir, 's.cjs')])).rejects.toThrow('must export an object mapping table names');
  });

  it('rejects a config file that exports null', async () => {
    const dir = folder({ 'c.cjs': 'module.exports = null;' });
    await expect(loadConfig(path.join(dir, 'c.cjs'))).rejects.toThrow('must export "adapter" and "connection"');
  });
});
