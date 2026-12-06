// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { renderOpen } from '../../testing/render-open.tsx';
import { pickCombo } from '../../testing/cards.ts';
import { openSettings } from '../../testing/table-settings.ts';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { TableScreen } from './table.tsx';
import { AimProvider } from './aim.tsx';
import { settingFields } from './table.tsx';
import { actingRules } from '../../engine/rules.ts';
import type { RoomState, System } from '@vtt/schema';

const TOKEN = 'https://img.test/token.png';
const WOUNDED = 'https://img.test/wounded.png';

const sheet = (id: string, name: string, extra: object = {}) => ({ id, systemId: 'x', name, values: {}, has: [], effects: [], ...extra });

const system = (rules?: object, withSetting = true) => ({
  id: 'x', name: 'x',
  health: { value: 'hp', max: 'hp_max', steps: { table: 'steps', from: 'from' } },
  tables: {
    лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'hp', label: 'Хиты', kind: 'number' }, { key: 'hp_max', label: 'Максимум', kind: 'number' }] },
    steps: {
      label: 'Ступени', key: 'word',
      columns: [{ key: 'from', label: 'От', kind: 'number' }],
      rows: [{ value: 'whole', label: 'цел', cells: { from: 100 } }, { value: 'hurt', label: 'ранен', cells: { from: 50 } }],
    },
    меч: { shape: 'book', use: 'action', label: 'Меч', columns: [], bindings: [{ label: 'Удар', effect: 'удар', args: {} }] },
    стол: {
      shape: 'single', owner: 'desk', label: 'Стол',
      columns: [
        { key: 'dalnost', label: 'Спрашивать про дальность', kind: 'boolean', ...(withSetting ? { setting: true } : {}) },
        { key: 'kost', label: 'Кость эскалации', kind: 'number' },
      ],
    },
  },
  effects: {
    удар: {
      label: 'Удар', activation: 'manual', params: [{ key: 'действующий', label: 'Кто действует', kind: 'sheet' }],
      cost: [
        { type: 'branch', if: { expr: '@действующий.hp < 1' } },
        { type: 'stop', note: { expr: '"нечем платить"' } },
        { type: 'end' },
      ],
      steps: [],
    },
  },
  ...(rules ? { tableRules: rules } : {}),
}) as unknown as System;

const world = (sys: System, extra: object = {}, role: 'gm' | 'player' = 'gm'): RoomState => ({
  id: 'к', title: 'Стол',
  members: [{ userId: 'u', name: 'Я', role }],
  system: sys,
  compendium: { records: [{ id: 'меч', table: 'меч', label: 'Меч', cells: {} }] },
  sheets: [
    sheet('а', 'Арвен', { values: { hp: 0 }, has: [{ of: 'меч' }] }),
    sheet('б', 'Мирра', { looks: [{ id: 'обычный', label: 'Обычный', token: TOKEN }, { id: 'раненый', label: 'Раненый', token: WOUNDED }] }),
    sheet('desk', 'Стол'),
  ],
  ...extra,
} as unknown as RoomState);

const mount = (room: RoomState) => {
  useSession.setState(state => ({ ...state, userId: 'u' }));
  useRoom.setState(state => ({ ...state, room, log: [], error: null, secret: null, aheadRules: null }));
  return renderOpen(<MemoryRouter><AimProvider><TableScreen /></AimProvider></MemoryRouter>);
};

const token = (name: string) => screen.getAllByText(name)[0]!.closest('button')!;
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;

const original = {
  rules: tableSocket.setRules.bind(tableSocket),
  act: tableSocket.act.bind(tableSocket),
  value: tableSocket.setValue.bind(tableSocket),
};
const rules: unknown[] = [];
const acts: unknown[] = [];
const values: unknown[] = [];

beforeEach(() => {
  rules.length = 0; acts.length = 0; values.length = 0;
  tableSocket.setRules = (roomId: string, next: object) => { rules.push(next); void roomId; };
  tableSocket.act = (intent: unknown) => { acts.push(intent); };
  tableSocket.setValue = (_room: string, sheetId: string, tag: string, next: unknown) => { values.push({ sheetId, tag, value: next }); };
});
afterEach(() => {
  cleanup();
  tableSocket.setRules = original.rules;
  tableSocket.act = original.act;
  tableSocket.setValue = original.value;
  useSession.setState(state => ({ ...state, userId: '' }));
  useRoom.setState(state => ({ ...state, secret: null, aheadRules: null }));
});

describe('действующие правила', () => {
  it('система «строго», у комнаты пусто — действует «строго»; своё значение комнаты перекрывает', () => {
    expect(actingRules(world(system({ payment: 'strict' }))).payment).toBe('strict');
    expect(actingRules(world(system({ payment: 'strict' }), { rules: { payment: 'ask' } })).payment).toBe('ask');
  });

  it('док говорит «строго»: кнопка без платы неактивна, пока у комнаты своего нет', () => {
    mount(world(system({ payment: 'strict' })));
    fireEvent.click(token('Арвен'));
    expect((screen.getByRole('button', { name: 'Меч' }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    mount(world(system({ payment: 'strict' }), { rules: { payment: 'ask' } }));
    fireEvent.click(token('Арвен'));
    expect((screen.getByRole('button', { name: 'Меч' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('стол: редактор правил', () => {
  it('«спросить» при системе «строго» шлёт явное значение, «строго» — без ключа', () => {
    mount(world(system({ payment: 'strict' })));
    openSettings('Правила');
    expect(value('Не хватает платы')).toBe('строго — как в системе');
    pickCombo(screen.getByLabelText('Не хватает платы'), 'ask');
    expect(rules.at(-1)).toEqual({ payment: 'ask' });
    cleanup();
    mount(world(system({ payment: 'strict' }), { rules: { payment: 'ask' } }));
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Не хватает платы'), 'strict');
    expect(rules.at(-1)).toEqual({});
  });

  it('«игрок на себя» при системе «только ведущий» шлёт явное значение', () => {
    mount(world(system({ states: 'gm' })));
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Кто ставит состояния'), 'self');
    expect(rules.at(-1)).toEqual({ states: 'self' });
  });

  it('выключение при умолчании «да» шлёт false', () => {
    mount(world(system({ reactionRolls: true })));
    openSettings('Правила');
    const group = within(screen.getByRole('group', { name: 'Бросок в вопросах реакций' }));
    expect(group.getByRole('button', { pressed: true }).textContent).toBe('показывать');
    fireEvent.click(group.getByRole('button', { name: 'нет' }));
    expect(rules.at(-1)).toEqual({ reactionRolls: false });
  });

  it('облик по здоровью: выбор подписи шлёт подпись ступени, «не менять» при подписи системы шлёт null', () => {
    mount(world(system()));
    openSettings('Правила');
    expect(screen.getByText('Облик по здоровью')).toBeTruthy();
    pickCombo(screen.getByLabelText('Облик по здоровью: ранен'), 'Раненый');
    expect(rules.at(-1)).toEqual({ looks: { hurt: 'Раненый' } });
    cleanup();
    mount(world(system({ looks: { hurt: 'Раненый' } })));
    openSettings('Правила');
    expect(value('Облик по здоровью: ранен')).toBe('Раненый — как в системе');
    pickCombo(screen.getByLabelText('Облик по здоровью: ранен'), '');
    expect(rules.at(-1)).toEqual({ looks: { hurt: null } });
  });
});

describe('стол: облик по здоровью — свёрнутый блок, подпись системы, ушедшая ступень', () => {
  const fold = () => [...document.querySelectorAll('details.fold')].find(one => one.querySelector('summary')?.textContent?.includes('Облик по здоровью')) as HTMLDetailsElement | undefined;
  const bare = { sheets: [sheet('а', 'Арвен', { values: { hp: 0 }, has: [{ of: 'меч' }] }), sheet('б', 'Мирра'), sheet('desk', 'Стол')] };

  it('без подписей блок свёрнут, с подписью системы или комнаты — раскрыт', () => {
    mount(world(system()));
    openSettings('Правила');
    expect(fold()!.open).toBe(false);
    cleanup();
    mount(world(system({ looks: { hurt: 'Раненый' } })));
    openSettings('Правила');
    expect(fold()!.open).toBe(true);
    cleanup();
    mount(world(system(), { rules: { looks: { hurt: 'Раненый' } } }));
    openSettings('Правила');
    expect(fold()!.open).toBe(true);
  });

  it('подпись системы остаётся в списке, даже если ни у одного листа такого облика нет', () => {
    mount(world(system({ looks: { hurt: 'Раненый' } }), bare));
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Облик по здоровью: ранен'), '');
    expect(rules.at(-1)).toEqual({ looks: { hurt: null } });
    act(() => { useRoom.setState(state => ({ ...state, aheadRules: null, room: { ...state.room!, rules: { looks: { hurt: null } } } })); });
    expect(value('Облик по здоровью: ранен')).toBe('не менять');
    pickCombo(screen.getByLabelText('Облик по здоровью: ранен'), 'Раненый');
    expect(rules.at(-1)).toEqual({});
  });

  it('ступени больше нет: строка с подписью без ключа и «убрать»', () => {
    mount(world(system(), { ...bare, rules: { payment: 'trust', looks: { gone_step: 'Старый' } } }));
    openSettings('Правила');
    expect(fold()!.open).toBe(true);
    expect(screen.getByText('ступени больше нет')).toBeTruthy();
    expect(screen.getByText('Старый')).toBeTruthy();
    expect(document.body.textContent).not.toContain('gone_step');
    fireEvent.click(screen.getByRole('button', { name: 'убрать' }));
    expect(rules.at(-1)).toEqual({ payment: 'trust' });
  });

  it('две быстрые правки до ответа сервера: вторая отправка содержит первую', () => {
    mount(world(system()));
    openSettings('Правила');
    pickCombo(screen.getByLabelText('Не хватает платы'), 'trust');
    pickCombo(screen.getByLabelText('Кто ставит состояния'), 'gm');
    expect(rules.at(-1)).toEqual({ payment: 'trust', states: 'gm' });
  });
});

describe('стол: «Правила системы»', () => {
  it('отмеченные колонки стола — переключатель шлёт значение листа стола; неотмеченных нет', () => {
    const sys = system();
    expect(settingFields(sys).map(field => field.tag)).toEqual(['dalnost']);
    mount(world(sys));
    openSettings('Правила');
    expect(screen.getByText('Правила системы')).toBeTruthy();
    expect(screen.getAllByText('Спрашивать про дальность').length).toBeGreaterThan(0);
    expect(screen.queryByText('Кость эскалации', { selector: '.table-rules *' })).toBeNull();
    const box = document.querySelector('.table-rules input[type="checkbox"], .table-rules [role="switch"]') as HTMLElement;
    fireEvent.click(box);
    expect(values.at(-1)).toMatchObject({ sheetId: 'desk', tag: 'dalnost', value: true });
  });

  it('у системы без отмеченных колонок блока нет', () => {
    mount(world(system(undefined, false)));
    openSettings('Правила');
    expect(screen.queryByText('Правила системы')).toBeNull();
  });
});

describe('стол: «втайне» по правилу', () => {
  it('фишка стоит по правилу, бросок уходит скрытым; ручное переключение работает', () => {
    mount(world(system({ secret: true })));
    fireEvent.click(token('Арвен'));
    const chip = screen.getByText('🔒 втайне').closest('.chip') as HTMLElement;
    expect(chip.className).toContain('chip--on');
    fireEvent.click(screen.getByRole('button', { name: 'Меч' }));
    expect(acts.at(-1)).toMatchObject({ actionId: 'меч:0', hidden: true });
    fireEvent.click(chip);
    expect(chip.className).not.toContain('chip--on');
  });

  it('без правила фишка не стоит и бросок не скрыт', () => {
    mount(world(system(), { sheets: [sheet('а', 'Арвен', { values: { hp: 1 }, has: [{ of: 'меч' }] }), sheet('б', 'Мирра'), sheet('desk', 'Стол')] }));
    fireEvent.click(token('Арвен'));
    expect((screen.getByText('🔒 втайне').closest('.chip') as HTMLElement).className).not.toContain('chip--on');
    fireEvent.click(screen.getByRole('button', { name: 'Меч' }));
    expect(acts.at(-1)).not.toHaveProperty('hidden');
  });
});

describe('сводка обликов', () => {
  const face = (name: string) => token(name).querySelector('img')?.getAttribute('src') ?? null;

  it('фишка рисует облик из сводки; новая сводка заменяет прежнюю, пустая возвращает выбранный', () => {
    mount(world(system(), { faces: { б: 'раненый' } }));
    expect(face('Мирра')).toBe(WOUNDED);
    act(() => { useRoom.setState(state => ({ ...state, room: { ...state.room!, faces: {} } })); });
    expect(face('Мирра')).toBe(TOKEN);
  });
});
