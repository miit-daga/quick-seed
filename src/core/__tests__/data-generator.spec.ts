import { generateDataForTable } from '../data-generator';
import { RelationshipResolver } from '../relationship-resolver';
import { validateSchema } from '../schema-validator';

/** The validator's error message, or '' when the schema is valid. */
const problemsOf = (schema: object) => {
  try { validateSchema(schema as never); return ''; } catch (e) { return (e as Error).message; }
};

describe('generateDataForTable', () => {
  it('inserts number, boolean and null literals as-is', () => {
    const [row] = generateDataForTable('posts', { count: 1, fields: { published: true, views: 0, deleted_at: null } }, new RelationshipResolver());
    expect(row).toEqual({ published: true, views: 0, deleted_at: null });
  });

  it('inserts { value } literals, including strings and objects', () => {
    const [row] = generateDataForTable('posts', { count: 1, fields: { status: { value: 'active' }, meta: { value: { a: 1 } } } }, new RelationshipResolver());
    expect(row).toEqual({ status: 'active', meta: { a: 1 } });
  });

  it('calls faker methods that rely on `this`', () => {
    const [row] = generateDataForTable('users', { count: 1, fields: { email: 'internet.email', name: 'person.fullName' } }, new RelationshipResolver());
    expect(row.email).toMatch(/@/);
    expect(typeof row.name).toBe('string');
  });

  it('gives a readable error for a typo in a faker path', () => {
    expect(() => generateDataForTable('users', { count: 1, fields: { name: 'persn.firstName' } }, new RelationshipResolver()))
      .toThrow('Field "users.name": "persn.firstName" is not a Faker.js method');
    expect(() => generateDataForTable('users', { count: 1, fields: { name: 'person' } }, new RelationshipResolver()))
      .toThrow('"person" is not a Faker.js method');
  });

  it('throws when a reference names a column the parent records do not have', () => {
    const resolver = new RelationshipResolver();
    resolver.addRecords('users', [{ id: 1, name: 'a' }]);
    expect(() => generateDataForTable('posts', { count: 1, fields: { uid: { references: 'users.idd' } } }, resolver))
      .toThrow('no "idd" column. Available columns: id, name');
  });

  it('resolves a valid reference', () => {
    const resolver = new RelationshipResolver();
    resolver.addRecords('users', [{ id: 7 }]);
    const [row] = generateDataForTable('posts', { count: 1, fields: { uid: { references: 'users.id' } } }, resolver);
    expect(row.uid).toBe(7);
  });

  it('names the field when a faker method needs arguments', () => {
    expect(() => generateDataForTable('posts', { count: 1, fields: { tag: 'helpers.arrayElement' } }, new RelationshipResolver()))
      .toThrow(/^Field "posts.tag": generating a value failed: /);
  });

  it('names the field when a custom generator throws, keeping the original error as cause', () => {
    const original = new Error('boom');
    let thrown: Error | undefined;
    try {
      generateDataForTable('posts', { count: 1, fields: { x: () => { throw original; } } }, new RelationshipResolver());
    } catch (e) { thrown = e as Error; }
    expect(thrown?.message).toBe('Field "posts.x": generating a value failed: boom');
    expect(thrown?.cause).toBe(original);
  });

  it('rejects unknown object definitions instead of inserting undefined', () => {
    expect(() => generateDataForTable('posts', { count: 1, fields: { x: { reference: 'users.id' } as any } }, new RelationshipResolver()))
      .toThrow('Field "posts.x": unsupported definition');
  });
});

describe('validateSchema', () => {
  it('accepts a valid schema', () => {
    expect(() => validateSchema({
      users: { count: 2, fields: { name: 'person.fullName', active: true } },
      posts: { count: 3, fields: { uid: { references: 'users.id' } } },
    })).not.toThrow();
  });

  it('lists every problem at once', () => {
    let message = '';
    try {
      validateSchema({
        users: { count: -1, fields: { name: 'persn.firstName' } },
        posts: { count: 1, fields: { a: { references: 'nope.id' }, b: { references: 'users' }, c: { references: 'posts.id' } } },
      });
    } catch (e) { message = (e as Error).message; }
    expect(message).toContain('"users" has an invalid "count"');
    expect(message).toContain('"persn.firstName" is not a Faker.js method');
    expect(message).toContain('references table "nope", which is not in the schema');
    expect(message).toContain('must look like "table.column"');
    expect(message).toContain('references its own table "posts"');
  });
});

describe('validateSchema: fails fast on everything the generator would reject', () => {
  it.each(['toString', 'constructor', 'person.constructor', 'person.toString', 'helpers.call', 'person.'])('rejects "%s" as a faker path', path => {
    expect(problemsOf({ t: { count: 1, fields: { a: path } } })).toContain('is not a Faker.js method');
  });

  it.each(['company.name', 'person.fullName', 'internet.email', 'string.uuid', 'date.past'])('accepts the faker method "%s"', path => {
    expect(problemsOf({ t: { count: 1, fields: { a: path } } })).toBe('');
  });

  it('rejects an unsupported object definition', () => {
    expect(problemsOf({ t: { count: 1, fields: { a: { fakr: 'person.firstName' } } } })).toContain('unsupported definition');
  });

  it('rejects a reference to a table with count 0', () => {
    expect(problemsOf({ users: { count: 0, fields: {} }, posts: { count: 2, fields: { u: { references: 'users.id' } } } }))
      .toContain('"count": 0, so there is nothing to reference');
  });

  it('validates options', () => {
    const message = problemsOf({ t: { count: 1, fields: {}, options: { strategy: 'lookups', pkey: 'id', pk: '' } } });
    expect(message).toContain('"options.strategy" must be "sequential" or "lookup"');
    expect(message).toContain('unknown option "pkey"');
    expect(message).toContain('"options.pk" must be a column name');
  });

  it('accepts references to schema-qualified tables', () => {
    expect(problemsOf({ 'app.users': { count: 1, fields: {} }, 'app.posts': { count: 1, fields: { u: { references: 'app.users.id' } } } })).toBe('');
  });
});

describe('review nits', () => {
  it.each(['person.faker.seed', 'definitions.person', 'person.firstName.call', 'faker.person'])('rejects the non-generator path "%s"', path => {
    expect(problemsOf({ t: { count: 1, fields: { a: path } } })).toContain('is not a Faker.js method');
  });

  it('accepts a BigInt as a fixed value', () => {
    expect(problemsOf({ t: { count: 1, fields: { a: 10n } } })).toBe('');
    const [row] = generateDataForTable('t', { count: 1, fields: { a: 10n } }, new RelationshipResolver());
    expect(row.a).toBe(10n);
  });

  it('describes an invalid definition containing a BigInt without crashing', () => {
    expect(problemsOf({ t: { count: 1, fields: { a: { valu: 10n } } } })).toContain('{"valu":"10n"}');
  });

  it('reports a null table instead of crashing', () => {
    expect(problemsOf({ users: null, posts: { count: 1, fields: { u: { references: 'users.id' } } } })).toContain('Table "users" must be an object');
  });

  it.each(['toString.id', 'constructor.id', '__proto__.id'])('treats an inherited name like "%s" as a missing table', reference => {
    expect(problemsOf({ posts: { count: 1, fields: { u: { references: reference } } } })).toContain('which is not in the schema');
  });
});
