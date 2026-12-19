import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { DrizzleAdapter } from '../adapters/drizzle-adapter';
import { MysqlAdapter } from '../adapters/mysql-adapter';
import { PostgresAdapter } from '../adapters/postgres-adapter';
import { PrismaAdapter } from '../adapters/prisma-adapter';
import { SqliteAdapter } from '../adapters/sqlite-adapter';
import type { IDatabaseAdapter } from '../adapters/base-adapter';
import type { Schema } from '../types/schema';
import { isPlainObject } from '../core/field-definition';

export const CONFIG_CANDIDATES = ['quick-seed.config.js', 'quick-seed.config.cjs', 'quick-seed.config.mjs'];

const BUILT_IN_ADAPTERS: Record<string, () => IDatabaseAdapter> = {
  sqlite: () => new SqliteAdapter(),
  postgres: () => new PostgresAdapter(),
  mysql: () => new MysqlAdapter(),
  prisma: () => new PrismaAdapter(),
  drizzle: () => new DrizzleAdapter(),
};

export interface LoadedConfig {
  adapter: IDatabaseAdapter;
  /** The connection, or a function (sync or async) that returns it. */
  connection: unknown;
}

// TypeScript compiles `import()` to `require()` under CommonJS; this keeps a real dynamic import.
const dynamicImport = new Function('specifier', 'return import(specifier)') as (specifier: string) => Promise<{ default?: unknown }>;

/**
 * Loads a JS module, CommonJS or ESM. The supported Node versions can require()
 * ESM directly; only ESM with top-level await needs a real dynamic import.
 */
async function loadJsModule(fullPath: string): Promise<{ default?: unknown }> {
  try {
    return require(fullPath) as { default?: unknown };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_REQUIRE_ASYNC_MODULE') throw error;
    return dynamicImport(pathToFileURL(fullPath).href);
  }
}

/** Loads a .json file, or a JS module (CommonJS or ESM) and returns its default export. */
export async function loadModule(filePath: string): Promise<unknown> {
  const fullPath = path.resolve(filePath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${fullPath}`);
  }
  if (fullPath.endsWith('.json')) {
    return JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
  }
  if (!/\.(c|m)?js$/.test(fullPath)) {
    throw new Error(`Unsupported file type: ${fullPath}. Use .json, .js, .cjs or .mjs.`);
  }
  const mod = await loadJsModule(fullPath);
  return mod?.default ?? mod;
}

function findConfigFile(explicitPath: string | undefined): string {
  if (explicitPath) return explicitPath;
  const found = CONFIG_CANDIDATES.find(name => fs.existsSync(path.resolve(name)));
  if (!found) {
    throw new Error(`No config file found (looked for ${CONFIG_CANDIDATES.join(', ')}). Run "quick-seed init" to create one.`);
  }
  return found;
}

function resolveAdapter(adapter: unknown): IDatabaseAdapter {
  if (typeof adapter === 'string') {
    const create = Object.hasOwn(BUILT_IN_ADAPTERS, adapter) ? BUILT_IN_ADAPTERS[adapter] : undefined;
    if (!create) {
      throw new Error(`Unknown adapter "${adapter}". Supported: ${Object.keys(BUILT_IN_ADAPTERS).join(', ')}.`);
    }
    return create();
  }
  const candidate = adapter as Partial<IDatabaseAdapter> | null;
  if (typeof candidate?.connect !== 'function' || typeof candidate.insert !== 'function' || typeof candidate.disconnect !== 'function') {
    throw new Error('Config "adapter" must be an adapter name or an adapter instance (with connect, insert and disconnect).');
  }
  return candidate as IDatabaseAdapter;
}

export async function loadConfig(explicitPath?: string): Promise<LoadedConfig> {
  const configPath = findConfigFile(explicitPath);
  const config = (await loadModule(configPath)) as { adapter?: unknown; connection?: unknown } | null;
  if (!config?.adapter || config.connection === undefined) {
    throw new Error(`Config file ${configPath} must export "adapter" and "connection". If it reads process.env, check the variable is set.`);
  }
  return { adapter: resolveAdapter(config.adapter), connection: config.connection };
}

/**
 * Loads and merges schema files. A table defined in two files is an error, not a silent overwrite.
 * The result is not validated yet; callers run prepareSchema before using it.
 */
export async function loadSchemas(schemaPaths: string[]): Promise<Schema> {
  const merged: Record<string, unknown> = {};
  const origin: Record<string, string> = {};
  for (const schemaPath of schemaPaths) {
    const schema = await loadModule(schemaPath);
    if (!isPlainObject(schema)) {
      throw new Error(`Schema file ${schemaPath} must export an object mapping table names to { count, fields }.`);
    }
    for (const [table, definition] of Object.entries(schema)) {
      if (origin[table]) {
        throw new Error(`Table "${table}" is defined in both ${origin[table]} and ${schemaPath}.`);
      }
      origin[table] = schemaPath;
      merged[table] = definition;
    }
  }
  if (Object.keys(merged).length === 0) {
    throw new Error('No tables found in the schema files.');
  }
  return merged as Schema;
}

/** Calls the config's connection function if it is one (Drizzle setups often build the client lazily). */
export async function resolveConnection(connection: unknown): Promise<unknown> {
  return typeof connection === 'function' ? await connection() : connection;
}

/**
 * Loads ./.env into process.env (variables already set win), so a config can
 * read `process.env.DATABASE_URL` without putting the password in the file.
 */
export function loadDotEnv(file = '.env'): void {
  if (fs.existsSync(path.resolve(file))) {
    process.loadEnvFile(path.resolve(file));
  }
}
