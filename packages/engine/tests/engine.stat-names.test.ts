import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { group, test, deepEq, ok } from './harness.ts';
import { SAMPLE_WORLDS } from '../src/samples.ts';
import { NAMES } from '../src/words/names.ts';

const root = fileURLToPath(new URL('../src/', import.meta.url));

const NAMED_BY_PROJECT_RULE = ['str', 'dex', 'con', 'wis', 'cha', 'hp', 'ac'];

const ORDINARY_WORDS_OF_CODE = [
  'body', 'class', 'control', 'difficulty', 'down', 'edge', 'initiative', 'level', 'logic',
  'major', 'physical', 'ref', 'resolve', 'role', 'wanted', 'up',
];

const KNOWN_VIOLATIONS: string[] = [];

const STAT_TABLES = /^(abilities|attributes)$/;

const files = (dir: string): string[] => readdirSync(dir).flatMap(name => {
  const path = `${dir}${name}`;
  return statSync(path).isDirectory() ? files(`${path}/`) : path.endsWith('.ts') ? [path] : [];
});

const statWords = (): string[] => {
  const found = new Set<string>(NAMED_BY_PROJECT_RULE);
  for (const world of SAMPLE_WORLDS as unknown as Array<{ system: { tables: Record<string, any> } }>) {
    for (const [key, table] of Object.entries(world.system.tables)) {
      if (table.shape === 'single') for (const column of table.columns ?? []) found.add(String(column.key));
      if (STAT_TABLES.test(key)) for (const row of table.rows ?? []) found.add(String(row.value));
    }
  }
  const service = new Set<string>(Object.values(NAMES));
  const ordinary = new Set<string>(ORDINARY_WORDS_OF_CODE);
  return [...found].filter(word => word.length >= 2 && !service.has(word) && !ordinary.has(word)).sort();
};

const mentions = (word: string, text: string): boolean =>
  new RegExp(`(?<![A-Za-z0-9_$.])${word}(?![A-Za-z0-9_])`).test(text);

const sources = (): Array<[string, string]> => files(root)
  .filter(path => !path.startsWith(`${root}words/`) && path !== `${root}samples.ts`)
  .map(path => [path.slice(root.length), readFileSync(path, 'utf8')]);

group('движок не знает имён статов: они приходят данными', () => {
  test('слова-имена статов берутся из образцов и их достаточно много', () => {
    const words = statWords();
    ok(words.length > 50, `слов-имён: ${words.length}`);
    ok(words.includes('hp') && words.includes('agility'));
  });

  test('сторож видит слово как идентификатор и как строку, но не как свойство чужого объекта', () => {
    ok(mentions('agility', 'const agility = 1'));
    ok(mentions('agility', "tag: 'agility'"));
    ok(!mentions('agility', 'sheet.agility'));
    ok(!mentions('agility', 'agility_mod'));
  });

  test('в исходниках движка нет слов-имён статов, кроме записанных замечаний', () => {
    const words = statWords();
    const found = sources().flatMap(([path, text]) => words.filter(word => mentions(word, text)).map(word => `${word} ${path}`));
    deepEq(found.sort(), [...KNOWN_VIOLATIONS].sort());
  });
});
