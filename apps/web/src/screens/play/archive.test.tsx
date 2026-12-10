// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ArchiveSection } from './archive.tsx';
import { mayArchive } from '../../engine/rights.ts';
import { tableSocket } from '../../api/socket.ts';
import type { RoomState, Sheet } from '@vtt/schema';

const sheet = {
  id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [], effects: [],
  archive: [
    { tag: 'luck', label: 'Удача', value: 4, why: 'removed', from: 1 },
    { tag: 'rank', label: 'Звание', value: 'капитан', why: 'retyped', from: 1 },
    { tag: 'secret', label: 'Тайна', value: 9, why: 'removed', from: 1, sees: 'none' },
  ],
} as unknown as Sheet;

describe('архив листа', () => {
  const calls: unknown[][] = [];
  const original = tableSocket.dropArchived.bind(tableSocket);
  beforeEach(() => { calls.length = 0; tableSocket.dropArchived = (...args: unknown[]) => { calls.push(args); }; });
  afterEach(() => { cleanup(); tableSocket.dropArchived = original; });

  it('записи со значением и причиной словами; скрытая никому не видна; «убрать» зовёт сообщение с тегом, тег не виден', () => {
    render(<ArchiveSection roomId="к" sheet={sheet} may />);
    expect(screen.getByText('Архив')).toBeTruthy();
    expect(screen.getByText('Удача')).toBeTruthy();
    expect(screen.getByText('капитан')).toBeTruthy();
    expect(screen.getByText('поля больше нет')).toBeTruthy();
    expect(screen.getByText('поле сменило тип')).toBeTruthy();
    expect(screen.queryByText('Тайна')).toBeNull();
    fireEvent.click(screen.getAllByText('убрать')[0]!);
    expect(calls).toEqual([['к', 'а', 'luck']]);
    expect(document.body.textContent).not.toMatch(/luck|rank|secret/);
  });

  it('без права кнопок нет; без записей раздела нет', () => {
    render(<ArchiveSection roomId="к" sheet={sheet} may={false} />);
    expect(screen.getByText('Удача')).toBeTruthy();
    expect(screen.queryByText('убрать')).toBeNull();
    cleanup();
    const view = render(<ArchiveSection roomId="к" sheet={{ ...sheet, archive: [sheet.archive![2]!] } as Sheet} may />);
    expect(view.container.textContent).toBe('');
    cleanup();
    const none = render(<ArchiveSection roomId="к" sheet={{ ...sheet, archive: undefined } as Sheet} may />);
    expect(none.container.textContent).toBe('');
  });

  it('право убрать — у владельца листа и ведущего, не у чужого игрока', () => {
    const room = {
      id: 'к', title: 'Стол', system: { id: 'x', name: 'x', tables: {}, effects: {} }, sheets: [sheet],
      members: [{ userId: 'g', name: 'В', role: 'gm' }, { userId: 'u', name: 'И', role: 'player', sheetId: 'а' }, { userId: 'v', name: 'Д', role: 'player' }],
    } as unknown as RoomState;
    expect(mayArchive(room, 'g', 'а')).toBe(true);
    expect(mayArchive(room, 'u', 'а')).toBe(true);
    expect(mayArchive(room, 'v', 'а')).toBe(false);
  });
});
