// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const SRC = resolve(__dirname, '..');

const OWN_COLORS: Record<string, string> = {
  'ui/tokens.css': 'единственное место значений облика',
  'screens/workshop/templates.ts': 'картинки заготовок модуля — данные, которые уходят в модуль',
  'screens/workshop/point-forms.tsx': 'подсказка в поле цвета — пример того, что вписать',
  'screens/play/map/brush.ts': 'цвет кисти по умолчанию — данные рисунка на карте',
  'screens/play/map/paint.ts': 'краски холста карты: холст рисуется движком картинок и переменных облика не читает',
};

const LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/g;

function filesOf(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesOf(path));
    else if (/\.(css|tsx?)$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

describe('облик: цвета только из переменных', () => {
  it('вне tokens.css в стилях и компонентах нет hex, rgb() и hsl()', () => {
    const found: string[] = [];
    for (const path of filesOf(SRC)) {
      const where = relative(SRC, path);
      if (where in OWN_COLORS) continue;
      readFileSync(path, 'utf8').split('\n').forEach((line, at) => {
        if (line.match(LITERAL)) found.push(`${where}:${at + 1}: ${line.trim().slice(0, 100)}`);
      });
    }
    expect(found).toEqual([]);
  });

  it('у переменных нет запасных цветов вида var(--x, #…)', () => {
    const found: string[] = [];
    for (const path of filesOf(SRC)) {
      readFileSync(path, 'utf8').split('\n').forEach((line, at) => {
        if (/var\(--[a-z0-9-]+,\s*(#|rgb|hsl)/.test(line)) found.push(`${relative(SRC, path)}:${at + 1}`);
      });
    }
    expect(found).toEqual([]);
  });
});
