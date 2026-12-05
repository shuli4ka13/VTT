// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import type { RoomState, UpgradePlan } from '@vtt/schema';

const getUpgradePlan = vi.fn();
const upgradeRoom = vi.fn();
vi.mock('../../api/client.ts', async () => {
  const real = await vi.importActual<typeof import('../../api/client.ts')>('../../api/client.ts');
  return { ...real, getUpgradePlan: (...a: unknown[]) => getUpgradePlan(...a), upgradeRoom: (...a: unknown[]) => upgradeRoom(...a) };
});

const { UpgradeNote } = await import('./upgrade.tsx');
const { TableScreen } = await import('./table.tsx');
const { renderOpen } = await import('../../testing/render-open.tsx');
const { useRoom } = await import('../../store/room.ts');
const { useSession } = await import('../../store/session.ts');
const { openSettings } = await import('../../testing/table-settings.ts');

const room = (version: RoomState['version'], gm = true): RoomState => ({
  id: 'к', title: 'Стол',
  members: [{ userId: 'u', name: 'Я', role: gm ? 'gm' : 'player' }],
  system: { id: 'x', name: 'x', tables: {}, effects: {} },
  compendium: { records: [] },
  sheets: [],
  ...(version ? { version } : {}),
} as unknown as RoomState);

const plan = (over: Partial<UpgradePlan> = {}): UpgradePlan => ({
  from: 1, to: 2,
  diff: { added: [{ tag: 'will', label: 'Воля' }], removed: [{ tag: 'luck', label: 'Удача' }], retyped: [{ tag: 'rank', label: 'Звание', was: 'текст', now: 'число' }], computed: [] },
  sheets: [{ id: 'а', name: 'Арвен', archived: [{ tag: 'luck', label: 'Удача', value: 4, why: 'removed' }, { tag: 'tags', label: 'Метки', value: ['а', 'б'], why: 'removed' }, { tag: 'proud', label: 'Гордый', value: true, why: 'retyped' }], warnings: ['«Звание» сменило тип'] }, { id: 'б', name: 'Мирра', archived: [], warnings: [] }],
  problems: [],
  ...over,
});

describe('перевод стола на новую версию правил', () => {
  beforeEach(() => { getUpgradePlan.mockReset(); upgradeRoom.mockReset(); useSession.setState({ userId: 'u' }); useRoom.setState({ offline: false }); });
  afterEach(() => { cleanup(); });

  it('план: три списка, лист с архивом, значения словами; ключей на экране нет', async () => {
    getUpgradePlan.mockResolvedValue(plan({ problems: ['Поле «Воля» ссылается на пустоту'] }));
    render(<UpgradeNote room={room({ n: 1, latest: 2 })} solo={false} />);
    expect(screen.getByText('Вышла новая версия правил')).toBeTruthy();
    fireEvent.click(screen.getByText('Что изменится'));
    expect(screen.getByText('считаю…')).toBeTruthy();
    expect(await screen.findByText('Появятся поля')).toBeTruthy();
    expect(screen.getByText('Версия правил 1 → 2')).toBeTruthy();
    expect(screen.getByText('Исчезнут — значения уйдут в архив листа')).toBeTruthy();
    expect(screen.getByText('Сменят тип — прежние значения уйдут в архив')).toBeTruthy();
    expect(screen.getByText('Звание: текст → число')).toBeTruthy();
    expect(screen.getByText('Арвен')).toBeTruthy();
    expect(screen.queryByText('Мирра')).toBeNull();
    expect(screen.getByText('Метки: а, б')).toBeTruthy();
    expect(screen.getByText('Гордый: да')).toBeTruthy();
    expect(screen.getByText('«Звание» сменило тип')).toBeTruthy();
    expect(screen.getByText('Сломается')).toBeTruthy();
    expect(screen.getByText('Поле «Воля» ссылается на пустоту')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bluck\b|\bwill\b|\brank\b/);
  });

  it('пустая разница — одна строка; «Перевести стол» зовёт перевод с номером плана', async () => {
    getUpgradePlan.mockResolvedValue(plan({ from: null, diff: { added: [], removed: [], retyped: [], computed: [] }, sheets: [] }));
    upgradeRoom.mockResolvedValue(plan());
    render(<UpgradeNote room={room({ latest: 2 })} solo={false} />);
    fireEvent.click(screen.getByText('Что изменится'));
    expect(await screen.findByText('Поля листов не меняются')).toBeTruthy();
    expect(screen.getByText('Версия правил 2')).toBeTruthy();
    fireEvent.click(screen.getByText('Перевести стол'));
    await waitFor(() => expect(upgradeRoom).toHaveBeenCalledWith('к', 2));
  });

  it('отказ сервера показан в окне, окно остаётся', async () => {
    getUpgradePlan.mockResolvedValue(plan());
    upgradeRoom.mockRejectedValue(new Error('версия уже другая, посмотрите заново'));
    render(<UpgradeNote room={room({ n: 1, latest: 2 })} solo={false} />);
    fireEvent.click(screen.getByText('Что изменится'));
    await screen.findByText('Появятся поля');
    fireEvent.click(screen.getByText('Перевести стол'));
    expect(await screen.findByText('версия уже другая, посмотрите заново')).toBeTruthy();
    expect((screen.getByText('Перевести стол') as HTMLButtonElement).disabled).toBe(false);
  });

  it('ошибка загрузки плана — её текст', async () => {
    getUpgradePlan.mockRejectedValue(new Error('нет новой версии'));
    render(<UpgradeNote room={room({ n: 1, latest: 2 })} solo={false} />);
    fireEvent.click(screen.getByText('Что изменится'));
    expect(await screen.findByText('нет новой версии')).toBeTruthy();
  });

  it('лист без стола: «Обновить правила листа», слова «стол» нет', async () => {
    getUpgradePlan.mockResolvedValue(plan());
    render(<UpgradeNote room={{ ...room({ n: 1, latest: 2 }), solo: true }} solo />);
    fireEvent.click(screen.getByText('Что изменится'));
    await screen.findByText('Появятся поля');
    expect(screen.getByText('Обновить правила листа')).toBeTruthy();
    expect(document.body.textContent!.toLowerCase()).not.toContain('стол');
  });

  it('без новой версии строки нет; у игрока на столе её тоже нет', () => {
    const view = render(<UpgradeNote room={room({ n: 2, latest: 2 })} solo={false} />);
    expect(view.container.textContent).toBe('');
    cleanup();
    useRoom.setState({ room: room({ n: 1, latest: 2 }, false), log: [], error: null });
    render(<TableScreen />);
    openSettings();
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab);
      expect(screen.queryByText('Вышла новая версия правил')).toBeNull();
    }
    cleanup();
    useRoom.setState({ room: room({ n: 1, latest: 2 }, true) });
    renderOpen(<TableScreen />);
    openSettings('Правила');
    expect(screen.getByText('Вышла новая версия правил')).toBeTruthy();
  });
});
