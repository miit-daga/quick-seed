import { faker } from '@faker-js/faker';
import type { Row } from '../adapters/base-adapter';
import type { TableSchema } from '../types/schema';
import { ParsedField, parseField } from './field-definition';
import { RelationshipResolver } from './relationship-resolver';

type Reference = Extract<ParsedField, { kind: 'reference' }>;

function referencedValue(field: Reference, where: string, resolver: RelationshipResolver): unknown {
  const parent = resolver.getRandomRecord(field.table);
  if (!(field.column in parent)) {
    throw new Error(
      `Field ${where} references "${field.text}", but the inserted "${field.table}" records have no "${field.column}" column. ` +
        `Available columns: ${Object.keys(parent).join(', ')}.`
    );
  }
  return parent[field.column];
}

/** Runs a faker method or custom generator, naming the field if it throws (e.g. a faker method that needs arguments). */
function runGenerator(where: string, generate: () => unknown): unknown {
  try {
    return generate();
  } catch (error) {
    throw new Error(`Field ${where}: generating a value failed: ${(error as Error).message}`, { cause: error });
  }
}

function generateValue(field: ParsedField, where: string, resolver: RelationshipResolver): unknown {
  switch (field.kind) {
    case 'faker':
      return runGenerator(where, field.generate);
    case 'generator':
      return runGenerator(where, () => field.generate(faker, resolver.dbState));
    case 'fixed':
      return field.value;
    case 'reference':
      return referencedValue(field, where, resolver);
    case 'invalid':
      throw new Error(`Field ${where}: ${field.reason}.`);
  }
}

/**
 * Generates the rows for one table. Values keep their JavaScript types
 * (Dates, objects); each adapter converts them for its database.
 * @param resolver - Rows already inserted into earlier tables, for references.
 */
export function generateDataForTable(tableName: string, tableSchema: TableSchema, resolver: RelationshipResolver): Row[] {
  const fields = Object.entries(tableSchema.fields).map(([name, definition]) => ({ name, where: `"${tableName}.${name}"`, field: parseField(definition) }));
  return Array.from({ length: tableSchema.count }, () =>
    Object.fromEntries(fields.map(({ name, where, field }) => [name, generateValue(field, where, resolver)]))
  );
}
