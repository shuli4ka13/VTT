// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { LooksEditor } from './looks-edit.tsx';
import { tableSocket } from '../../api/socket.ts';
import type { Sheet } from '@vtt/schema';

const sheet = { id: 'а', systemId: 'x', name: 'Арвен', values: {}, has: [], effects: [] } as unknown as Sheet;

describe('правка обликов', () => {
  const calls: unknown[][] = [];
  const original = tableSocket.setLooks.bind(tableSocket);
  beforeEach(() => { calls.length = 0; tableSocket.setLooks = (...args: unknown[]) => { calls.push(args); }; });
  afterEach(() => { cleanup(); tableSocket.setLooks = original; });

  const fill = (label: string, token: string) => {
    fireEvent.click(screen.getByText('+ облик'));
    const rows = document.querySelectorAll('.looks-row');
    const row = rows[rows.length - 1]!;
    const [name, tok] = row.querySelectorAll('input');
    fireEvent.change(name!, { target: { value: label } });
    fireEvent.change(tok!, { target: { value: token } });
  };

  it('кривая ссылка — кнопка выключена и видна причина', () => {
    render(<LooksEditor roomId="к" sheet={sheet} />);
    fill('В плаще', 'не ссылка');
    expect((screen.getByText('Сохранить облики') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('не ссылка');
  });

  it('сохранение уходит одним сообщением с латинскими ключами, которых нет на экране', () => {
    render(<LooksEditor roomId="к" sheet={sheet} />);
    fill('В плаще', 'https://img.test/a.png');
    fill('В плаще', 'https://img.test/b.png');
    fireEvent.click(screen.getByText('Сохранить облики'));
    expect(calls).toEqual([['к', 'а', [
      { id: 'v_plasche', label: 'В плаще', token: 'https://img.test/a.png' },
      { id: 'v_plasche_2', label: 'В плаще', token: 'https://img.test/b.png' },
    ], 'v_plasche']]);
    expect(document.body.textContent).not.toContain('v_plasche');
  });

  it('убрать все — уходит пустой список', () => {
    const had = { ...sheet, looks: [{ id: 'bez', label: 'А', token: 'https://img.test/a.png' }] } as Sheet;
    render(<LooksEditor roomId="к" sheet={had} />);
    fireEvent.click(screen.getByText('убрать'));
    fireEvent.click(screen.getByText('Сохранить облики'));
    expect(calls).toEqual([['к', 'а', [], undefined]]);
  });
});

describe('правка обликов: подсказка про здоровье', () => {
  afterEach(cleanup);
  const had = { ...sheet, looks: [{ id: 'a', label: 'Обычный' }, { id: 'w', label: 'Раненый' }] } as Sheet;
  it('когда облик выбран по здоровью, редактор говорит об этом', () => {
    render(<LooksEditor roomId="к" sheet={had} byHealth="Раненый" />);
    expect(screen.getByText('Сейчас показан облик «Раненый» — по здоровью')).toBeTruthy();
  });
  it('без сводки подсказки нет', () => {
    render(<LooksEditor roomId="к" sheet={had} />);
    expect(screen.queryByText(/по здоровью/)).toBeNull();
  });
});
