// faker is ESM-only; the attribute lets CommonJS TypeScript consumers load its types.
import type { Faker } from '@faker-js/faker' with { 'resolution-mode': 'import' };
import type { InsertOptions, Row } from '../adapters/base-adapter';

/** Rows inserted so far in this run, by table name. */
export type DbState = Record<string, Row[]>;

/**
 * A custom generator function.
 * @param faker - The faker instance.
 * @param dbState - The rows already inserted into earlier tables.
 */
export type CustomGenerator<T> = (faker: Faker, dbState: DbState) => T;

/**
 * Defines how a single field should be generated:
 * - a string naming a Faker.js method (e.g. 'person.firstName');
 * - `{ references: 'table.column' }` to pick a value from a previously seeded table;
 * - a custom generator function;
 * - a fixed value: a number, bigint, boolean or null, or `{ value: ... }` for anything else
 *   (fixed strings, arrays, JSON objects, dates).
 */
export type FieldDefinition =
  | string
  | number
  | bigint
  | boolean
  | null
  | { references: string }
  | { value: unknown }
  | CustomGenerator<unknown>;

/** The schema for one database table. */
export interface TableSchema {
  /** The number of records to generate. */
  count: number;
  /** Field names mapped to how each value is generated. */
  fields: Record<string, FieldDefinition>;
  /** Primary key and read-back strategy, for adapters that need them. */
  options?: InsertOptions;
}

/** Table names mapped to their schemas, for the whole database. */
export type Schema = Record<string, TableSchema>;
