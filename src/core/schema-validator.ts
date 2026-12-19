import { Schema } from '../types/schema';
import { isPlainObject, parseField } from './field-definition';
import { getExecutionOrder } from './schema-parser';

const STRATEGIES = ['sequential', 'lookup'];

function referenceProblem(schema: Schema, tableName: string, where: string, table: string): string | undefined {
  if (table === tableName) {
    return `Field ${where} references its own table "${tableName}". Rows of a table do not exist while it is generated, so leave this column out (or null) and set it afterwards with SQL; see README, "Self-Referencing Relationships".`;
  }
  if (!Object.hasOwn(schema, table)) {
    return `Field ${where} references table "${table}", which is not in the schema.`;
  }
  const target: unknown = schema[table];
  if (isPlainObject(target) && target.count === 0 && schema[tableName].count > 0) {
    return `Field ${where} references table "${table}", which has "count": 0, so there is nothing to reference.`;
  }
  return undefined;
}

function fieldProblem(schema: Schema, tableName: string, fieldName: string, definition: unknown): string | undefined {
  const where = `"${tableName}.${fieldName}"`;
  const field = parseField(definition);
  if (field.kind === 'invalid') return `Field ${where}: ${field.reason}.`;
  if (field.kind === 'reference') return referenceProblem(schema, tableName, where, field.table);
  return undefined;
}

function optionsProblems(tableName: string, options: unknown): string[] {
  if (options === undefined) return [];
  if (!isPlainObject(options)) return [`Table "${tableName}": "options" must be an object.`];
  const problems = Object.keys(options)
    .filter(key => key !== 'pk' && key !== 'strategy')
    .map(key => `Table "${tableName}": unknown option "${key}" (supported: pk, strategy).`);
  if (options.pk !== undefined && (typeof options.pk !== 'string' || options.pk === '')) {
    problems.push(`Table "${tableName}": "options.pk" must be a column name.`);
  }
  if (options.strategy !== undefined && !STRATEGIES.includes(String(options.strategy))) {
    problems.push(`Table "${tableName}": "options.strategy" must be "sequential" or "lookup" (got ${JSON.stringify(options.strategy)}).`);
  }
  return problems;
}

function tableProblems(schema: Schema, tableName: string, table: unknown): string[] {
  if (!isPlainObject(table)) {
    return [`Table "${tableName}" must be an object with "count" and "fields".`];
  }
  const problems = optionsProblems(tableName, table.options);
  if (!Number.isInteger(table.count) || Number(table.count) < 0) {
    problems.push(`Table "${tableName}" has an invalid "count" (${JSON.stringify(table.count)}); use a non-negative integer.`);
  }
  if (!isPlainObject(table.fields)) {
    return [...problems, `Table "${tableName}" must have a "fields" object.`];
  }
  const fieldProblems = Object.entries(table.fields).map(([fieldName, definition]) => fieldProblem(schema, tableName, fieldName, definition));
  return [...problems, ...fieldProblems.filter((problem): problem is string => problem !== undefined)];
}

/**
 * Checks a schema before anything touches the database, so a typo fails fast
 * instead of after earlier tables were already inserted.
 * @throws An error listing every problem found.
 */
export function validateSchema(schema: Schema): void {
  if (!isPlainObject(schema)) {
    throw new Error('Schema must be an object mapping table names to { count, fields }.');
  }
  const problems = Object.entries(schema).flatMap(([tableName, table]) => tableProblems(schema, tableName, table));
  if (problems.length > 0) {
    throw new Error(`Invalid schema:\n  - ${problems.join('\n  - ')}`);
  }
}

/**
 * Validates a schema and returns the order to seed its tables in.
 * Run it before opening any connection.
 * @throws On any schema problem or a circular dependency.
 */
export function prepareSchema(schema: Schema): string[] {
  validateSchema(schema);
  return getExecutionOrder(schema);
}
