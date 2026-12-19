# Changelog

## 2.1.0

### Added

- The CLI tells you when a newer version is on npm: once a day it checks the registry (with a 1.5-second limit, while the command runs) and prints a one-line notice after the command. It stays silent in CI, when output is not a terminal, when offline, and when `NO_UPDATE_NOTIFIER` is set. The last answer is cached in `~/.config/quick-seed/update-check.json` (or under `$XDG_CONFIG_HOME`).

## 2.0.0

### Migrating from 1.x

1. **Use Node.js 20.19+, 22.13+ or 24+.** Faker.js v10 needs one of these versions.
2. **Install your database driver.** Drivers are no longer bundled:
   - PostgreSQL: `npm install pg`
   - MySQL / MariaDB: `npm install mysql2`
   - SQLite: `npm install better-sqlite3`
   - Drizzle: `npm install drizzle-orm` (plus the driver your Drizzle setup uses)
   - Prisma: nothing extra
3. **Faker.js is now v10.** Custom generators get the v10 `faker` instance, which takes object-style arguments, for example `faker.finance.amount({ min: 1, max: 100, dec: 2 })` instead of `faker.finance.amount(1, 100, 2)`. See the [Faker.js upgrade guide](https://fakerjs.dev/guide/upgrading.html).
4. **Fixed strings need `{ "value": ... }`.** A plain string is always a Faker.js method path. In 1.x, a field such as `"published": true` was silently inserted as NULL; numbers, booleans and `null` are now inserted as given, and `{ "value": "draft" }` inserts a fixed string, object or array.
5. **If you call adapters directly:** `insert(table, rows, options)` now takes an options object `{ pk, strategy }` on every adapter. `PrismaAdapter.insert(model, rows, pk, strategy)` becomes `insert(model, rows, { pk, strategy })`.
6. **Table names containing a dot** are now read as qualified names on every SQL adapter: `"app.items"` is table `items` in schema `app` (PostgreSQL) or database `app` (MySQL, SQLite attached database). 1.x quoted the whole name as one identifier on PostgreSQL and MySQL.
7. **Drizzle:** `DrizzleAdapter.disconnect()` now closes the client behind your Drizzle instance (`end()` / `close()`), so the CLI exits right after seeding. Field names must be the Drizzle table's property names (`fullName`, not the column name `full_name`); other names are reported instead of being inserted as NULL.
8. **Re-seeding tables with database-generated UUID keys** (Prisma `@default(uuid())`, MySQL `DEFAULT (UUID())`) needs `"options": { "strategy": "lookup" }`. In 1.x such a re-seed silently linked child rows to the wrong (or the same) parents; 2.0 stops with a message naming the option.
9. **The schema is checked more strictly before seeding:** unknown `options` keys or `strategy` values, objects other than `{ "references" }` / `{ "value" }`, references to tables with `"count": 0`, and paths that are not Faker.js generators are reported up front.
10. **SQLite:** the database file must already exist (1.x created an empty file when the path had a typo).
11. **`progressCallback`:** on `table_complete`, `tableIndex` is now 0-based like on `table_start`; the number of finished tables is in the new `tablesCompleted`.

### Fixed

- Literal values in a schema (`true`, `0`, `null`) were inserted as NULL.
- A typo in a Faker.js method path crashed with "Cannot read properties of undefined" instead of naming the field. Errors thrown while generating a value (a Faker.js method missing its arguments, a custom generator) now name the table and field too.
- A `references` entry naming a column that does not exist silently inserted NULL.
- SQLite failed on table or column names that are SQL keywords (`order`, `group`, ...). All SQL adapters now quote names safely.
- The Drizzle adapter never closed its connection, so the CLI hung after seeding with MySQL (and waited about 10 seconds with PostgreSQL).
- The Drizzle adapter turned `Date` values into JSON strings and double-encoded values for `json()` columns on MySQL and SQLite.
- Per-table `options` (`pk`, `strategy`) were never passed to the adapter, so UUID keys could not be used with Prisma or Drizzle-on-MySQL, and re-seeding a UUID table linked children to the wrong rows.
- PostgreSQL failed on large tables (one statement for all rows exceeded the 65,535 parameter limit). All adapters now insert in batches.
- The MySQL adapter assumed an auto-increment primary key named `id`, and could return the wrong rows when keys were not consecutive.
- The records progress bar jumped back to zero at every table.
- Prisma inserts failed on large tables after Prisma's 5-second transaction timeout. The default is now 120 seconds, configurable with `new PrismaAdapter({ transactionTimeout })`.
- `import { Seeder } from '@miit-daga/quick-seed'` failed in ESM projects because the package only declared a `require` export.
- Config and schema files did not load in `"type": "module"` projects.
- Errors were printed twice.
- Inserted rows were not checked when read back, so tables with keys that do not grow could silently get references to the wrong rows.
- A dropped PostgreSQL connection during an insert crashed the process with an unhandled `error` event; a failed ROLLBACK no longer hides the original error.
- The README's workaround for self-referencing tables never set a parent; the section now shows what works.
- TypeScript projects using `moduleResolution: "node"` could not resolve `@miit-daga/quick-seed/adapters`. The `Seeder` now throws errors without printing them; the CLI prints each error once.

### Added

- The whole schema is validated before connecting, and every problem is listed at once.
- `{ "value": ... }` field definitions for fixed values of any type, and BigInt fixed values (`10n`).
- Tables with empty `"fields": {}` insert rows made only of column defaults (1.x failed with "no columns").
- Rows whose generated data already contains the primary key are read back by key, so client-generated UUIDs need no options.
- `quick-seed seed` loads `.env` from the current directory.
- In CI or when output is piped, `quick-seed seed` prints one line per table instead of progress bars.
- References to schema-qualified tables (`{ "references": "app.users.id" }`).
- `"strategy": "lookup"` works on large tables (it compares key lists instead of sending every existing key in one query).
- Config files can be `quick-seed.config.js`, `.cjs` or `.mjs`; schema files can be `.json`, `.js`, `.cjs` or `.mjs`.
- `Seeder` option `logger` (defaults to `console.log`; pass `() => {}` to silence it; the CLI uses its progress bars instead), alongside `progressCallback`, and exported types `InsertOptions`, `Row`, `DbState`, `ProgressEvent`.
- Drizzle adapter support for any PostgreSQL, MySQL or SQLite Drizzle instance, detected through Drizzle's own entity checks instead of class names.

### Changed

- `quick-seed init` writes `connection: process.env.DATABASE_URL` for PostgreSQL and MySQL instead of storing the connection string (and password) in the config file, writes `quick-seed.config.cjs` in `"type": "module"` projects, and generates a Drizzle config that works outside the example project.
- Defining the same table in two schema files is now an error instead of a silent overwrite.
- Database drivers are optional peer dependencies, loaded only when their adapter is used.
- Dependencies updated: Faker.js 10, yargs 17, `@inquirer/prompts` replaces `inquirer`. `npm audit` reports no known vulnerabilities in runtime dependencies.
- The published package no longer contains compiled test files.
