// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { RulesTab } from './rules-tab.tsx';
import { pickFor } from '../problems.ts';
import { useWorld, emptySystem } from '../../../store/world.ts';

describe('вкладка «Правила»: раздел из «Проблем»', () => {
  beforeEach(() => { useWorld.setState(state => ({ ...state, system: emptySystem(), compendium: { records: [] }, activeRulesSection: null })); });
  afterEach(cleanup);

  it('находка раздела «Стол» открывает «Стол», а не «Таблицы»', () => {
    useWorld.getState().pick(pickFor({ tab: 'rules', section: 'desk' }));
    render(<MemoryRouter><RulesTab /></MemoryRouter>);
    expect(screen.getByLabelText('Строгость платы')).toBeTruthy();
  });
});
