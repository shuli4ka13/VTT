// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, cleanup, fireEvent, act, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { availableActions } from '@vtt/engine';
import type { RoomState, Sheet } from '@vtt/schema';
import { renderOpen, openAll } from '../../testing/render-open.tsx';
import { forbiddenKeys, shownText, leaks } from '../../testing/no-keys.tsx';
import { useRoom } from '../../store/room.ts';
import { useSession } from '../../store/session.ts';
import { tableSocket } from '../../api/socket.ts';
import { SheetScreen } from './sheet.tsx';
import { App } from '../../app.tsx';

const soloRoom = (solo: boolean): RoomState => ({
  id: 'к', title: 'Мой лист', ...(solo ? { solo: true } : {}),
  members: solo
    ? [{ userId: 'u', name: 'Я', role: 'player', sheetId: 'а' }]
    : [{ userId: 'g', name: 'Ведущий', role: 'gm' }, { userId: 'u', name: 'Я', role: 'player', sheetId: 'а' }],
  system: {
    id: 'x', name: 'x',
    effects: {
      удар: { label: 'Удар', activation: 'manual', params: [], steps: [] },
      щит: { label: 'Щит', activation: 'passive', on: [{ on: 'before:удар', manual: true, steps: [] }] },
    },
    tables: {
      меч: { shape: 'book', use: 'action', label: 'Меч', columns: [], bindings: [{ label: 'Удар', effect: 'удар', args: {} }] },
    },
  },
  compendium: { records: [{ id: 'меч', table: 'меч', label: 'Меч', cells: {} }] },
  sheets: [{ id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [{ of: 'меч' }], effects: [{ effectId: 'щит' }] }],
} as unknown as RoomState);

const row = (name: string): HTMLElement => [...document.querySelectorAll<HTMLElement>('.solo-action > button')].find(node => node.textContent === name)!;

const asked = (): NonNullable<RoomState['pending']> => ({
  id: 'q', sheetId: 'а', stage: 'step', one: true, question: 'Попал?', preview: [],
  options: [{ id: 'да', label: 'Попал' }, { id: 'нет', label: 'Промах' }],
} as never);

describe('лист без стола: действия и вопрос', () => {
  const sent: unknown[] = [];
  const answers: unknown[] = [];
  const cancels: unknown[] = [];
  const saved = { act: tableSocket.act, answer: tableSocket.answer, cancel: tableSocket.cancel };
  beforeEach(() => {
    sent.length = 0; answers.length = 0; cancels.length = 0;
    tableSocket.act = (intent: unknown) => { sent.push(intent); };
    tableSocket.answer = (intent: unknown) => { answers.push(intent); };
    tableSocket.cancel = (intent: unknown) => { cancels.push(intent); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
    useRoom.setState(state => ({ ...state, room: soloRoom(true), log: [], error: null, sentAt: null }));
  });
  afterEach(() => {
    cleanup();
    Object.assign(tableSocket, saved);
    useSession.setState(state => ({ ...state, userId: '' }));
  });

  it('действие — кнопка; по умолчанию без цели, «на себя» шлёт свой лист', () => {
    renderOpen(<SheetScreen />);
    expect(screen.queryByText('применяется за столом')).toBeNull();
    fireEvent.click(row('Меч'));
    fireEvent.click(screen.getByRole('button', { name: 'Бросить' }));
    expect(sent.at(-1)).toMatchObject({ roomId: 'к', actionId: 'меч:0', fromId: 'а', toIds: ['~nobody'] });
    expect(useRoom.getState().sentAt).toBe(0);

    fireEvent.click(row('Меч'));
    fireEvent.click(screen.getByText('на себя'));
    fireEvent.click(screen.getByRole('button', { name: 'Бросить' }));
    expect(sent.at(-1)).toMatchObject({ actionId: 'меч:0', toIds: ['а'] });
  });

  it('кнопка висящего эффекта уходит без целей и без выбора цели', () => {
    renderOpen(<SheetScreen />);
    fireEvent.click(row('Щит'));
    expect(screen.queryByText('на себя')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Бросить' }));
    expect(sent.at(-1)).toMatchObject({ actionId: expect.stringMatching(/^!/), fromId: 'а', toIds: [] });
  });

  it('вопрос стоит на листе: ответ уходит, «Отменить» есть у владельца', () => {
    useRoom.setState(state => ({ ...state, room: { ...soloRoom(true), pending: asked() } as RoomState }));
    renderOpen(<SheetScreen />);
    expect(screen.getByText('Попал?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Попал' }));
    expect(answers.at(-1)).toEqual({ roomId: 'к', pendingId: 'q', chosen: ['да'] });
    fireEvent.click(screen.getByRole('button', { name: 'Отменить действие' }));
    fireEvent.click(screen.getByRole('button', { name: 'точно убрать' }));
    expect(cancels.at(-1)).toEqual({ roomId: 'к', pendingId: 'q' });
  });

  it('плашка «Итог» показывает строки последнего действия и закрывается', () => {
    useRoom.setState(state => ({
      ...state, sentAt: 1,
      log: [
        { id: '1', at: '2026-11-01T10:00:00.000Z', text: 'старое' },
        { id: '2', at: '2026-11-01T10:01:00.000Z', text: 'Арвен бьёт', lines: ['Арвен бьёт', 'бросок 14 + 5', 'урон 7'] },
      ],
    }));
    renderOpen(<SheetScreen />);
    const plate = document.querySelector('.result')!;
    expect(plate.textContent).toContain('Итог');
    expect(plate.textContent).toContain('бросок 14 + 5');
    expect(plate.textContent).toContain('урон 7');
    fireEvent.click(screen.getByRole('button', { name: 'закрыть' }));
    expect(document.querySelector('.result')).toBeNull();
  });

  it('журнал стоит под листом, на экране нет слова «комната», висящее снимается', () => {
    useRoom.setState(state => ({ ...state, log: [{ id: '1', at: '2026-11-01T10:00:00.000Z', text: 'Арвен отдохнул' }] }));
    renderOpen(<SheetScreen />);
    expect(screen.getByText('Журнал листа')).toBeTruthy();
    expect(screen.getByText('Арвен отдохнул')).toBeTruthy();
    expect(document.body.textContent!.toLocaleLowerCase()).not.toContain('комнат');
    expect(screen.queryByText('Листы стола')).toBeNull();
  });
});

describe('лист за столом остаётся прежним', () => {
  beforeEach(() => {
    useSession.setState(state => ({ ...state, userId: 'u' }));
    useRoom.setState(state => ({ ...state, room: soloRoom(false), mySheetId: 'а', log: [], error: null }));
  });
  afterEach(() => { cleanup(); useSession.setState(state => ({ ...state, userId: '' })); });

  it('действия — подписи «применяется за столом», кнопок броска нет', () => {
    renderOpen(<SheetScreen />);
    expect(screen.getAllByTitle('применяется за столом').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Бросить' })).toBeNull();
  });

  it('«Отменить действие» игроку за столом не видна', () => {
    useRoom.setState(state => ({ ...state, room: { ...soloRoom(false), pending: asked() } as RoomState }));
    renderOpen(<SheetScreen />);
    expect(screen.queryByRole('button', { name: 'Отменить действие' })).toBeNull();
  });
});

describe('лист без стола: ход по экранам', () => {
  beforeEach(() => {
    useSession.setState(state => ({ ...state, userId: 'u', signed: true }));
    useRoom.setState(state => ({ ...state, room: soloRoom(true), log: [], error: null }));
  });
  afterEach(() => { cleanup(); useSession.setState(state => ({ ...state, userId: '', signed: false })); });

  it('в шапке нет ссылки на стол, а /play/table ведёт на лист', async () => {
    render(<MemoryRouter initialEntries={['/play/table']}><App /></MemoryRouter>);
    await screen.findByText('Что применить');
    openAll();
    expect(row('Меч')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Стол' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Персонаж' })).toBeTruthy();
  });

  it('за столом ссылка на стол есть', async () => {
    useRoom.setState(state => ({ ...state, room: soloRoom(false) }));
    render(<MemoryRouter initialEntries={['/play/sheet']}><App /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Стол' })).toBeTruthy();
  });
});

describe('лист без стола не показывает ключей системы', () => {
  const world = SAMPLE_WORLDS.find(one => one.system.name === 'D&D 5e')!;
  afterEach(cleanup);

  it('ни на листе, ни в раскрытых действиях нет латинских ключей', () => {
    const sheets = (world as unknown as { sheets: Sheet[] }).sheets;
    const mine = sheets.find(one => one.id !== 'desk')!;
    const state = {
      id: 'r', title: 'Лист', solo: true,
      members: [{ userId: 'u', name: 'Я', role: 'player', sheetId: mine.id }],
      system: structuredClone(world.system), compendium: structuredClone(world.compendium),
      sheets: structuredClone(sheets),
    } as unknown as RoomState;
    useSession.setState(s => ({ ...s, userId: 'u' }));
    useRoom.setState(s => ({ ...s, room: state, log: [], error: null, sentAt: null }));
    render(<SheetScreen />);
    openAll();
    document.querySelectorAll('details').forEach(d => { d.open = true; });
    const seen = [...shownText()];
    const list = availableActions(mine, { system: state.system, compendium: state.compendium }).slice(0, 8);
    for (const action of list) {
      const button = [...document.querySelectorAll<HTMLElement>('.solo-action > button')].find(node => node.textContent === action.label);
      if (!button) continue;
      act(() => { fireEvent.click(button); });
      seen.push(...shownText());
    }
    expect(list.length).toBeGreaterThan(0);
    expect(leaks(seen, forbiddenKeys(world))).toEqual([]);
    expect(document.body.textContent!.toLocaleLowerCase()).not.toContain('комнат');
    useSession.setState(s => ({ ...s, userId: '' }));
  }, 120000);
});

describe('лист без стола: нет сети', () => {
  const sent: unknown[] = [];
  const saved = { act: tableSocket.act };
  beforeEach(() => {
    sent.length = 0;
    tableSocket.act = (intent: unknown) => { sent.push(intent); };
    useSession.setState(state => ({ ...state, userId: 'u' }));
    useRoom.setState(state => ({ ...state, room: soloRoom(true), log: [], error: null, sentAt: null, offline: true }));
  });
  afterEach(() => {
    cleanup();
    Object.assign(tableSocket, saved);
    useSession.setState(state => ({ ...state, userId: '' }));
    useRoom.setState(state => ({ ...state, offline: false }));
  });

  it('подпись видна, кнопка действия неактивна, правка закрыта', () => {
    renderOpen(<SheetScreen />);
    expect(screen.getByText('нет сети — лист только для чтения')).toBeTruthy();
    const button = row('Меч') as HTMLButtonElement;
    expect(button.matches(':disabled')).toBe(true);
    fireEvent.click(button);
    expect(document.querySelector('.solo-action--open')).toBeNull();
    expect(sent).toHaveLength(0);
    const frozen = document.querySelector('.solo-frozen')!;
    expect(frozen.tagName, 'обёртка листа — обычный блок: в fieldset браузер не раскладывает лист при входе в «Править»').toBe('DIV');
    expect(frozen.hasAttribute('inert'), 'без связи лист читается: закладки и свёрнутые блоки открываются').toBe(false);
    expect(frozen.querySelectorAll('.sheet input:not(:disabled), .sheet select:not(:disabled), .sheet textarea:not(:disabled)'), 'поля листа без связи — только чтение').toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Править/ }), 'правки без связи нет').toBeNull();
  });

  it('связь есть — подписи нет', () => {
    useRoom.setState(state => ({ ...state, offline: false }));
    renderOpen(<SheetScreen />);
    expect(screen.queryByText('нет сети — лист только для чтения')).toBeNull();
    expect((row('Меч') as HTMLButtonElement).matches(':disabled')).toBe(false);
  });
});
