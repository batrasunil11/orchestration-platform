import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A "\b" typed through a scripting language once became a backspace character inside a regular expression,
// which silently matched nothing. Source files must not contain control characters.
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

describe('source hygiene', () => {
  it('no control characters in source files', () => {
    const packages = join(__dirname, '..', '..', 'packages');
    const offenders = [...walk(join(__dirname)), ...walk(join(__dirname, '..', 'scripts')), ...readdirSync(packages).flatMap((p) => walk(join(packages, p, 'src')))]
      .filter((f) => /\.(ts|tsx|mjs|css|json)$/.test(f))
      .filter((f) => /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
