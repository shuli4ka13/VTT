// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import type { LogEntry } from '@vtt/schema';
import ru from '../../i18n/ru/play.json';
import { ResultBody } from './result-card.tsx';

const base = { id: 'e', at: '2026-12-04T10:00:00Z', text: 'Арвен бьёт', lines: ['Арвен бьёт Мирру', 'расчёт', 'попал'] };
const roll = (extra: object) => ({
  kind: 'roll', title: 'Атака', dice: [{ value: 7 }, { value: 15 }], kept: 15, edits: [], adds: [], total: 20, parts: [], ...extra,
});
const show = (card: unknown, extra: object = {}) => render(<ResultBody entry={{ ...base, ...extra, card } as LogEntry} />);

describe('плашка итога: разбор броска', () => {
  afterEach(cleanup);

  it('ведущая кость одна, остальные приглушены', () => {
    const { container } = show({ rows: [roll({})] });
    const lead = container.querySelectorAll('.result__die--lead');
    expect(lead).toHaveLength(1);
    expect(lead[0]!.textContent).toBe('15');
    expect(lead[0]!.getAttribute('aria-label')).toBe(ru.sheet.solo.cardKept);
    expect(container.querySelectorAll('.result__die--dim')[0]!.getAttribute('aria-label')).toBeNull();
    const dim = container.querySelectorAll('.result__die--dim');
    expect(dim).toHaveLength(1);
    expect(dim[0]!.textContent).toBe('7');
  });

  it('без kept в расчёт идут все кости', () => {
    const { container } = show({ rows: [roll({ kept: undefined })] });
    expect(container.querySelectorAll('.result__die--lead, .result__die--dim')).toHaveLength(0);
    expect(container.querySelectorAll('.result__die')).toHaveLength(2);
  });

  it('прибавки и бонус строками со знаком, итог', () => {
    const { container } = show({ rows: [roll({
      adds: [{ label: 'Благословение', value: 3, dice: [{ sides: 4, value: 3 }] }, { label: 'Штраф', value: -2 }],
      bonus: { value: 5 }, total: 26,
    })] });
    const text = container.querySelector('.result__adds')!.textContent!;
    expect(text).toContain('Благословение+3 (3)');
    expect(text).toContain('Штраф−2');
    expect(text).toMatch(/\+5$/);
    expect(container.querySelector('.result__total')!.textContent).toBe('= 26');
  });

  it('ряд с успехами показывает «успехов: N» из словаря', () => {
    const { container } = show({ rows: [roll({ hits: 4 })] });
    expect(container.querySelector('.result__hits')!.textContent).toBe(ru.sheet.solo.cardHits.replace('{{n}}', '4'));
    expect(show({ rows: [roll({ hits: 0 })] }).container.querySelectorAll('.result__hits')).toHaveLength(1);
  });

  it('без успехов ряд не показывается', () => {
    const { container } = show({ rows: [roll({})] });
    expect(container.querySelector('.result__hits')).toBeNull();
  });

  it('бонус с подписью показывает подпись, без подписи — слово из словаря', () => {
    const labelled = show({ rows: [roll({ bonus: { value: 2, label: 'Мастерство' } })] }).container;
    expect(labelled.querySelector('.result__adds')!.textContent).toBe('Мастерство+2');
    cleanup();
    const bare = show({ rows: [roll({ bonus: { value: 2 } })] }).container;
    expect(bare.querySelector('.result__adds')!.textContent).toBe(`${ru.sheet.solo.cardBonus}+2`);
  });

  it('вердикт и «ушло» показаны текстом', () => {
    const { container } = show({ rows: [roll({ verdict: ' успех ', gone: ' ушло в сопротивление ' })] });
    const shown = Array.from(container.querySelectorAll('.result__verdict')).map(one => one.textContent);
    expect(shown).toEqual(['успех', 'ушло в сопротивление']);
  });

  it('правленая грань показывает было и стало', () => {
    const { container } = show({ rows: [roll({ dice: [{ value: 18, was: 3 }], kept: undefined })] });
    expect(container.querySelector('.result__die')!.textContent).toContain('3 → 18');
  });

  it('ряд «легло бы» показывает подпись и строки', () => {
    const { container } = show({ rows: [{ kind: 'landed', items: [{ label: 'Урон', amount: '8', details: ['огонь', 'уязвим'] }] }] });
    const landed = container.querySelector('.result__landed')!;
    expect(landed.children).toHaveLength(2);
    expect(landed.textContent).toContain('Урон 8');
    expect(landed.textContent).toContain('огонь · уязвим');
  });

  it('исход — ряд с пометкой исхода, а не последний: строка реакции после него остаётся обычной', () => {
    const { container } = show({ rows: [{ kind: 'text', text: 'расчёт' }, { kind: 'text', text: 'попал', outcome: true }, { kind: 'text', text: 'реакция' }] });
    expect(container.querySelector('.result__head')!.textContent).toBe('Арвен бьёт Мирру');
    expect(container.querySelector('.result__outcome')!.textContent).toBe('попал');
    expect(container.querySelectorAll('.result__outcome')).toHaveLength(1);
    expect(container.querySelectorAll('.result__line')).toHaveLength(2);
  });

  it('без разбора — прежние строки', () => {
    const { container } = show(undefined);
    expect(container.querySelector('.result__head')!.textContent).toBe('Арвен бьёт Мирру');
    expect(container.querySelector('.result__line')!.textContent).toBe('расчёт');
    expect(container.querySelector('.result__outcome')!.textContent).toBe('попал');
    expect(container.querySelector('.result__roll')).toBeNull();
  });
});
