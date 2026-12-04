// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { RulesTab } from './rules-tab.tsx';
import { pickFor } from '../problems.ts';
import { useWorld, emptySystem } from '../../../store/world.ts';
import type { System } from '@vtt/schema';

describe('вкладка «Правила»: раздел из «Проблем»', () => {
  beforeEach(() => { localStorage.setItem('vtt.fold.left.Разделы правил', '0'); useWorld.setState(state => ({ ...state, system: emptySystem(), compendium: { records: [] }, activeRulesSection: null })); });
  afterEach(cleanup);

  it('находка раздела «Стол» открывает «Стол», а не «Таблицы»', () => {
    useWorld.getState().pick(pickFor({ tab: 'rules', section: 'desk' }));
    render(<MemoryRouter><RulesTab /></MemoryRouter>);
    expect(screen.getByLabelText('Строгость платы')).toBeTruthy();
  });

  it('пункта «Здоровье» в списке нет; «Стол» показывает здоровье и умолчания', () => {
    useWorld.getState().pick({ activeRulesSection: 'desk' });
    render(<MemoryRouter><RulesTab /></MemoryRouter>);
    expect([...document.querySelectorAll('.list__item')].some(el => el.textContent?.startsWith('Здоровье'))).toBe(false);
    expect(screen.getByText('+ здоровье')).toBeTruthy();
    expect(screen.getByLabelText('Строгость платы')).toBeTruthy();
  });

  it('находка о здоровье ведёт в «Стол»', () => {
    useWorld.getState().pick(pickFor({ tab: 'rules', section: 'vitals' }));
    expect(useWorld.getState().activeRulesSection).toBe('desk');
  });

  it('счётчик «Стола» считает здоровье, счётчик «Боя» — сетку поля', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...emptySystem(), health: { value: 'hp', max: 'hp' }, tableRules: { payment: 'strict' }, grid: { step: 5 } } as unknown as System,
    }));
    render(<MemoryRouter><RulesTab /></MemoryRouter>);
    const meta = (name: string) => [...document.querySelectorAll('.list__item')].find(el => el.textContent?.includes(name))?.textContent ?? '';
    expect(meta('Стол')).toContain('записей: 2');
    expect(meta('Бой')).toContain('записей: 1');
  });
});
