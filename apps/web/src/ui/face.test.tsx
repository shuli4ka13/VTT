// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Face } from './face.tsx';
import type { Sheet } from '@vtt/schema';

const base = { id: 'а', systemId: 'x', name: 'Арвен Светлая', values: {}, has: [], effects: [] } as unknown as Sheet;
const looked = { ...base, looks: [{ id: 'bez', label: 'В плаще', token: 'https://img.test/a.png' }] } as Sheet;

describe('лицо листа', () => {
  afterEach(cleanup);

  it('с токеном — картинка с подписью облика', () => {
    render(<Face sheet={looked} />);
    const img = screen.getByAltText('В плаще') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('https://img.test/a.png');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer');
  });

  it('без обликов — инициалы', () => {
    const { container } = render(<Face sheet={base} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('АС');
  });

  it('картинка не загрузилась — инициалы', () => {
    const { container } = render(<Face sheet={looked} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('АС');
  });

  it('после ошибки новая ссылка облика снова показывает картинку', () => {
    const view = render(<Face sheet={looked} />);
    fireEvent.error(view.container.querySelector('img')!);
    const next = { ...base, looks: [{ id: 'bez', label: 'В плаще', token: 'https://img.test/b.png' }] } as Sheet;
    view.rerender(<Face sheet={next} />);
    expect(view.container.querySelector('img')!.getAttribute('src')).toBe('https://img.test/b.png');
  });
});
