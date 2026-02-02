/**
 * Test that the /adapters subpath export works correctly
 */

import { 
  SqliteAdapter, 
  MysqlAdapter, 
  PostgresAdapter, 
  DrizzleAdapter, 
  PrismaAdapter,
  IDatabaseAdapter 
} from '../index';

describe('Adapters Subpath Export', () => {
  test('All adapters are available from /adapters subpath', () => {
    expect(SqliteAdapter).toBeDefined();
    expect(MysqlAdapter).toBeDefined();
    expect(PostgresAdapter).toBeDefined();
    expect(DrizzleAdapter).toBeDefined();
    expect(PrismaAdapter).toBeDefined();
  });

  test('Each adapter is a constructor function', () => {
    expect(typeof SqliteAdapter).toBe('function');
    expect(typeof MysqlAdapter).toBe('function');
    expect(typeof PostgresAdapter).toBe('function');
    expect(typeof DrizzleAdapter).toBe('function');
    expect(typeof PrismaAdapter).toBe('function');
  });

  test('Can instantiate adapters', () => {
    const sqliteAdapter = new SqliteAdapter();
    const mysqlAdapter = new MysqlAdapter();
    const postgresAdapter = new PostgresAdapter();
    const drizzleAdapter = new DrizzleAdapter();
    const prismaAdapter = new PrismaAdapter();

    expect(sqliteAdapter).toBeInstanceOf(SqliteAdapter);
    expect(mysqlAdapter).toBeInstanceOf(MysqlAdapter);
    expect(postgresAdapter).toBeInstanceOf(PostgresAdapter);
    expect(drizzleAdapter).toBeInstanceOf(DrizzleAdapter);
    expect(prismaAdapter).toBeInstanceOf(PrismaAdapter);
  });

  test('Adapters implement IDatabaseAdapter interface', () => {
    const sqliteAdapter: IDatabaseAdapter = new SqliteAdapter();
    
    // Check that required methods exist
    expect(typeof sqliteAdapter.connect).toBe('function');
    expect(typeof sqliteAdapter.insert).toBe('function');
    expect(typeof sqliteAdapter.disconnect).toBe('function');
  });
});
