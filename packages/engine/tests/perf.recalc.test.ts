import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { withLibrary } from '../src/model/owned.ts';
import { calcAll, newPass } from '../src/engine/calc.ts';
import { fieldsOf } from '../src/model/sheet-columns.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const best = (work: () => void, runs = 20): number => {
  work();
  let fastest = Infinity;
  for (let round = 0; round < 5; round += 1) {
    const started = performance.now();
    for (let at = 0; at < runs; at += 1) work();
    fastest = Math.min(fastest, (performance.now() - started) / runs);
  }
  return fastest;
};

describe('пересчёт листа после правки поля — бюджет', () => {
  const worlds = SAMPLE_WORLDS as { system: System; compendium: Compendium; sheets: Sheet[] }[];
  const heaviest = worlds.reduce((a, b) => (fieldsOf(flattenSystem(a.system)).length >= fieldsOf(flattenSystem(b.system)).length ? a : b));
  const flat = flattenSystem(heaviest.system);
  const book = withLibrary(flat, heaviest.compendium);
  const sheets = heaviest.sheets;

  it('самый тяжёлый образец — с самым большим числом полей; правка поля пересчитывает лист новым проходом', () => {
    expect(fieldsOf(flat).length).toBeGreaterThan(200);
  });

  it('подготовка прохода (сбор правок листа) дешевле самого расчёта полей — словарь мишеней не строится заново на каждую правку', () => {
    for (const sheet of sheets) {
      const prepare = best(() => { newPass(flat, sheet, { compendium: book, shared: sheets }); });
      const whole = best(() => { calcAll(flat, sheet, newPass(flat, sheet, { compendium: book, shared: sheets })); });
      expect(prepare, `${sheet.name}: подготовка ${prepare.toFixed(3)} мс при полном пересчёте ${whole.toFixed(3)} мс`).toBeLessThan(whole / 2);
    }
  });

  it('полный пересчёт любого листа самого тяжёлого образца — в пределах запаса (ловит провал в разы, а не шум машины)', () => {
    const worst = Math.max(...sheets.map(sheet => best(() => { calcAll(flat, sheet, newPass(flat, sheet, { compendium: book, shared: sheets })); })));
    expect(worst, `худший лист — ${worst.toFixed(2)} мс`).toBeLessThan(6);
  });
});
