// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, within, fireEvent } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { useWorld } from '../../../store/world.ts';
import { RulesTab } from './rules-tab.tsx';

const world = SAMPLE_WORLDS.find(one => one.system.name.includes('Киберпанк'))!;
const formKey = Object.entries(world.system.tableForms ?? {}).find(([, form]) => form.label === 'Сложность по дистанции')![0];

describe('набор «Сложность по дистанции»: «Как набор читают»', () => {
  afterEach(cleanup);

  it('показывает цепочку с «Тяжёлый пистолет» и подсвечивает строку, которую возьмёт шаг', () => {
    Element.prototype.scrollIntoView = () => {};
    useWorld.setState(state => ({ ...state, system: structuredClone(world.system), compendium: structuredClone(world.compendium), activeTableId: formKey }));
    render(<RulesTab />);
    const block = document.getElementById(`form|${formKey}`)!;
    fireEvent.click(within(block).getByRole('tab', { name: 'Пистолет' }));
    const panel = block.querySelector('.form-reading') as HTMLElement;
    expect(panel).toBeTruthy();
    expect(within(panel).getByText('Как набор читают')).toBeTruthy();
    expect(panel.textContent).toContain('Тяжёлый пистолет');
    expect(panel.querySelectorAll('.form-reading__point').length).toBeGreaterThanOrEqual(2);
    expect(block.querySelectorAll('.row-line--marked').length).toBe(1);
  });
});
