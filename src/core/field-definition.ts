import { faker } from '@faker-js/faker';
import type { CustomGenerator } from '../types/schema';

/** A field definition sorted into the one form it takes. */
export type ParsedField =
  | { kind: 'faker'; generate: () => unknown }
  | { kind: 'generator'; generate: CustomGenerator<unknown> }
  | { kind: 'fixed'; value: unknown }
  | { kind: 'reference'; table: string; column: string; text: string }
  | { kind: 'invalid'; reason: string };

/** True for plain objects (not arrays, dates or null). */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

/** Built-ins every object or function inherits (toString, call, ...); never faker generators. */
const INHERITED = new Set<unknown>(
  [Object.prototype, Function.prototype].flatMap(proto => Object.values(Object.getOwnPropertyDescriptors(proto)).map(descriptor => descriptor.value))
);

/** JSON for error messages; BigInts would make JSON.stringify throw. */
function describe(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? `${item}n` : item)) ?? String(value);
}

/**
 * Resolves a Faker.js path such as 'person.firstName' to a callable bound to its
 * module, so methods that use `this` keep working. Only `module.method` on one of
 * faker's own modules counts; anything else returns undefined.
 */
export function getFakerMethod(path: string): (() => unknown) | undefined {
  const [moduleName, methodName, ...rest] = path.split('.');
  if (rest.length > 0 || !moduleName || !methodName || methodName === 'constructor' || methodName.startsWith('_')) {
    return undefined;
  }
  const fakerModule: unknown = Object.hasOwn(faker, moduleName) ? (faker as unknown as Record<string, unknown>)[moduleName] : undefined;
  if (typeof fakerModule !== 'object' || fakerModule === null) return undefined;
  const method = (fakerModule as Record<string, unknown>)[methodName];
  return typeof method === 'function' && !INHERITED.has(method) ? () => method.call(fakerModule) : undefined;
}

/**
 * Splits 'table.column' on the LAST dot, so schema-qualified tables
 * ('app.items.id' -> table 'app.items', column 'id') work.
 */
export function parseReference(reference: unknown): { table: string; column: string } | undefined {
  if (typeof reference !== 'string') return undefined;
  const dot = reference.lastIndexOf('.');
  const table = reference.slice(0, dot);
  const column = reference.slice(dot + 1);
  return dot > 0 && column ? { table, column } : undefined;
}

function parseObject(definition: Record<string, unknown>): ParsedField {
  const keys = Object.keys(definition);
  if (keys.length === 1 && keys[0] === 'value') return { kind: 'fixed', value: definition.value };
  if (keys.length === 1 && keys[0] === 'references') {
    const reference = parseReference(definition.references);
    return reference
      ? { kind: 'reference', ...reference, text: String(definition.references) }
      : { kind: 'invalid', reason: `"references" must look like "table.column" (got ${describe(definition.references)})` };
  }
  return { kind: 'invalid', reason: `unsupported definition ${describe(definition)}; an object must be { "references": "table.column" } or { "value": ... }` };
}

/** Sorts a field definition into one form, or explains why it is not valid. */
export function parseField(definition: unknown): ParsedField {
  if (typeof definition === 'string') {
    const generate = getFakerMethod(definition);
    return generate
      ? { kind: 'faker', generate }
      : { kind: 'invalid', reason: `"${definition}" is not a Faker.js method (see https://fakerjs.dev/api/). To insert a fixed string, use { "value": "${definition}" }` };
  }
  if (typeof definition === 'function') return { kind: 'generator', generate: definition as CustomGenerator<unknown> };
  if (['number', 'bigint', 'boolean'].includes(typeof definition) || definition === null) return { kind: 'fixed', value: definition };
  if (isPlainObject(definition)) return parseObject(definition);
  return { kind: 'invalid', reason: `unsupported definition ${describe(definition)}; use a Faker.js path, a function, a number/boolean/null, { "references": "table.column" } or { "value": ... }` };
}
