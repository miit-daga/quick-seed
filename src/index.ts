// src/index.ts - Public API exports

// Core exports
export { Seeder, ProgressCallback } from './core/seeder';

// Type exports
export { Schema, TableSchema, FieldDefinition, CustomGenerator } from './types/schema';
export { SeederConfig } from './types/config';

// Adapter exports
export { 
  SqliteAdapter, 
  MysqlAdapter, 
  PostgresAdapter, 
  DrizzleAdapter, 
  PrismaAdapter, 
  IDatabaseAdapter 
} from './adapters';
