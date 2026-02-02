/**
 * Integration tests to verify public API exports work correctly
 * These tests ensure users can import all necessary components from the library
 */

import { 
  Seeder, 
  Schema, 
  TableSchema, 
  FieldDefinition, 
  CustomGenerator,
  SeederConfig,
  ProgressCallback,
  SqliteAdapter, 
  MysqlAdapter, 
  PostgresAdapter, 
  DrizzleAdapter, 
  PrismaAdapter
} from '../index';

describe('Public API Exports', () => {
  describe('Core Classes', () => {
    test('Seeder class is exported and is a constructor', () => {
      expect(Seeder).toBeDefined();
      expect(typeof Seeder).toBe('function');
      expect(Seeder.prototype.constructor).toBe(Seeder);
    });
  });

  describe('Database Adapters', () => {
    test('SqliteAdapter is exported', () => {
      expect(SqliteAdapter).toBeDefined();
      expect(typeof SqliteAdapter).toBe('function');
    });

    test('MysqlAdapter is exported', () => {
      expect(MysqlAdapter).toBeDefined();
      expect(typeof MysqlAdapter).toBe('function');
    });

    test('PostgresAdapter is exported', () => {
      expect(PostgresAdapter).toBeDefined();
      expect(typeof PostgresAdapter).toBe('function');
    });

    test('DrizzleAdapter is exported', () => {
      expect(DrizzleAdapter).toBeDefined();
      expect(typeof DrizzleAdapter).toBe('function');
    });

    test('PrismaAdapter is exported', () => {
      expect(PrismaAdapter).toBeDefined();
      expect(typeof PrismaAdapter).toBe('function');
    });
  });

  describe('Types are exportable', () => {
    test('Schema type can be used', () => {
      const testSchema: Schema = {
        users: {
          count: 5,
          fields: {
            name: 'person.fullName',
            email: 'internet.email',
          },
        },
      };
      
      expect(testSchema).toBeDefined();
      expect(testSchema.users.count).toBe(5);
      expect(testSchema.users.fields.name).toBe('person.fullName');
    });

    test('TableSchema type can be used', () => {
      const tableSchema: TableSchema = {
        count: 10,
        fields: {
          title: 'lorem.sentence',
        },
      };
      
      expect(tableSchema).toBeDefined();
      expect(tableSchema.count).toBe(10);
    });

    test('FieldDefinition type can be used with string', () => {
      const fieldDef: FieldDefinition = 'person.firstName';
      expect(fieldDef).toBe('person.firstName');
    });

    test('FieldDefinition type can be used with references', () => {
      const fieldDef: FieldDefinition = { references: 'users.id' };
      expect(fieldDef).toEqual({ references: 'users.id' });
    });

    test('CustomGenerator type can be used', () => {
      const customGen: CustomGenerator<string> = () => {
        return 'custom-value';
      };
      
      expect(typeof customGen).toBe('function');
      expect(customGen({} as any, {})).toBe('custom-value');
    });

    test('SeederConfig type can be used', () => {
      const config: SeederConfig = {
        adapter: new SqliteAdapter(),
      };
      
      expect(config).toBeDefined();
      expect(config.adapter).toBeInstanceOf(SqliteAdapter);
    });

    test('ProgressCallback type can be used', () => {
      const callback: ProgressCallback = (event) => {
        console.log(event.phase);
      };
      
      expect(typeof callback).toBe('function');
    });
  });

  describe('End-to-End Usage', () => {
    test('Can create a Seeder instance with adapter', () => {
      const seeder = new Seeder({
        adapter: new SqliteAdapter(),
      });
      
      expect(seeder).toBeInstanceOf(Seeder);
    });

    test('Can create a complete seeding setup', () => {
      const schema: Schema = {
        users: {
          count: 3,
          fields: {
            fullName: 'person.fullName',
            email: 'internet.email',
          },
        },
      };

      const seeder = new Seeder({
        adapter: new SqliteAdapter(),
      });

      expect(seeder).toBeInstanceOf(Seeder);
      expect(schema.users.count).toBe(3);
    });

    test('Can use progress callback', () => {
      const progressEvents: string[] = [];
      
      const seeder = new Seeder({
        adapter: new SqliteAdapter(),
        progressCallback: (event) => {
          progressEvents.push(event.phase);
        },
      });

      expect(seeder).toBeInstanceOf(Seeder);
    });
  });
});
