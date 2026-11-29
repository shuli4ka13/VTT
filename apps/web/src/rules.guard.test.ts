// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = __dirname;

const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});

const RAW = [
  /\broom\s*[?!]?\.\s*rules\b/,
  /\.rules\?\./,
  /\{[^}]*\brules\b[^}]*\}\s*=\s*[\w.?!]*room\b/,
  /\bHEALTH_DEFAULT\b/,
];

describe('правила стола читает одна точка', () => {
  it('сырых правил комнаты и умолчания видимости здоровья нет вне engine/rules.ts', () => {
    const found = files(SRC)
      .filter(path => relative(SRC, path) !== join('engine', 'rules.ts'))
      .filter(path => RAW.some(pattern => pattern.test(readFileSync(path, 'utf8'))))
      .map(path => relative(SRC, path));
    expect(found).toEqual([]);
  });

  it('шаблоны сторожа срабатывают на образцах сырого чтения', () => {
    const samples = [
      'room.rules',
      'useRoom(s => s.room?.rules)',
      'const x = state.room!.rules',
      'const { rules, system } = room',
      'const { rules } = props.room',
      'const { rules } = room',
      'x.rules?.payment',
      'HEALTH_DEFAULT[side]',
    ];
    for (const line of samples) expect(RAW.some(pattern => pattern.test(line)), line).toBe(true);
    for (const line of ['ownRules(room)', 'actingRules(room).secret', 'const { sheets } = room']) expect(RAW.some(pattern => pattern.test(line)), line).toBe(false);
  });
});
