import type { IDatabaseAdapter, Row } from '../../adapters/base-adapter';
import { Seeder } from '../seeder';

function memoryAdapter(): IDatabaseAdapter<string> & { disconnected: boolean } {
  let nextId = 1;
  return {
    disconnected: false,
    connect: async () => undefined,
    insert: async (_table: string, rows: Row[]) => rows.map(row => ({ id: nextId++, ...row })),
    async disconnect() { this.disconnected = true; },
  };
}

const schema = {
  users: { count: 2, fields: { name: 'person.firstName' } },
  posts: { count: 3, fields: { user_id: { references: 'users.id' } } },
};

describe('Seeder logging', () => {
  afterEach(() => jest.restoreAllMocks());

  it('logs to console.log by default', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    await new Seeder({ adapter: memoryAdapter() }).seed(schema, 'memory');
    const lines = log.mock.calls.map(([line]) => String(line));
    expect(lines[0]).toBe('Seeding order: users -> posts');
    expect(lines).toContain('posts: inserted 3 rows');
    expect(lines.at(-1)).toMatch(/^Seeding completed in \d+\.\d{2}s\.$/);
  });

  it('sends lines to a custom logger and not to the console', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const lines: string[] = [];
    await new Seeder({ adapter: memoryAdapter(), logger: line => lines.push(line) }).seed(schema, 'memory');
    expect(log).not.toHaveBeenCalled();
    expect(lines).toHaveLength(4);
  });

  it('throws errors without printing them, and still disconnects', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const adapter = memoryAdapter();
    adapter.insert = async () => { throw new Error('insert failed'); };
    await expect(new Seeder({ adapter, logger: () => undefined }).seed(schema, 'memory')).rejects.toThrow('insert failed');
    expect(error).not.toHaveBeenCalled();
    expect(adapter.disconnected).toBe(true);
  });
});
