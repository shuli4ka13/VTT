import { group, test, eq, deepEq, ok } from './harness.ts';
import { PLAYABLE_WORLDS, SAMPLE_WORLDS } from '../src/model/systems.ts';
import { exchange } from './play.ts';
import { bookView, withBook } from '../src/model/book-view.ts';
import { lintCompendium, lintSystem, describeWhere } from '../src/model/lint.ts';
import { migrateSheets } from '../src/model/versions.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { describeParts } from '../src/events/describe.ts';
import type { Compendium, Effect, Sheet, System } from '../src/model/types.ts';

const raw = SAMPLE_WORLDS.find(w => w.system.id === 'dnd5e')!;
const dnd = PLAYABLE_WORLDS.find(w => w.system.id === 'dnd5e')!;
const sheetOf = (id: string) => structuredClone(dnd.sheets.find(s => s.id === id)!) as Sheet;
const wears = (sheet: Sheet | undefined, id: string) => (sheet?.effects ?? []).some(e => e.effectId === id);
const book = (): Compendium => structuredClone(raw.compendium);
const errors = (system: System, compendium: Compendium) => lintCompendium(system, compendium).filter(p => p.level === 'error');
const mark: Effect = { label: 'Метка', activation: 'passive' };

group('свой эффект записи: правила его не знают, мир собирается с книгой', () => {
  test('«Благословлён» — свой у «Благословения», в правилах его нет', () => {
    ok(!raw.system.effects.blessed, 'в правилах нет');
    ok(Boolean(dnd.system.effects.blessed), 'в собранном мире есть');
  });

  test('вид без эффектов книги — та же система, вид от вида — тот же вид', () => {
    const flat = flattenSystem(raw.system);
    eq(bookView(flat, { records: [] }), flat);
    const view = withBook(raw.system, raw.compendium).system;
    eq(bookView(view, raw.compendium), view);
  });

  test('«Сотворить» вешает свой эффект записи на цель', () => {
    const out = exchange({
      system: dnd.system, compendium: dnd.compendium, die: sides => sides,
      sheets: [sheetOf('doran'), sheetOf('sil')], actionId: 'bless_spell:0', fromId: 'doran', toIds: ['sil'], inputs: { slot: 1 },
    });
    ok(wears(out.sheets.find(s => s.id === 'sil'), 'blessed'), 'Сил благословлён');
  });

  test('сырая пара «правила + книга» — движок собирает мир сам, как в конструкторе', () => {
    const out = exchange({
      system: flattenSystem(raw.system), compendium: raw.compendium, die: sides => sides,
      sheets: [sheetOf('doran'), sheetOf('sil')], actionId: 'bless_spell:0', fromId: 'doran', toIds: ['sil'], inputs: { slot: 1 },
    });
    ok(wears(out.sheets.find(s => s.id === 'sil'), 'blessed'), 'Сил благословлён');
  });

  test('журнал по сырой паре называет свой эффект записи подписью, а не ключом', () => {
    const { head } = describeParts({ fromId: 'doran', toId: 'doran', report: { effect: 'blessed' } }, flattenSystem(raw.system), [sheetOf('doran')], raw.compendium);
    ok(head.includes('Благословлён') && !head.includes('blessed'), head);
  });

  test('книга образца чиста', () => {
    deepEq(errors(raw.system, raw.compendium).map(p => p.text), []);
  });
});

group('проверки книги: ключи и чужое своё', () => {
  test('ключ своего эффекта, занятый правилами, — ошибка у записи', () => {
    const changed = book();
    changed.records!.find(r => r.id === 'bless_spell')!.effects!.prone = mark;
    const found = errors(raw.system, changed).find(p => p.text.includes('занят эффектом правил'));
    ok(found, 'есть находка');
    eq(found!.where.record, 'bless_spell');
    ok(describeWhere(found!.where, raw.system, changed).includes('Метка'), 'адрес называет эффект подписью');
  });

  test('один ключ у двух записей — ошибка', () => {
    const changed = book();
    changed.records!.find(r => r.id === 'bane_spell')!.effects = { blessed: mark };
    ok(errors(raw.system, changed).some(p => p.text.includes('встречается дважды')));
  });

  test('чужая запись зовёт свой эффект «Благословения» — ошибка у неё', () => {
    const changed = book();
    changed.records!.find(r => r.id === 'bane_spell')!.cells!.status = 'blessed';
    const found = errors(raw.system, changed).find(p => p.text.includes('свой у записи'));
    ok(found, 'есть находка');
    eq(found!.where.record, 'bane_spell');
  });

  test('общий эффект книги виден любой записи', () => {
    const changed = book();
    const own = changed.records!.find(r => r.id === 'bless_spell')!;
    changed.effects = { blessed: own.effects!.blessed! };
    delete own.effects;
    changed.records!.find(r => r.id === 'bane_spell')!.cells!.status = 'blessed';
    deepEq(errors(raw.system, changed).filter(p => p.text.includes('свой у записи')), []);
  });

  test('шаги эффекта книги проверяются и попадают в книгу, а не в правила', () => {
    const changed = book();
    changed.records!.find(r => r.id === 'bless_spell')!.effects!.blessed = { label: 'Сломан', activation: 'manual', steps: [{ type: 'emit', effect: 'net_takogo' }] } as Effect;
    const found = lintSystem(flattenSystem(raw.system), changed).filter(p => p.level === 'error' && p.where.effect === 'blessed');
    ok(found.length > 0, 'находка есть');
    ok(found.every(p => p.where.tab === 'book' && p.where.record === 'bless_spell'), 'вкладка книги, запись «Благословение»');
  });
});

group('книга ушла из мира — её эффект спадает', () => {
  test('перевод листов без книги снимает «Благословлён», с книгой — оставляет', () => {
    const sil = { ...sheetOf('sil'), effects: [{ effectId: 'blessed' }] };
    const kept = migrateSheets({ was: raw.system, next: raw.system, bookWas: raw.compendium, bookNext: raw.compendium }, [sil]);
    ok(wears(kept[0]!.sheet, 'blessed'), 'книга на месте — висит');
    const without: Compendium = { records: raw.compendium.records!.filter(r => r.id !== 'bless_spell') };
    const gone = migrateSheets({ was: raw.system, next: raw.system, bookWas: raw.compendium, bookNext: without }, [sil]);
    ok(!wears(gone[0]!.sheet, 'blessed'), 'книги нет — снят');
    ok(gone[0]!.warnings.some(w => w.text.includes('Благословлён')), 'предупреждение называет эффект');
  });
});
