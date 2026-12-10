// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, cleanup, fireEvent, within } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { RoomState, Sheet } from '@vtt/schema';
import { renderOpen } from '../../testing/render-open.tsx';
import { useRoom } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { useSession } from '../../store/session.ts';
import { SheetScreen } from './sheet.tsx';

const world = SAMPLE_WORLDS.find(one => one.system.name === 'D&D 5e')!;

const roomWith = (sheetName: string, level: number, drop: string[] = []): RoomState => {
  const found = structuredClone(world.sheets.find(one => one.name === sheetName)!) as unknown as Sheet;
  found.values = { ...found.values, level };
  found.has = (found.has ?? []).filter(entry => !drop.includes(entry.of));
  return {
    id: 'к', title: 'Стол', members: [{ userId: 'u', name: 'Ведущий', role: 'gm' }],
    system: structuredClone(world.system), compendium: structuredClone(world.compendium), sheets: [found],
  } as unknown as RoomState;
};

describe('лист: развитие класса', () => {
  const values: unknown[][] = [];
  const belongs: unknown[][] = [];
  const setValue = tableSocket.setValue.bind(tableSocket);
  const setBelonging = tableSocket.setBelonging.bind(tableSocket);
  const show = (room: RoomState) => {
    useRoom.setState(state => ({ ...state, room, mySheetId: room.sheets[0]!.id, log: [], error: null }));
    renderOpen(<SheetScreen />);
  };
  beforeEach(() => {
    useSession.setState({ userId: 'u' } as never);
    values.length = 0;
    belongs.length = 0;
    tableSocket.setValue = (...args: unknown[]) => { values.push(args); };
    tableSocket.setBelonging = (...args: unknown[]) => { belongs.push(args); };
  });
  afterEach(() => { cleanup(); tableSocket.setValue = setValue; tableSocket.setBelonging = setBelonging; });

  it('плут 2 уровня: «Повысить уровень», шторка с подклассом, выбор «Вор» уходит с пометкой слота', () => {
    show(roomWith('Силь', 2, ['subclass_thief']));
    fireEvent.click(screen.getByText('Повысить уровень'));
    fireEvent.click(screen.getByText('Да'));
    expect(values.at(-1)).toEqual(['к', 'sil', 'level', 3]);
    expect(screen.getByText('Новое на 3 уровне')).toBeTruthy();
    expect(screen.getByText(/Подкласс плута/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Вор'));
    expect(belongs.at(-1)).toEqual(['к', 'sil', 'has', 'subclass_thief', true, undefined, { pick: 'plut:sub' }]);
  });

  it('перед повышением окно «Повысить до 3 уровня?» показывает выдачу и выборы, «Отмена» ничего не шлёт', () => {
    show(roomWith('Силь', 2, ['subclass_thief']));
    fireEvent.click(screen.getByText('Повысить уровень'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Повысить до 3 уровня?')).toBeTruthy();
    expect(within(dialog).getByText('Выдано')).toBeTruthy();
    expect(within(dialog).getByText(/Подкласс плута/)).toBeTruthy();
    fireEvent.click(within(dialog).getByText('Отмена'));
    expect(values).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('подкласс выбирается прямо в окне «Повысить до 3 уровня?»: после «Да» уходят уровень и выбор, шторка не нужна', () => {
    show(roomWith('Силь', 2, ['subclass_thief']));
    fireEvent.click(screen.getByText('Повысить уровень'));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByText('Вор'));
    expect(belongs).toEqual([]);
    expect(within(dialog).getByText('выбрано 1 из 1')).toBeTruthy();
    fireEvent.click(within(dialog).getByText('Да'));
    expect(values.at(-1)).toEqual(['к', 'sil', 'level', 3]);
    expect(belongs.at(-1)).toEqual(['к', 'sil', 'has', 'subclass_thief', true, undefined, { pick: 'plut:sub' }]);
    expect(screen.queryByText('Новое на 3 уровне')).toBeNull();
  });

  it('выбор той же записью, что уже лежит на листе: чип подсвечен, снятие идёт с ключом записи выбора', () => {
    const room = roomWith('Силь', 2, ['subclass_thief']);
    const sheet = room.sheets[0] as unknown as Sheet;
    sheet.has = [...(sheet.has ?? []), { of: 'subclass_thief' }, { of: 'subclass_thief', id: 'pick1', pick: 'plut:sub' }] as never;
    show(room);
    fireEvent.click(screen.getByText('Повысить уровень'));
    fireEvent.click(screen.getByText('Да'));
    const chip = within(screen.getByRole('dialog')).getByText('Вор').closest('.chip')!;
    expect(chip.className).toContain('chip--on');
    fireEvent.click(chip);
    expect(belongs.at(-1)).toEqual(['к', 'sil', 'has', 'subclass_thief', false, undefined, { inst: 'pick1' }]);
  });

  it('открытый выбор виден значком в шапке и открывает ту же шторку', () => {
    show(roomWith('Силь', 3, ['subclass_thief']));
    fireEvent.click(screen.getByText('выбор · 1'));
    expect(screen.getByText(/Подкласс плута/)).toBeTruthy();
  });

  it('«развитие» в шапке открывает солнце с подсвеченными пройденными уровнями', () => {
    show(roomWith('Силь', 3));
    fireEvent.click(screen.getByText('развитие'));
    expect(document.querySelectorAll('.class-sun__ray')).toHaveLength(20);
    expect(document.querySelectorAll('.class-sun__ray.is-on')).toHaveLength(3);
  });

  it('поле класса видно у плута и скрыто у воина', () => {
    show(roomWith('Силь', 5));
    expect(screen.queryAllByText('Костей скрытой атаки').length).toBeGreaterThan(0);
    cleanup();
    show(roomWith('Арвен', 5));
    expect(screen.queryAllByText('Костей скрытой атаки')).toHaveLength(0);
  });

  it('выданная запись помечена «от класса» и без «убрать»', () => {
    show(roomWith('Силь', 5));
    fireEvent.click(screen.getByRole('tab', { name: 'Эффекты' }));
    const given = screen.getAllByText(/Скрытая атака · от класса/);
    expect(given.length).toBeGreaterThan(0);
    expect(given[0]!.closest('.chip')!.querySelector('.chip__x')).toBeNull();
  });
});
