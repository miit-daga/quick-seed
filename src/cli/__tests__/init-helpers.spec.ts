import fs from 'fs';
import os from 'os';
import path from 'path';
import vm from 'vm';
import { AdapterChoice, configTemplate } from '../config-templates';
import { detectORM } from '../utils/orm-detection';

function project(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-detect-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), content);
  }
  return root;
}

describe('detectORM', () => {
  it.each([
    ['prisma client and schema', { 'package.json': '{"dependencies":{"@prisma/client":"6"}}', 'prisma/schema.prisma': '' }, 'prisma'],
    ['prisma multi-file schema in a subfolder', { 'package.json': '{"dependencies":{"@prisma/client":"6"}}', 'prisma/models/user.prisma': '' }, 'prisma'],
    ['prisma client without a schema', { 'package.json': '{"dependencies":{"@prisma/client":"6"}}' }, null],
    ['drizzle dependency', { 'package.json': '{"devDependencies":{"drizzle-orm":"0.45"}}' }, 'drizzle'],
    ['no package.json', {}, null],
    ['broken package.json', { 'package.json': '{not json' }, null],
  ])('%s', (_name, files, expected) => {
    expect(detectORM(project(files))).toBe(expected);
  });
});

describe('configTemplate', () => {
  const evaluate = (source: string, env: Record<string, string> = {}) => {
    const module = { exports: {} as Record<string, unknown> };
    const fakeRequire = () => ({ PrismaClient: class {}, PrismaAdapter: class {}, DrizzleAdapter: class {} });
    vm.runInNewContext(source, { module, require: fakeRequire, process: { env } });
    return module.exports;
  };

  it.each(['postgres', 'mysql'] as AdapterChoice[])('%s reads DATABASE_URL instead of storing a password', adapter => {
    const config = evaluate(configTemplate(adapter), { DATABASE_URL: 'postgresql://u:secret@h/db' });
    expect(config).toEqual({ adapter, connection: 'postgresql://u:secret@h/db' });
    expect(configTemplate(adapter)).not.toContain('://');
  });

  it('escapes a SQLite path with quotes', () => {
    expect(evaluate(configTemplate('sqlite', "./it's \"here\".db"))).toEqual({ adapter: 'sqlite', connection: "./it's \"here\".db" });
  });

  it.each(['prisma', 'drizzle'] as AdapterChoice[])('%s template is valid JavaScript', adapter => {
    expect(Object.keys(evaluate(configTemplate(adapter)))).toEqual(['adapter', 'connection']);
  });
});
