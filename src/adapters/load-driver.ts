import { createRequire } from 'module';
import path from 'path';

function isMissing(error: unknown, moduleName: string): boolean {
  return (error as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND' && String((error as Error).message).includes(`'${moduleName}'`);
}

function requireFrom(resolve: NodeJS.Require, moduleName: string): { found: true; value: unknown } | { found: false } {
  try {
    return { found: true, value: resolve(moduleName) };
  } catch (error) {
    if (isMissing(error, moduleName)) return { found: false };
    throw error;
  }
}

/**
 * Loads a database driver on first use. Drivers are optional peer dependencies,
 * so a project only installs the ones it uses. Looks next to quick-seed first,
 * then in the current project, so a global install uses the project's drivers.
 * @throws A message naming the package to install when it is missing.
 */
export function loadDriver<T>(moduleName: string, adapterName: string): T {
  const fromProject = createRequire(path.join(process.cwd(), 'package.json'));
  for (const resolve of [require, fromProject]) {
    const result = requireFrom(resolve, moduleName);
    if (result.found) return result.value as T;
  }
  const packageName = moduleName.startsWith('@') ? moduleName.split('/').slice(0, 2).join('/') : moduleName.split('/')[0];
  throw new Error(`${adapterName} needs the "${packageName}" package. Install it with: npm install ${packageName}`);
}
