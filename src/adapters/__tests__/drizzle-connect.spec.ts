import { DrizzleAdapter } from '../drizzle-adapter';
import type { DrizzleConnection } from '../drizzle-adapter';

describe('DrizzleAdapter.connect', () => {
  it.each([
    ['no db', { schema: {} }],
    ['no schema', { db: {} }],
    ['nothing', undefined],
  ])('explains what is missing (%s)', async (_name, connection) => {
    await expect(new DrizzleAdapter().connect(connection as unknown as DrizzleConnection)).rejects.toThrow('DrizzleAdapter needs { db, schema }');
  });

  it('explains a call before connect', async () => {
    await expect(new DrizzleAdapter().insert('t', [{ a: 1 }])).rejects.toThrow('called before connect');
  });
});
