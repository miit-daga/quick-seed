import fs from 'fs';
import path from 'path';

export type DetectedOrm = 'prisma' | 'drizzle' | null;

interface PackageJson {
  type?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

/** Reads ./package.json, or returns an empty object when it is missing or unreadable. */
export function readPackageJson(projectRoot: string): PackageJson {
  try {
    return JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf-8')) as PackageJson;
  } catch {
    return {};
  }
}

function hasDependency(pkg: PackageJson, name: string): boolean {
  return Boolean(pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]);
}

function hasPrismaSchema(projectRoot: string): boolean {
  const prismaDir = path.join(projectRoot, 'prisma');
  return fs.existsSync(prismaDir) && fs.readdirSync(prismaDir, { recursive: true }).some(file => String(file).endsWith('.prisma'));
}

/** Detects Prisma (client dependency plus a .prisma schema) or Drizzle (drizzle-orm dependency). */
export function detectORM(projectRoot: string = process.cwd()): DetectedOrm {
  const pkg = readPackageJson(projectRoot);
  if (hasDependency(pkg, '@prisma/client') && hasPrismaSchema(projectRoot)) return 'prisma';
  if (hasDependency(pkg, 'drizzle-orm')) return 'drizzle';
  return null;
}
