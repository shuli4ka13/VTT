// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import type { RoomState } from '@vtt/schema';
import { Hanging } from './hanging.tsx';

const room = (solo: boolean, clock: unknown = null): RoomState => ({
  id: 'r', title: 'Стол', ...(solo ? { solo: true } : {}),
  system: { id: 'x', name: 'x', tables: {}, effects: {
    мин: { label: 'Щит', duration: { kind: 'minutes', max: 1 } },
    раунды: { label: 'Благословение', duration: { kind: 'rounds', max: 10 } },
    бой: { label: 'Ярость', duration: { kind: 'combat' } },
    вечный: { label: 'Метка' },
  } },
  compendium: { records: [] },
  sheets: [{ id: 'h', name: 'Герой', values: {}, effects: [{ effectId: 'мин' }, { effectId: 'раунды' }, { effectId: 'бой' }, { effectId: 'вечный' }] }],
  members: [], log: [], clock,
}) as unknown as RoomState;

const rows = (state: RoomState) => {
  const { container } = render(<Hanging room={state} sheet={state.sheets[0]!} />);
  return [...container.querySelectorAll('.hang__row')].map(row => row.textContent);
};

describe('«Висит сейчас» на листе без стола', () => {
  afterEach(() => cleanup());

  it('срок, объявленный эффектом, — подпись «по правилам», у эффекта без срока — «пока не снимут»', () => {
    const text = rows(room(true)).join('|');
    expect(text).toContain('по правилам: 1 минута');
    expect(text).toContain('по правилам: 10 раундов');
    expect(text).toContain('по правилам: до конца боя');
    expect(text).toContain('Меткапока не снимут');
  });

  it('за столом подписи нет: срок считает стол', () => {
    const text = rows(room(false)).join('|');
    expect(text).not.toContain('по правилам');
    expect(text).toContain('пока не снимут');
  });
});
