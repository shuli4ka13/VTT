// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { writeFileSync } from 'node:fs';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { System, Effect } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { openAll } from '../../../testing/render-open.tsx';
import { within, askWith, stepCard, block, headOf, addToArm, addArm, stopNote, wrapIf } from '../../../testing/cards.ts';
import { EffectsTab } from './effects-tab.tsx';
import { folded } from '../../../testing/folded.ts';

const worldOf = (id: string) => SAMPLE_WORLDS.find(w => w.system.id === id)!;

const start = (systemId: string, without: string[]): Effect[] => {
  const world = structuredClone(worldOf(systemId));
  const goal = without.map(id => world.system.effects[id]!);
  for (const id of without) delete world.system.effects[id];
  useWorld.setState(state => ({
    ...state, system: world.system as System, compendium: world.compendium,
    activeEffectId: null, activeFieldTag: null, activeRecordKind: null, activeSheetKind: null,
  }));
  render(<EffectsTab />);
  openAll();
  return goal;
};

const built = (id: string): Effect | undefined => folded(useWorld.getState().system.effects[id]);

const dump = (what: unknown) => {
  if (process.env.BUILD_DUMP) writeFileSync(process.env.BUILD_DUMP, JSON.stringify(what, null, 1));
};

const head = (ui: ReturnType<typeof within>, create: string, label: string, key: string, goal: Effect) => {
  ui.click(create);
  ui.type(document.querySelector<HTMLInputElement>('input[placeholder="как зовётся эффект"]')!, label);
  if (!ui.has('имя в формулах…') && ui.has('свойства')) ui.click('свойства');
  ui.click('имя в формулах…');
  ui.type(document.querySelector<HTMLElement>('.step-name input')!, key);
  if (goal.group) ui.select('Папка', goal.group);
  if (goal.icon) ui.type('Значок', goal.icon);
  if (goal.description) ui.type('Описание', goal.description);
  for (const tag of goal.tags ?? []) {
    if (tag in (useWorld.getState().system.tags ?? {})) ui.select('Метки', tag);
    else { ui.select('Метки', ':own'); ui.type('Метки', tag); ui.click('добавить'); }
  }
};

describe('эффекты пресетов собираются руками: Shadowrun, Cyberpunk, Daggerheart, Blades', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { return; } });
  afterEach(() => { cleanup(); });

  it('Shadowrun «Электрошок» (shocked): висит 2 раунда, правит поле', { timeout: 60000 }, () => {
    const [goal] = start('shadowrun6', ['shocked']);
    const ui = within();
    head(ui, '+ висит', 'Электрошок', 'shocked', goal!);
    param(ui, 'shocked', 0, 'Раундов', 'number', 'level');
    ui.select(ui.cell('Если не передали', 0), 'value');
    ui.type(ui.cell('Если не передали', 0), '2');
    ui.type(ui.cell('Границы', 0).querySelector<HTMLInputElement>('input[placeholder="не ниже"]')!, '1');
    ui.select('Сколько висит', 'rounds');
    ui.formula('Сколько', '@level');
    for (const [target, value] of [['condition_mod', '-1'], ['init_mod', '-2']] as const) {
      ui.click('+ правит поле');
      const card = () => [...document.querySelectorAll<HTMLElement>('.card')].filter(c => (c.querySelector('.card__head')?.textContent ?? '').startsWith('Правит поле')).at(-1)!;
      within(card()).select('Что правим', target);
      within(card()).select('Как', 'add');
      within(card()).formula('На сколько', value);
    }
    dump({ got: built('shocked'), goal });
    expect(built('shocked')).toEqual(folded(goal));
  });

  it('Cyberpunk «Тяжёлая рана» (serious_wound_rule): одна правка броска «прибавка» на любую из двух меток, умолчание «складываются» в данные не пишется', { timeout: 60000 }, () => {
    const [goal] = start('cp-slice', ['serious_wound_rule']);
    const ui = within();
    head(ui, '+ висит', 'Тяжёлая рана', 'serious_wound_rule', goal!);
    const edits = () => [...document.querySelectorAll<HTMLElement>('.card')].filter(c => (c.querySelector('.card__head')?.textContent ?? '').startsWith('Правка вызова'));
    ui.click('+ правка вызова');
    const card = () => edits()[0]!;
    within(card()).select('Чей вызов', 'roll');
    within(card()).select('Что правим', 'bonus');
    within(card()).click('+ или / кроме');
    within(card()).select('Или хотя бы одно из', 'ataka');
    within(card()).select('Или хотя бы одно из', 'proverka');
    within(card()).formula('Сколько', '-2');
    within(card()).select('Кого касается', '@roller == @holder');
    within(card()).when('=@holder.seriously');
    dump({ got: built('serious_wound_rule'), goal });
    expect(built('serious_wound_rule')).toEqual(folded(goal));
  });

  it('Shadowrun «Сбой» (glitch): подписка «бросок окончен», без шагов', { timeout: 60000 }, () => {
    const [goal] = start('shadowrun6', ['glitch']);
    const ui = within();
    head(ui, '+ висит', 'Сбой', 'glitch', goal!);
    ui.click('+ когда');
    ui.select('Что случилось', 'rolled');
    ui.select('Кого касается', '@roller == @holder');
    ui.when('=@roll.atMin * 2 > @roll.rolled и @roll.natural >= 1');
    ui.click('+ или / кроме');
    ui.select('Кроме', 'iniciativa');
    dump({ got: built('glitch'), goal });
    expect(built('glitch')).toEqual(folded(goal));
  });

  const spendFromHolder = () => {
    const ui = within();
    ui.click('+ изменение');
    within(stepCard(/^1 · /)).click('вызов');
    const card = () => stepCard(/^1 · /);
    within(card()).select('Какой эффект', 'spend_edge');
    for (const [name, text] of [['Кто тратит', '@holder'], ['Сколько очков', '4']] as const) {
      within(card()).formula(within(card()).arg(name), text);
    }
    within(card()).click('↑');
  };

  const seenHead = (ui: ReturnType<typeof within>) => {
    ui.select('Что случилось', 'seen');
    ui.select('Кого касается', '@roller == @holder');
    askWith(ui, { show: ['roll'] });
  };

  it('Shadowrun «Перебросить все неуспехи» (reroll_failures): «увидев кости», решает игрок, цена-вызов, переброс', { timeout: 60000 }, () => {
    const [goal] = start('shadowrun6', ['reroll_failures']);
    const ui = within();
    head(ui, '+ висит', goal!.label!, 'reroll_failures', goal!);
    ui.click('+ когда');
    seenHead(ui);
    ui.when('=не @roll.atMin * 2 > @roll.rolled');
    ui.click('+ или / кроме');
    ui.select('Кроме', 'iniciativa');
    ui.select('Кроме', 'bez_preimuschestva');
    spendFromHolder();
    ui.click('+ перебросить');
    const card = stepCard(/^2 · /);
    within(card).formula('Перебросить, где выпало не больше', '4');
    dump({ got: built('reroll_failures'), goal });
    expect(built('reroll_failures')).toEqual(folded(goal));
  });

  it('Shadowrun «Добавить к набору» (push_edge): докинуть со взрывом', { timeout: 60000 }, () => {
    const [goal] = start('shadowrun6', ['push_edge']);
    const ui = within();
    head(ui, '+ висит', goal!.label!, 'push_edge', goal!);
    ui.click('+ когда');
    seenHead(ui);
    ui.click('+ или / кроме');
    ui.select('Кроме', 'iniciativa');
    ui.select('Кроме', 'bez_preimuschestva');
    spendFromHolder();
    ui.click('+ докинуть');
    const card = () => stepCard(/^2 · /);
    within(card()).formula('Сколько костей', '@holder.edge');
    within(card()).select('Максимум', 'true');
    dump({ got: built('push_edge'), goal });
    expect(built('push_edge')).toEqual(folded(goal));
  });
  const handlerAt = (n: number): HTMLElement => stepCard(new RegExp(`^Когда №${n}`)).parentElement!;

  const change = (root: () => HTMLElement, owner: string, field: string, how: string, value: string, when?: string) => {
    within(root()).select('У кого', owner);
    within(root()).select('Какое поле', field);
    within(root()).select('Как', how);
    within(root()).formula('Сколько', value);
    if (when) wrapIf(root, when.includes(' — ') ? when : `=${when}`);
  };

  const nameStep = (card: () => HTMLElement, name: string): void => {
    const own = card().querySelector<HTMLElement>('.body-name input.input');
    if (own) { within(card()).type(own, name); return; }
    within(card()).clickName();
    within(card()).type(card().querySelector<HTMLElement>('.step-name input')!, name);
  };

  it('Cyberpunk «Спасбросок от смерти» (death_save): момент хода и «поле стало верным», проверка «строго меньше»', { timeout: 90000 }, () => {
    const [goal] = start('cp-slice', ['death_save']);
    const ui = within();
    head(ui, '+ висит', goal!.label!, 'death_save', goal!);
    ui.click('+ когда');

    let h = () => stepCard(/^Когда №1/);
    ui.select('Что случилось', 'moment');
    within(h()).select('Когда', 'turn-start');
    within(h()).select('Кого касается', '@mover == @holder');
    within(h()).when('=@holder.mortal');

    const at = (n: number, k: number) => () => stepCard(new RegExp(`^${k} · `), handlerAt(n));
    within(handlerAt(1)).click('+ бросок');
    within(at(1, 1)()).select('Кто бросает', '@holder');
    within(at(1, 1)()).select('Что бросает', 'die:lead_die');
    within(at(1, 1)()).formula('Прибавка', '@holder.death_penalty');
    within(at(1, 1)()).select('Метки', 'spasbrosok');
    nameStep(at(1, 1), 'спас_бросок');

    within(handlerAt(1)).click('+ проверка');
    within(at(1, 2)()).formula('Что проверяем', '@спас_бросок');
    within(at(1, 2)()).select('Знак', 'under');
    within(at(1, 2)()).formula('С чем', '@holder.body');
    nameStep(at(1, 2), 'спас');

    within(handlerAt(1)).click('+ изменение');
    change(at(1, 3), 'holder', 'death_penalty', 'add', '1');
    within(handlerAt(1)).click('+ изменение');
    change(at(1, 4), 'holder', 'dead', 'set', 'да', 'Проверка — не пройдена');

    ui.click('+ когда');
    h = () => stepCard(/^Когда №2/);
    within(h()).select('Что случилось', 'field');
    within(h()).select('Какое', 'mortal');
    within(h()).select('Кого касается', '@sheet == @holder');
    within(handlerAt(2)).click('+ изменение');
    change(at(2, 1), 'holder', 'death_penalty', 'set', '0');

    dump({ got: built('death_save'), goal });
    expect(built('death_save')).toEqual(folded(goal));
  });

  const param = (ui: ReturnType<typeof within>, id: string, row: number, label: string, kind: string, key: string, more: { from?: string; ask?: string; main?: boolean; role?: string } = {}) => {
    if (row >= (built(id)!.params ?? []).length) ui.click('+ вход');
    if (ui.has('ещё')) ui.click('ещё');
    ui.type(ui.cell('Название', row), label);
    ui.select(ui.cell('Вид', row), kind);
    if (more.from) ui.select(ui.cell('Таблица', row), more.from);
    if (more.ask) ui.select(ui.cell('Если не передали', row), more.ask);
    if (more.main) ui.check(`«${label}» — величина`, true);
    if (more.role) ui.select(ui.cell('Кто это', row), more.role);
    if (ui.cell('Имя в формулах', row).querySelector('input')) ui.type(ui.cell('Имя в формулах', row), key);
  };

  const calledHead = (ui: ReturnType<typeof within>, id: string, goal: Effect) => {
    head(ui, '+ кнопкой', goal.label!, id, goal);
  };

  it('Daggerheart «Потратить» (spend): вход-поле, текстовый вход, проверка с заметкой, вычесть из поля-входа', { timeout: 90000 }, () => {
    const [goal] = start('daggerheart', ['spend']);
    const ui = within();
    calledHead(ui, 'spend', goal!);
    param(ui, 'spend', 0, 'Лист', 'sheet', 'list', { role: 'actor' });
    param(ui, 'spend', 1, 'Источник', 'sheet', 'источник', { ask: 'empty', role: 'actor' });
    param(ui, 'spend', 2, 'Что тратим', 'field', 'what');
    param(ui, 'spend', 3, 'Сколько', 'number', 'amount');
    param(ui, 'spend', 4, 'Если не хватает', 'text', 'note', { ask: 'empty' });

    ui.click('+ если');
    addToArm(block(0), 0, 'stop');
    within(headOf(block(0))).when('=@what < @amount');
    stopNote(1, '@note');
    const at = (k: number) => () => stepCard(new RegExp(`^${k} · `));

    ui.click('+ изменение');
    within(at(2)()).select('У кого', ':what');
    within(at(2)()).select('Как', 'subtract');
    within(at(2)()).formula('Сколько', '@amount');

    dump({ got: built('spend'), goal });
    expect(built('spend')).toEqual(folded(goal));
  });

  it('Cyberpunk «Урон» (damage): вызываемый, проверки без броска, условия на шагах, расчёты', { timeout: 120000 }, () => {
    const [goal] = start('cp-slice', ['damage']);
    const ui = within();
    calledHead(ui, 'damage', goal!);
    param(ui, 'damage', 0, 'Лист', 'sheet', 'list', { role: 'target' });
    param(ui, 'damage', 1, 'Источник', 'sheet', 'источник', { ask: 'empty', role: 'actor' });
    param(ui, 'damage', 2, 'Сколько урона', 'number', 'amount', { main: true });
    param(ui, 'damage', 3, 'Тип урона', 'choice', 'damage_type', { from: 'damage_types' });
    param(ui, 'damage', 4, 'Куда попали', 'choice', 'aim', { from: 'aim_places', ask: 'empty' });

    const at = (k: number) => () => stepCard(new RegExp(`^${k} · `));
    const body = '@aim == "po_telu" and @damage_type.armor == "cherez_bronyu"';
    const headshot = '@aim == "po_golove" and @damage_type.armor == "cherez_bronyu"';
    const guarded = (flow: number, expr: string) => {
      ui.click('+ если');
      within(headOf(block(flow))).when(`=${expr}`);
    };
    const check = (flow: number, k: number, formula: [string, string], name: string, arm = 0, inner = flow + 1) => {
      addToArm(block(flow), arm, 'check');
      within(at(k)()).formula('Что проверяем', formula[0]);
      within(at(k)()).select('Знак', 'over');
      within(at(k)()).formula('С чем', formula[1]);
      nameStep(at(k), name);
      addToArm(block(flow), arm, 'branch');
      const failed = `Проверка «${name.replace(/_/g, ' ')}» — не пройдена`;
      within(headOf(block(inner))).when(within(headOf(block(inner))).whenOptions().includes(failed) ? failed : 'Проверка — не пройдена');
      addToArm(block(inner), 0, 'stop');
      stopNote(k + 1, 'броня выдержала');
    };
    const number = (flow: number, k: number, formula: string, name: string, arm = 0) => {
      addToArm(block(flow), arm, 'number');
      within(at(k)()).formula('Формула', formula);
      nameStep(at(k), name);
    };
    const apply = (flow: number, k: number, field: string, value: string, arm = 0) => {
      addToArm(block(flow), arm, 'change');
      change(at(k), 'list', field, 'subtract', value);
    };

    guarded(0, body);
    check(0, 1, ['@amount', '@лист.sp_body'], 'сквозь_броню');
    apply(0, 3, 'hp', '@сквозь_броню.margin');
    apply(0, 4, 'sp_body', '1');
    within(headOf(block(0))).click('+ иначе, если');
    within(headOf(block(0), 1)).when(`=${headshot}`);
    check(0, 5, ['@amount', '@лист.sp_head'], 'сквозь_шлем', 1, 2);
    number(0, 7, '@сквозь_шлем.margin', 'в_голову_всего', 1);
    number(0, 8, 'if(true, floor((@в_голову_всего) * 2), @в_голову_всего)', 'в_голову', 1);
    apply(0, 9, 'hp', 'в голову', 1);
    apply(0, 9, 'sp_head', '1', 1);
    guarded(3, '@damage_type.armor == "mimo_broni"');
    apply(3, 10, 'hp', '@amount');

    dump({ got: built('damage'), goal });
    expect(built('damage')).toEqual(folded(goal));
  });

});
