import { Schema } from '../types/schema';
import { parseField } from './field-definition';

/** Other tables in the schema that a table's fields reference. */
function referencedTables(schema: Schema, tableName: string): string[] {
  return Object.values(schema[tableName].fields)
    .map(parseField)
    .flatMap(field => (field.kind === 'reference' ? [field.table] : []))
    .filter(table => table !== tableName && Object.hasOwn(schema, table));
}

/**
 * Orders tables so every table comes after the tables it references
 * (a topological sort, one dependency layer at a time, in schema order within a layer).
 * @throws When tables reference each other in a cycle.
 */
export function getExecutionOrder(schema: Schema): string[] {
  const pending = new Map(Object.keys(schema).map(table => [table, new Set(referencedTables(schema, table))]));
  const order: string[] = [];

  while (pending.size > 0) {
    const ready = [...pending].filter(([, dependencies]) => dependencies.size === 0).map(([table]) => table);
    if (ready.length === 0) {
      throw new Error(`Circular dependency detected involving tables: ${[...pending.keys()].join(', ')}`);
    }
    for (const table of ready) {
      order.push(table);
      pending.delete(table);
    }
    for (const dependencies of pending.values()) {
      ready.forEach(table => dependencies.delete(table));
    }
  }
  return order;
}
