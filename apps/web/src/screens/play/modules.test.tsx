// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { tableSocket } from '../../api/socket.ts';
import { forgetModules } from '../../api/modules.ts';
import { useModules } from '../../store/modules.ts';
import { useSession } from '../../store/session.ts';
import { useRoom } from '../../store/room.ts';
import { loadInto, manifestOf, roomWith } from '../../store/module-fixture.ts';
import { ModulesPanel } from './modules.tsx';

const pack = manifestOf('ab/pack', { fx: [{ key: 'boom', file: 'b.json', kind: 'on-target', ms: 500 }], 'token-style': [{ key: 'look', frame: 'f.png' }] }, {
  version: '1.1.0',
  name: { ru: 'Пакет эффектов', en: 'Effects pack' },
  settings: [{ key: 'size', type: 'number', level: 'room', personal: true, default: 1, min: 0, max: 9, label: { ru: 'Размер', en: 'Size' } }],
}, ['b.json', 'f.png']);

const card = { id: 'ab/pack', version: '1.1.0', name: pack.name, description: pack.description, points: ['fx', 'token-style'], levels: ['room', 'personal'], author: 'Ав' };

let resetRows: unknown[] = [];

const answers = (url: string): unknown => {
  if (url === '/api/rooms/k/modules/reset') return { reset: resetRows };
  if (url.startsWith('/api/modules?')) return [card];
  if (url === '/api/modules/ab/pack') return { id: 'ab/pack', author: 'Ав', versions: [{ version: '1.1.0', status: 'published' }, { version: '1.0.0', status: 'published' }], card };
  if (url === '/api/modules/ab/pack/1.1.0') return pack;
  return null;
};

const members = (role: 'gm' | 'player') => [{ userId: 'u', name: 'Я', role, sheetId: 's1' }] as never;

describe('«Стол → Модули»', () => {
  let send: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    forgetModules();
    resetRows = [];
    useModules.setState({ loaded: {} });
    useRoom.setState({ error: null });
    useSession.setState(state => ({ ...state, userId: 'u' }));
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => answers(url) })));
    send = vi.spyOn(tableSocket, 'setModule').mockImplementation(() => {});
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); send.mockRestore(); });

  const open = async () => {
    fireEvent.click(screen.getAllByText('+ модуль')[0]!);
    fireEvent.click(await screen.findByText('Пакет эффектов'));
    await screen.findByText('Включить');
    await waitFor(() => expect((screen.getByText('Включить') as HTMLButtonElement).disabled).toBe(false));
  };

  it('ведущий включает модуль: уходит версия и значения', async () => {
    render(<ModulesPanel room={roomWith({ members: members('gm') })} gm />);
    await open();
    fireEvent.change(screen.getByLabelText('Размер'), { target: { value: '4' } });
    fireEvent.click(screen.getByText('Включить'));
    expect(send).toHaveBeenCalledWith('k', 'ab/pack', '1.1.0', 'room', { size: 4 });
  });

  it('неверное значение не уходит', async () => {
    render(<ModulesPanel room={roomWith({ members: members('gm') })} gm />);
    await open();
    fireEvent.change(screen.getByLabelText('Размер'), { target: { value: '50' } });
    fireEvent.click(screen.getByText('Включить'));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Размер');
  });

  it('ведущий убирает включённый модуль: уходит version null', () => {
    loadInto(pack);
    render(<ModulesPanel room={roomWith({ members: members('gm'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'room' }] })} gm />);
    expect(screen.getAllByText('Пакет эффектов').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText('Убрать'));
    expect(send).toHaveBeenCalledWith('k', 'ab/pack', null, 'room');
  });

  it('модуль системы виден с пометкой и без кнопки «Убрать»', () => {
    loadInto(pack);
    render(<ModulesPanel room={roomWith({ members: members('gm'), system: { id: 'x', modules: [{ id: 'ab/pack', version: '1.1.0' }] } as never })} gm />);
    expect(screen.getByText('в системе')).toBeTruthy();
    expect(screen.queryByText('Убрать')).toBeNull();
  });

  it('игрок видит только личное: ни «в комнате», ни кнопки включения для стола', async () => {
    loadInto(pack);
    render(<ModulesPanel room={roomWith({ members: members('player'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'room' }] })} gm={false} />);
    expect(screen.queryByText('Включены за столом')).toBeNull();
    expect(screen.getAllByText('+ модуль')).toHaveLength(1);
    expect(screen.getByText('Звук анимаций')).toBeTruthy();
    expect(screen.getByLabelText('Размер')).toBeTruthy();
    fireEvent.click(screen.getByText('Сохранить настройки'));
    expect(send).toHaveBeenCalledWith('k', 'ab/pack', '1.1.0', 'personal', {});
  });

  it('личный модуль, чей манифест не загрузился, всё равно можно убрать', () => {
    useModules.setState({ loaded: { 'ab/pack@1.1.0': { id: 'ab/pack', version: '1.1.0', manifest: null, problems: ['сбой'], gone: false } } });
    render(<ModulesPanel room={roomWith({ members: members('player'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'personal', by: 'u' }] })} gm={false} />);
    fireEvent.click(screen.getByText('Убрать'));
    expect(send).toHaveBeenCalledWith('k', 'ab/pack', null, 'personal');
  });

  it('у включённой старой версии есть «Обновить до …»: уходит новая версия без значений', async () => {
    loadInto(pack);
    render(<ModulesPanel room={roomWith({ members: members('gm'), modules: [{ id: 'ab/pack', version: '1.0.0', level: 'room' }] })} gm />);
    fireEvent.click(await screen.findByText('Обновить до 1.1.0'));
    expect(send).toHaveBeenCalledWith('k', 'ab/pack', '1.1.0', 'room');
  });

  it('у модуля на последней версии кнопки обновления нет', async () => {
    loadInto(pack);
    render(<ModulesPanel room={roomWith({ members: members('gm'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'room' }] })} gm />);
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByText(/Обновить до/u)).toBeNull();
  });

  it('отказ сервера по зависимости показан словами у модуля после «Убрать»', () => {
    loadInto(pack);
    render(<ModulesPanel room={roomWith({ members: members('gm'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'room' }] })} gm />);
    fireEvent.click(screen.getByText('Убрать'));
    act(() => { useRoom.setState({ error: 'модуль «Пакет эффектов» нужен модулю «Другой» — сначала уберите его' }); });
    expect(screen.getByText(/сначала уберите его/u)).toBeTruthy();
  });

  it('сброшенная настройка показана предупреждением с подписью настройки', async () => {
    loadInto(pack);
    resetRows = [{ id: 'ab/pack', name: pack.name, key: 'size', label: { ru: 'Размер', en: 'Size' }, level: 'room' }];
    render(<ModulesPanel room={roomWith({ members: members('gm'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'room' }] })} gm />);
    expect((await screen.findByText(/Настройка «Размер» сброшена/u)).textContent).toContain('Задайте её заново');
  });

  it('вместо подписи пришёл сам ключ: берётся подпись из манифеста, ключ не показывается', async () => {
    loadInto(pack);
    resetRows = [{ id: 'ab/pack', name: pack.name, key: 'size', label: { ru: 'size', en: 'size' }, level: 'room' }];
    render(<ModulesPanel room={roomWith({ members: members('gm'), modules: [{ id: 'ab/pack', version: '1.1.0', level: 'room' }] })} gm />);
    const warning = await screen.findByText(/сброшена/u);
    expect(warning.textContent).toContain('«Размер»');
    expect(warning.textContent).not.toContain('size');
  });
});
