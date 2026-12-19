export type AdapterChoice = 'prisma' | 'drizzle' | 'postgres' | 'mysql' | 'sqlite';

const DRIVER_PACKAGE: Partial<Record<AdapterChoice, string>> = { postgres: 'pg', mysql: 'mysql2', sqlite: 'better-sqlite3' };

/** The driver package a built-in adapter needs, if any (ORM adapters use the ORM's own client). */
export function driverPackage(adapter: AdapterChoice): string | undefined {
  return DRIVER_PACKAGE[adapter];
}

const urlConfig = (adapter: string) => `// quick-seed configuration
// The connection string is read from DATABASE_URL (quick-seed loads ./.env), so no password lives in this file.
module.exports = {
  adapter: '${adapter}',
  connection: process.env.DATABASE_URL,
};
`;

const TEMPLATES: Record<AdapterChoice, (sqlitePath: string) => string> = {
  postgres: () => urlConfig('postgres'),
  mysql: () => urlConfig('mysql'),
  sqlite: sqlitePath => `// quick-seed configuration
module.exports = {
  adapter: 'sqlite',
  connection: ${JSON.stringify(sqlitePath)},
};
`,
  prisma: () => `// quick-seed configuration for Prisma
// If your generator sets a custom "output", require the client from that path instead.
const { PrismaClient } = require('@prisma/client');
const { PrismaAdapter } = require('@miit-daga/quick-seed/adapters');

module.exports = {
  adapter: new PrismaAdapter(),
  connection: new PrismaClient(),
};
`,
  drizzle: () => `// quick-seed configuration for Drizzle
// Fill in the two lines marked EDIT. Table keys in your seed schema are the export names in your Drizzle schema.
// This file is plain JavaScript: if your db and schema are TypeScript, point these at their compiled output,
// or run quick-seed through a TypeScript loader (for example: npx tsx node_modules/.bin/quick-seed seed ...).
const { DrizzleAdapter } = require('@miit-daga/quick-seed/adapters');

module.exports = {
  adapter: new DrizzleAdapter(),
  connection: async () => {
    const { db } = require('./src/db'); // EDIT: the module that exports your Drizzle db instance
    const schema = require('./src/db/schema'); // EDIT: your Drizzle schema module
    return { db, schema };
  },
};
`,
};

export function configTemplate(adapter: AdapterChoice, sqlitePath = './database.db'): string {
  return TEMPLATES[adapter](sqlitePath);
}
