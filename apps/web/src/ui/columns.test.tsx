// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Columns, ListItem } from './layout.tsx';

const page = () => (
  <Columns
    left={{ head: 'Разделы', body: <span>список слева</span> }}
    main={{ body: <span>работа</span> }}
    right={{ head: 'Готовое', body: <span>палитра справа</span> }}
  />
);

describe('боковые панели сворачиваются', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { return; } });
  afterEach(() => { cleanup(); });

  it('изначально свёрнуты: узкая полоса с названием, работа на месте; развернул — всё видно; свернул — снова полоса', () => {
    render(page());
    expect(screen.queryByText('список слева')).toBeNull();
    expect(screen.queryByText('палитра справа')).toBeNull();
    expect(document.querySelector('.columns')!.className).toContain('columns--l-folded');
    fireEvent.click(screen.getByLabelText('развернуть «Разделы»'));
    expect(screen.getByText('список слева')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('свернуть «Разделы»'));
    expect(screen.queryByText('список слева')).toBeNull();
    expect(document.querySelector('.columns')!.className).toContain('columns--l-folded');
    expect(screen.getByText('Разделы')).toBeTruthy();
    expect(screen.getByText('работа')).toBeTruthy();
  });

  it('развёрнутая панель остаётся развёрнутой при следующем открытии экрана', () => {
    render(page());
    fireEvent.click(screen.getByLabelText('развернуть «Готовое»'));
    cleanup();
    render(page());
    expect(screen.getByText('палитра справа')).toBeTruthy();
    expect(document.querySelector('.columns')!.className).not.toContain('columns--r-folded');
  });
});

const phone = (on: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: on, media: query, addEventListener() {}, removeEventListener() {} }),
  });
};

describe('свёрнутая панель и телефон', () => {
  beforeEach(() => { try { localStorage.clear(); } catch { return; } });
  afterEach(() => { cleanup(); Reflect.deleteProperty(window, 'matchMedia'); });

  it('щелчок на подписи свёрнутой панели раскрывает её', () => {
    phone(false);
    render(page());
    fireEvent.click(screen.getByText('Разделы'));
    expect(screen.getByText('список слева')).toBeTruthy();
  });

  const listPage = () => (
    <Columns left={{ head: 'Список', body: <ListItem name="Первый" onClick={() => undefined} /> }} main={{ body: <span>работа</span> }} />
  );

  it('на телефоне список сворачивается после выбора', () => {
    phone(true);
    render(listPage());
    fireEvent.click(screen.getByText('Список'));
    fireEvent.click(screen.getByText('Первый'));
    expect(screen.queryByText('Первый')).toBeNull();
  });

  it('на широком экране список остаётся раскрытым после выбора', () => {
    phone(false);
    render(listPage());
    fireEvent.click(screen.getByText('Список'));
    fireEvent.click(screen.getByText('Первый'));
    expect(screen.getByText('Первый')).toBeTruthy();
  });
});
