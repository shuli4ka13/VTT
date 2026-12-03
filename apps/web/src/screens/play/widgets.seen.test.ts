import { describe, it, expect, vi } from 'vitest';
import type { Field } from '@vtt/engine';

vi.mock('../../store/modules.ts', () => ({
  currentActive: () => [],
  useActive: () => [],
  elementsOf: () => [{ active: { id: 'm' }, element: { field: 'fear', view: 'bar', seen: 'gm' } }],
  resolve: (_found: unknown, value: unknown) => value,
}));

const { hasWidget } = await import('./widgets.tsx');

describe('виджет модуля «видит ведущий»', () => {
  const field = { tag: 'fear' } as unknown as Field;

  it('игрок не теряет поле стола: виджета для него нет, значит поле остаётся в панели «Стол»', () => {
    expect(hasWidget(field, false)).toBe(false);
  });

  it('ведущему виджет показан, поле уходит из панели', () => {
    expect(hasWidget(field, true)).toBe(true);
  });

  it('собственный виджет поля уходит из панели у всех', () => {
    const own = { tag: 'fear', widget: { at: 'top' } } as unknown as Field;
    expect(hasWidget(own, false)).toBe(true);
  });
});
