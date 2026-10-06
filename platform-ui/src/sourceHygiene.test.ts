import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A "\b" typed through a scripting language once became a backspace character inside a regular expression,
// which silently matched nothing. Source files must not contain control characters.
const SKIP = new Set(['node_modules', 'dist', '.vite']);
const walk = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir).filter((f) => !SKIP.has(f)).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)])) : [];

describe('source hygiene', () => {
  it('no control characters in source files', () => {
    const repo = join(__dirname, '..', '..');
    const offenders = [...walk(join(__dirname)), ...walk(join(__dirname, '..', 'scripts')), ...walk(join(repo, 'packages')), ...walk(join(repo, 'apps'))]
      .filter((f) => /\.(ts|tsx|mjs|css|json)$/.test(f))
      .filter((f) => /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
