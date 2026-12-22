# Quick Seed

**Tired of manually creating test data or writing complex seed scripts?** Quick Seed is a database-agnostic seeding tool that generates realistic development data with proper relationships.

**[Try it in your browser](https://miitdaga.in/quick-seed)**: the published package filling a real SQLite database, with nothing to install.

> Upgrading from 1.x? See the [migration guide](CHANGELOG.md#migrating-from-1x).

## The Problem

Database seeding is **painfully manual** and **error-prone**:
- Writing custom seed scripts for every table
- Maintaining referential integrity by hand
- Creating realistic fake data that looks natural
- Dealing with different database syntax and ORMs
- Managing complex relationships and foreign keys

**Quick Seed solves this** by providing a simple schema-based approach that works across PostgreSQL, MySQL, SQLite, Prisma, and Drizzle.

## Features

- **Database Agnostic**: Works with PostgreSQL, MySQL/MariaDB, SQLite, Prisma, and Drizzle
- **ORM Detection**: `quick-seed init` detects Prisma and Drizzle projects and writes a matching config
- **Relationships**: Seeds tables in dependency order and fills foreign keys from rows that were actually inserted
- **Fails Fast**: The whole schema is checked before the database is touched, with every problem listed at once
- **Large Tables**: Inserts are batched to stay under each database's parameter limits
- **Progress Tracking**: Progress bars for tables and records
- **Realistic Data**: Uses Faker.js for fake data, plus fixed values and custom generator functions
- **JavaScript Schemas**: `.js`, `.cjs`, `.mjs` or `.json` schema files, in CommonJS and ESM projects
- **Small Install**: Only the driver for your database is installed

## Installation

Requires Node.js 20.19+, 22.13+ or 24+.

For most projects, we recommend installing Quick Seed as a local development dependency, together with the driver for your database:

```bash
npm install @miit-daga/quick-seed --save-dev

# plus ONE of these, unless you use Prisma (which brings its own client)
npm install pg              # PostgreSQL
npm install mysql2          # MySQL / MariaDB
npm install better-sqlite3  # SQLite
npm install drizzle-orm     # Drizzle (with the driver your Drizzle setup uses)
```

Drivers are optional peer dependencies, so a PostgreSQL project never installs SQLite's native build. If a driver is missing, Quick Seed tells you which package to install.

This allows you to run it via `npx quick-seed` and ensures version consistency across your team.

If you prefer to have the `quick-seed` command available globally across all your projects (it uses the drivers installed in the project you run it in; Prisma and Drizzle configs load Quick Seed's adapters from the project, so they need the local install):

```bash
npm install -g @miit-daga/quick-seed
```

## Quick Start

### 1. Initialize Configuration

```bash
# If installed globally
quick-seed init

# If installed locally
npx quick-seed init
```

This will:
- Detect Prisma/Drizzle setups
- Guide you through database selection
- Generate a `quick-seed.config.js` file (`quick-seed.config.cjs` in a `"type": "module"` project)

For PostgreSQL and MySQL the generated config reads the connection string from the `DATABASE_URL` environment variable, so no password is stored in the file. Quick Seed loads a `.env` file from the current directory automatically:

```bash
# .env (keep it out of git)
DATABASE_URL=postgresql://user:password@localhost:5432/mydb
```

### 2. Create a Schema File

Create a `schema.js` file. Using a `.js` file allows for comments and advanced features like custom functions:

```javascript
// schema.js
module.exports = {
  "users": {
    "count": 10,
    "fields": {
      "name": "person.fullName",
      "email": "internet.email",
      "created_at": "date.recent"
    }
  },
  "posts": {
    "count": 50,
    "fields": {
      "title": "lorem.sentence",
      "content": "lorem.paragraphs",
      "user_id": { "references": "users.id" },
      "published": true,
      "status": { "value": "draft" }
    }
  }
};
```

Each field is one of:

| Definition | Example | Inserts |
|------------|---------|---------|
| Faker.js method path | `"person.fullName"` | A new fake value per row |
| Reference | `{ "references": "users.id" }` | A value from a random row already inserted into that table |
| Fixed number, bigint, boolean or null | `true`, `0`, `10n`, `null` | That value in every row |
| Fixed value of any type | `{ "value": "draft" }`, `{ "value": { "theme": "dark" } }` | That value in every row (objects and arrays are stored as JSON) |
| Function (in `.js` schemas) | `(faker, db) => ...` | Whatever the function returns, see [Custom Field Generators](#custom-field-generators) |

A plain string is always read as a Faker.js method, so use `{ "value": "..." }` for a fixed string.

With the PostgreSQL adapter, a JavaScript array is sent as a PostgreSQL array, which suits array columns (`TEXT[]`). For a `json`/`jsonb` column, use an object, or pass the array as JSON text: `(faker) => JSON.stringify(["a", "b"])`.

### 3. Seed Your Database

```bash
# If installed globally
quick-seed seed --schema schema.js

# If installed locally
npx quick-seed seed --schema schema.js
```

## CLI Commands

### Initialize Configuration
```bash
# Global
quick-seed init

# Local
npx quick-seed init
```

### Seed Database
```bash
# Global
quick-seed seed --schema path/to/schema.js
quick-seed seed --schema schema.js --config path/to/config.js

# Local
npx quick-seed seed --schema path/to/schema.js
npx quick-seed seed --schema schema.js --config path/to/config.js
```

In a terminal, `seed` shows progress bars. In CI or when its output is piped, it prints one line per table instead.

Once a day, the CLI checks the npm registry for a newer version and, if there is one, prints a short notice after the command. The check is skipped in CI and when output is not a terminal, never fails a command when offline, and can be turned off with `NO_UPDATE_NOTIFIER=1`.

### Options
- `--schema, -s`: Path(s) to schema files (`.json`, `.js`, `.cjs` or `.mjs`). Several files are merged; defining the same table in two files is an error.
- `--config, -c`: Path to the config file (default: the first of `quick-seed.config.js`, `.cjs`, `.mjs` found in the current directory)

## Configuration Examples

### PostgreSQL
```javascript
module.exports = {
  adapter: 'postgres',
  connection: process.env.DATABASE_URL // e.g. postgresql://user:pass@localhost:5432/dbname
};
```

### MySQL
```javascript
module.exports = {
  adapter: 'mysql',
  connection: process.env.DATABASE_URL // e.g. mysql://user:pass@localhost:3306/dbname
};
```

### SQLite
```javascript
module.exports = {
  adapter: 'sqlite',
  connection: './database.db' // must be an existing database file with your tables
};
```

### Prisma ORM
```javascript
const { PrismaClient } = require('@prisma/client');
const { PrismaAdapter } = require('@miit-daga/quick-seed/adapters');

module.exports = {
  // transactionTimeout (ms, default 120000) bounds each table's insert transaction
  adapter: new PrismaAdapter({ transactionTimeout: 120000 }),
  connection: new PrismaClient()
};
```

With Prisma, the table keys in your schema are the Prisma Client model names (`user` for `model User`).

### Drizzle ORM
```javascript
const { DrizzleAdapter } = require('@miit-daga/quick-seed/adapters');

module.exports = {
  adapter: new DrizzleAdapter(),
  connection: async () => {
    const { db } = require('./src/db');        // your Drizzle db instance
    const schema = require('./src/db/schema'); // your Drizzle schema module
    return { db, schema };
  }
};
```

With Drizzle, the table keys in your schema are the export names in your Drizzle schema module, and field names are the table's property names (`fullName` for `fullName: text('full_name')`). A field that is not a property is reported as an error. Each table is inserted in a transaction, so the Drizzle driver must support transactions: node-postgres, mysql2 and better-sqlite3 are tested; HTTP drivers without transactions (such as neon-http or Cloudflare D1) are not supported. The config file is plain JavaScript: if your db and schema are TypeScript, point it at their compiled output, or run Quick Seed through a TypeScript loader such as `npx tsx node_modules/.bin/quick-seed seed --schema schema.js`.

### Table Options

Databases without `RETURNING` (MySQL, and Prisma's `createMany`) read inserted rows back by primary key, so other tables can reference them. By default the key column is `id` and keys are assumed to grow (auto-increment). Set `options` on a table when that is not the case:

```javascript
{
  "authors": {
    "count": 10,
    "fields": { "name": "person.fullName" },
    "options": { "pk": "author_id" }            // primary key is not called "id"
  },
  "tags": {
    "count": 10,
    "fields": { "name": "lorem.word" },
    "options": { "strategy": "lookup" }         // keys generated by the database, e.g. UUID()
  }
}
```

`pk` is the column name for the MySQL adapter, the Prisma field name for Prisma (for example `userId`), and the table's property name for Drizzle.

If your schema generates the primary key itself (for example `"id": (faker) => faker.string.uuid()`), no options are needed. PostgreSQL and SQLite return inserted rows directly and ignore these options.

A table with empty `"fields": {}` inserts rows made only of column defaults, which other tables can reference.

If the rows read back do not match the rows inserted (for example database-generated UUIDs without `"strategy": "lookup"`), seeding stops with a message that says which option to set, and that table's insert is rolled back.

## Faker.js Integration

Quick Seed uses [Faker.js](https://fakerjs.dev/) v10 for data generation. It is included, so there is nothing extra to install. Method paths with a typo are reported before anything is inserted.

### Common Faker Methods

Here's a quick reference for the most commonly used Faker methods:

| Field Type | Faker Method | Example Output |
|------------|--------------|----------------|
| **Person** |
| Full name | `person.fullName` | "John Doe" |
| First name | `person.firstName` | "John" |
| Last name | `person.lastName` | "Doe" |
| Job title | `person.jobTitle` | "Software Engineer" |
| **Internet** |
| Email | `internet.email` | "john.doe@example.com" |
| Username | `internet.username` | "john_doe" |
| URL | `internet.url` | "https://example.com" |
| Password | `internet.password` | "aB3$dEf7" |
| **Text** |
| Sentence | `lorem.sentence` | "Lorem ipsum dolor sit amet." |
| Paragraph | `lorem.paragraph` | "Lorem ipsum dolor..." |
| Words | `lorem.words` | "lorem ipsum dolor" |
| **Numbers & Booleans** |
| Integer | `number.int` | 4207134993852416 (use a generator for a range, see below) |
| Float | `number.float` | 3.14 |
| Boolean | `datatype.boolean` | true |
| **Dates** |
| Recent | `date.recent` | 2025-10-15 |
| Past | `date.past` | 2024-05-20 |
| Future | `date.future` | 2026-03-12 |
| **Commerce** |
| Product | `commerce.productName` | "Ergonomic Keyboard" |
| Price | `commerce.price` | "299.99" |
| Department | `commerce.department` | "Electronics" |

### Usage Example

```javascript
{
  "users": {
    "count": 10,
    "fields": {
      "firstName": "person.firstName",
      "lastName": "person.lastName",
      "email": "internet.email",
      "bio": "lorem.paragraph",
      "isActive": "datatype.boolean",
      "createdAt": "date.recent"
    }
  }
}
```

Methods that take options are called without them from a string path. `number.int` then returns numbers up to 2^53, too large for an `INTEGER` column, and methods such as `helpers.arrayElement` need their arguments. Use a [custom generator](#custom-field-generators) for those: `"age": (faker) => faker.number.int({ min: 18, max: 90 })`.

**Need more methods?** Check the complete [Faker.js documentation](https://fakerjs.dev/api/) for hundreds of available methods across different categories!

## Advanced Usage

### Custom Field Generators

```javascript
{
  "users": {
    "count": 10,
    "fields": {
      "role": (faker, db) => {
        return faker.helpers.arrayElement(['admin', 'user', 'moderator']);
      },
      "username": (faker, db) => {
        // Generate unique username from name
        const firstName = faker.person.firstName().toLowerCase();
        const lastName = faker.person.lastName().toLowerCase();
        return `${firstName}.${lastName}${faker.number.int({ min: 1, max: 999 })}`;
      }
    }
  },
  "posts": {
    "count": 50,
    "fields": {
      "title": "lorem.sentence",
      "content": "lorem.paragraphs",
      "user_id": { "references": "users.id" },
      "author_email": (faker, db) => {
        // Access data from previously seeded tables
        const userRecord = faker.helpers.arrayElement(db.users);
        return userRecord.email;
      }
    }
  }
}
```

Custom generators receive the Faker.js v10 instance, so use its object-style arguments (for example `faker.number.int({ min: 1, max: 10 })`).

`db` holds the rows of tables seeded earlier in the run. Reading `db.users` does not make `users` seed first; only `references` decides the order, so give the table a `references` field (or list it so that it is seeded earlier) when a generator depends on it.

### Self-Referencing Relationships

Quick Seed cannot fill a column that references its own table (such as `categories.parent_id`). While a table is generated none of its rows exist yet, and `db.<table>` in a custom generator only holds rows from tables seeded earlier. A `references` entry pointing at its own table is rejected when the schema is checked.

Leave the column out (or `null`) when seeding, then set it afterwards with SQL. For example, on PostgreSQL, to give every category except the first a random earlier category as its parent:

```javascript
{
  "categories": {
    "count": 5,
    "fields": {
      "name": "commerce.department"
      // parent_id is left out, so it is NULL
    }
  }
}
```

```sql
UPDATE categories c
SET parent_id = (SELECT p.id FROM categories p WHERE p.id < c.id ORDER BY random() LIMIT 1)
WHERE c.id > (SELECT min(id) FROM categories);
```

## Using Quick Seed from Code

The CLI is a thin wrapper around the `Seeder` class, which you can use directly:

```javascript
const { Seeder, PostgresAdapter } = require('@miit-daga/quick-seed');

const seeder = new Seeder({
  adapter: new PostgresAdapter(),
  logger: message => console.log(message),         // optional; this is the default, pass () => {} to silence it
  progressCallback: event => { /* event.phase, event.table, ... */ }, // optional
});

await seeder.seed(schema, process.env.DATABASE_URL);
```

The package works with both `require` and `import`, and ships TypeScript types (`Schema`, `TableSchema`, `FieldDefinition`, `InsertOptions` and more; TypeScript 5.3 or later).

## Current Limitations

- **Self-referencing table relationships**: A column that references its own table cannot be filled while seeding. Leave it NULL and set it afterwards with SQL (see [Self-Referencing Relationships](#self-referencing-relationships)).
- **True circular dependencies**: Dependencies between different tables that create cycles are not supported and are reported as an error.
- **One transaction per table**: Each table is inserted atomically, but a run that fails part-way keeps the tables already seeded.
- **Concurrent writers on MySQL/Prisma**: Inserted rows are read back by primary key. Avoid seeding a table while another process inserts into it.
- **BIGINT keys above 2^53** (9,007,199,254,740,992): the drivers return them as rounded JavaScript numbers by default, so references could point at the wrong rows. On MySQL add `supportBigNumbers=true&bigNumberStrings=true` to the connection string. On SQLite use Drizzle with a better-sqlite3 database that has `db.defaultSafeIntegers(true)`; the built-in SQLite adapter has no such switch. PostgreSQL returns them as strings and is not affected.

## Examples

Check out the `examples/` directory for complete working examples:

- `examples/prisma-stress-test/`: Prisma ORM integration
- `examples/drizzle-stress-test/`: Drizzle ORM integration

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT

## Support

- [Documentation](https://github.com/miit-daga/quick-seed)
- [Issues](https://github.com/miit-daga/quick-seed/issues)
- [Discussions](https://github.com/miit-daga/quick-seed/discussions)

## Author

**Miit Daga**
- [LinkedIn](https://www.linkedin.com/in/miit-daga/)
- [Website](https://miitdaga.in/)
