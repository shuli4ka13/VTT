// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { activeOf, useModules } from '../../store/modules.ts';
import { loadInto, manifestOf, roomWith } from '../../store/module-fixture.ts';
import { StateIcon } from '../../ui/state-icon.tsx';
import { tokenStyleOf } from './token-style.ts';

const art = manifestOf('ab/look', { 'token-style': [{ key: 'look', bar: { color: '#e0524d', height: 9 }, icons: { poison: 'p.png' } }] }, {}, ['p.png']);

describe('облик фишек: значки состояний и полосы здоровья стола — запасной вариант', () => {
  beforeEach(() => { cleanup(); useModules.setState({ loaded: {} }); });
  afterEach(cleanup);

  it('модуль облика не включён: ни рамки, ни своей полосы, ни картинок значков', () => {
    const room = roomWith({});
    const style = tokenStyleOf(activeOf(room, useModules.getState().loaded, 'u'), room, 's1');
    expect(style).toEqual({ frame: null, barColor: null, barHeight: null, icons: {} });
  });

  it('значок без картинки от модуля рисуется своим знаком или буквой названия', () => {
    const { container } = render(<><StateIcon icon="☠" label="Яд" size="token" art={undefined} /><StateIcon label="Лежит" size="token" /></>);
    expect(container.querySelector('img')).toBeNull();
    const marks = [...container.querySelectorAll('.state-icon')];
    expect(marks.map(one => one.textContent)).toEqual(['☠', 'Л']);
  });

  it('модуль включён: картинка только у состояния, которое он назвал, остальные — запасной вариант', () => {
    loadInto(art);
    const room = roomWith({ modules: [{ id: 'ab/look', version: '1.0.0', level: 'room' }] });
    const style = tokenStyleOf(activeOf(room, useModules.getState().loaded, 'u'), room, 's1');
    expect(style.barColor).toBe('#e0524d');
    expect(style.icons.poison).toMatch(/\/m\//u);
    expect(style.icons.prone).toBeUndefined();
  });
});
