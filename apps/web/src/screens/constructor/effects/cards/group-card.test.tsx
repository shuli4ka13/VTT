// @vitest-environment jsdom
import { within as cards, comboOptions, pickCombo } from '../../../../testing/cards.ts';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { GroupCard } from './group-card.tsx';
import { openAll } from '../../../../testing/render-open.tsx';
import { groupSteps } from '../../cards.ts';
import { factsOf } from '../../slots.tsx';
import type { System, Effect, Step } from '@vtt/schema';

const system = {
  tables: { лист: { shape: 'single', columns: [{ key: 'armor', label: 'Класс брони', kind: 'number', default: 10 }] } },
  constants: { lead: { label: 'Ведущая кость', kind: 'die', dice: [{ sides: 20 }] } }, effects: {},
} as unknown as System;
const effect = { params: [] } as unknown as Effect;

const sheets = new Map([['цель', 'цель'], ['действующий', 'Кто действует']]);

const attackSteps = () => [
  { id: 'hit_бросок', type: 'roll', die: 'lead', by: { expr: '@действующий' } },
  { id: 'hit', type: 'check', successWhen: 'atLeast', value: { expr: '@hit_бросок' }, versus: { expr: '10' } },
  { id: 'n', type: 'roll' },
  { type: 'apply', target: { expr: '@цель.armor' }, direction: 'subtract', value: { expr: '@n' } },
] as unknown as Step[];

describe('GroupCard', () => {
  it('бросающий пишется в бросок: список — листы и «никто», кость остаётся', () => {
    const steps = attackSteps();
    const group = groupSteps(steps)[0]!;
    expect(group.kind).toBe('roll');
    const draft = structuredClone(steps[0]!) as any;
    render(<GroupCard group={group} position={1} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(at, change) => { expect(at).toBe(0); change(draft); }} onDelete={() => {}} />);
    const chip = cards().field('Кто бросает').querySelector<HTMLInputElement>('[role="combobox"]')!;
    expect(chip.value).toBe('Кто действует');
    expect(comboOptions(chip).map(o => o.value)).toEqual(['@цель', '@действующий', '']);
    cards().select('Кто бросает', '@цель');
    expect(draft.type).toBe('roll');
    expect(draft.by).toEqual({ expr: '@цель' });
    expect(draft.die).toEqual('lead');
  });

  it('проверка — три поля в одной строке: что проверяем, знак, с чем; пара с броском не склеена', () => {
    const groups = groupSteps(attackSteps());
    expect(groups.map(g => g.kind)).toEqual(['roll', 'check', 'change']);
    render(<GroupCard group={groups[1]!} position={2} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
    const line = document.body;
    for (const label of ['Что проверяем', 'Знак', 'С чем']) expect(line.querySelector(`[data-field="${label}"]`), label).toBeTruthy();
    expect(cards().field('Знак').querySelector('[aria-pressed="true"]')!.textContent).toContain('не меньше');
    expect(document.body.textContent).not.toContain('Кто бросает');
    expect(document.body.textContent).not.toContain('Против кого');
  });

  it('три поля проверки пишут каждое своё: «Что проверяем» — value, «Знак» — successWhen (умолчание снимает ключ), «С чем» — versus', () => {
    const check = { id: 'hit', type: 'check', successWhen: 'over', value: { expr: '@hit_бросок' }, versus: { expr: '10' } } as Record<string, any>;
    const group = groupSteps([check as unknown as Step])[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(check as never)} onDelete={() => {}} />);
    cards().select('Знак', 'notOver');
    expect(check.successWhen).toBe('notOver');
    cards().formula('С чем', '@цель.armor');
    expect(check.versus).toEqual({ expr: '@цель.armor' });
    cards().formula('Что проверяем', '@другой');
    expect(check.value).toEqual({ expr: '@другой' });
  });

  it('знак по умолчанию («не меньше») не пишется в данные: ключ снимается', () => {
    const check = { id: 'hit', type: 'check', successWhen: 'over', value: { expr: '@hit_бросок' }, versus: { expr: '10' } } as Record<string, any>;
    const group = groupSteps([check as unknown as Step])[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(check as never)} onDelete={() => {}} />);
    cards().select('Знак', 'atLeast');
    expect(check).not.toHaveProperty('successWhen');
  });

  it('правка бросающего убирает старое «против кого» у броска', () => {
    const steps = attackSteps();
    (steps[0] as any).against = { expr: '@цель' };
    const group = groupSteps(steps)[0]!;
    const draft = structuredClone(steps[0]!) as any;
    render(<GroupCard group={group} position={1} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(draft)} onDelete={() => {}} />);
    cards().select('Кто бросает', '@цель');
    expect(draft.by).toEqual({ expr: '@цель' });
    expect(draft).not.toHaveProperty('against');
  });

  it('выражение ложится в «применить», а кость — в величину под своим именем', () => {
    const steps = [
      { id: 'n', type: 'roll' },
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'set', value: { expr: '@n' } },
    ] as unknown as Step[];
    const group = groupSteps(steps)[0]!;
    const amount = steps[0] as any;
    const apply = steps[1] as any;
    render(<GroupCard group={group} position={2} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null}
      edit={(at, change) => change((at === 0 ? amount : apply) as never)}
      onDelete={() => {}} />);

    const line = screen.getByText('Сколько').closest('.field')!;
    const value = [...line.querySelectorAll('.chips__text')].at(-1) as HTMLInputElement;
    fireEvent.change(value, { target: { value: ' + 1d8' } });
    fireEvent.keyDown(value, { key: 'Enter' });

    expect(amount.die).toEqual({ expr: '"1d8"' });

    expect(apply.value).toEqual({ expr: '@n' });
    expect(apply.direction).toBe('set');
  });

  it('завести число некому — набранная кость не теряется молча', () => {
    const steps = [
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'set' },
    ] as unknown as Step[];
    const group = groupSteps(steps)[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);

    const line = screen.getByText('Сколько').closest('.field')!;
    const value = [...line.querySelectorAll('.chips__text')].at(-1) as HTMLInputElement;
    fireEvent.change(value, { target: { value: '1d8' } });
    fireEvent.keyDown(value, { key: 'Enter' });
    expect(screen.getByText(/кость бросает отдельный шаг/)).toBeTruthy();
  });

  it('в тонкостях изменения нет ни «не ниже», ни «не выше»', () => {
    const steps = attackSteps();
    const group = groupSteps(steps)[2]!;
    expect(group.kind).toBe('change');
    render(<GroupCard group={group} position={2} system={system} effect={effect} steps={effect.steps ?? []}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
    expect(screen.queryByText('не ниже')).toBeNull();
    expect(screen.queryByText('не выше')).toBeNull();
  });

  it('оборванная строка «станет» получает приговор, данные не тронуты', () => {
    const steps = [
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'set', value: { expr: '@цель.armor' } },
    ] as unknown as Step[];
    const group = groupSteps(steps)[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null}
      edit={(_, change) => change(steps[0]!)} onDelete={() => {}} />);

    const line = screen.getByText('Сколько').closest('.field')!;
    const value = [...line.querySelectorAll('.chips__text')].at(-1) as HTMLInputElement;
    fireEvent.change(value, { target: { value: ' + ' } });
    fireEvent.keyDown(value, { key: 'Enter' });

    expect((steps[0] as any).value).toEqual({ expr: '@цель.armor' }, 'мусор не записан');
    expect(screen.getByText(/оборвано/)).toBeTruthy();
  });

});

describe('GroupCard: условие и ход — не у шага', () => {
  const hit = { id: 'hit', type: 'check', value: { expr: '4' }, versus: { expr: '2' }, successWhen: 'over' };
  const earlier = [{ id: 'hit', type: 'check', title: 'Проверка', ...factsOf(system, [], hit, [hit]) }];

  it('у изменения нет «Только если» и «в «Если»»: условие ставит блок «Если»', () => {
    const steps = [{ type: 'apply', direction: 'subtract', value: { expr: '4' } }] as unknown as Step[];
    const group = groupSteps(steps)[0]!;
    render(<GroupCard group={group} position={2} system={system} effect={effect} steps={effect.steps ?? []}
      earlier={earlier} problem={null} edit={() => {}} onDelete={() => {}} />);
    expect(screen.queryByText('Только если')).toBeNull();
    expect([...document.querySelectorAll<HTMLElement>('[role="combobox"]')].some(el => comboOptions(el).some(o => o.value === 'hit.success'))).toBe(false);
    expect(cards().has('в «Если»')).toBe(false);
  });

  it('у проверки нет «Шаги ниже идут при» и «Что сказать при остановке»; границы на кости — новыми словами', () => {
    const steps = attackSteps();
    const group = groupSteps(steps)[1]!;
    render(<GroupCard group={group} position={2} system={system} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[{ id: 'hit_бросок', type: 'roll', title: 'Бросок' }]} problem={null} edit={() => {}} onDelete={() => {}} />);
    openAll();
    const text = document.body.textContent ?? '';
    for (const gone of ['Шаги ниже идут при', 'Что сказать при остановке', 'Только если', 'Всегда успех, если', 'Всегда провал, если на кости', 'Степени успеха']) expect(text).not.toContain(gone);
    expect(screen.queryByPlaceholderText('например: не хватает ячейки')).toBeNull();
    for (const label of ['Что', 'Успех, если на кости не меньше', 'Провал, если на кости не больше']) expect(cards().field(label)).toBeTruthy();
  });
});

describe('GroupCard: изменение как вызов', () => {
  const eventful = {
    ...system,
    effects: { ...system.effects, damage: { label: 'Урон', params: [{ key: 'amount', label: 'Сколько', kind: 'number', role: 'amount' }], steps: [] } },
  } as unknown as System;

  it('где есть вызываемый эффект, у изменения появляется третий режим, переводящий шаг в emit', () => {
    const steps = [
      { id: 'n', type: 'roll' },
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'subtract', value: { expr: '@n' } },
    ] as unknown as Step[];
    const group = groupSteps(steps)[0]!;
    const apply = steps[1] as any;
    render(<GroupCard group={group} position={1} system={eventful} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(at, change) => change((at === 1 ? apply : steps[0]) as never)}
      onDelete={() => {}} />);
    fireEvent.click(screen.getByText('сменить вид шага'));
    fireEvent.click(screen.getByText('вызов'));
    expect(apply.type).toBe('emit');
    expect(apply.effect).toBe('damage');
    expect(apply.args).toEqual({ amount: { expr: '@n' } });
  });

  it('счёт и вызов — два шага, у вызова видно, что уходит', () => {
    const steps = [
      { id: 'n', type: 'roll' },
      { type: 'emit', effect: 'damage', args: { amount: { expr: '@n' } } },
    ] as unknown as Step[];
    const cards = groupSteps(steps);
    expect(cards.map(c => c.kind), 'число больше не прячется внутри вызова').toEqual(['number', 'change']);

    render(<GroupCard group={cards[1]!} position={2} system={eventful} effect={effect} steps={effect.steps ?? []}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
    expect(screen.getByText('Какой эффект')).toBeTruthy();
    expect(screen.getByText('Сколько')).toBeTruthy();
    expect(screen.queryByText('метки')).toBeNull();
  });

  it('вызов → состояние: вызванный эффект-кнопка не остаётся «состоянием» и не тащит свои входы, и наоборот', () => {
    const both = {
      ...eventful,
      effects: { ...eventful.effects, prone: { label: 'Лежит', activation: 'passive', params: [{ key: 'by', label: 'Кто сбил', kind: 'sheet' }], steps: [] } },
    } as unknown as System;
    const emit = { type: 'emit', effect: 'damage', args: { amount: { expr: '5' } } } as any;
    const first = render(<GroupCard group={groupSteps([emit])[0]!} position={1} system={both} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(emit)} onDelete={() => {}} />);
    fireEvent.click(screen.getByText('сменить вид шага'));
    fireEvent.click(screen.getByText('состояние'));
    expect(emit.type).toBe('status');
    expect(emit.effect).toBeUndefined();
    expect(emit.args).toBeUndefined();
    first.unmount();

    const status = { type: 'status', effect: 'prone', to: { expr: '@цель' }, args: { by: { expr: '@действующий' } } } as any;
    render(<GroupCard group={groupSteps([status])[0]!} position={1} system={both} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(status)} onDelete={() => {}} />);
    fireEvent.click(screen.getByText('сменить вид шага'));
    fireEvent.click(screen.getByText('вызов'));
    expect(status.type).toBe('emit');
    expect(status.effect).toBe('damage');
    expect(status.args).toBeUndefined();
  });

  it('у состояния с эффектом-кнопкой нет полей «Запомнит» — это входы кнопки, а не состояния', () => {
    const step = { type: 'status', effect: 'damage', to: { expr: '@цель' } } as unknown as Step;
    render(<GroupCard group={groupSteps([step])[0]!} position={1} system={eventful} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
    expect(screen.queryByText(/Запомнит/)).toBeNull();
  });

  describe('«Наложить» со своим эффектом: входы как у «Вызвать»', () => {
    const withStates = {
      ...eventful,
      effects: {
        ...eventful.effects,
        blinded: {
          label: 'Ослеплён', activation: 'passive',
          params: [
            { key: 'запомнено', label: 'Запомненное число', kind: 'number' },
            { key: 'кто', label: 'Кто наложил', kind: 'sheet', role: 'actor' },
            { key: 'на_ком', label: 'На ком', kind: 'sheet', role: 'target' },
            { key: 'срок', label: 'Срок', kind: 'number', default: 1 },
          ],
          steps: [],
        },
        calm: { label: 'Спокоен', activation: 'passive', steps: [] },
      },
    } as unknown as System;
    const caller = { params: [{ key: 'действующий', label: 'Кто действует', kind: 'sheet' }] } as unknown as Effect;
    const shown = (step: Record<string, unknown>) => {
      render(<GroupCard group={groupSteps([step as unknown as Step])[0]!} position={1} system={withStates} effect={caller} steps={caller.steps ?? []} sheets={sheets}
        earlier={[]} problem={null} edit={(_, change) => change(step as never)} onDelete={() => {}} />);
    };

    it('у «Наложить «Ослеплён»» видна таблица входов, а подписей «сам: …» нет', () => {
      shown({ type: 'status', effect: 'blinded', to: { expr: '@цель' } });
      expect(cards().args()).toEqual(['Запомненное число', 'Кто наложил', 'На ком', 'Срок']);
      expect(cards().arg('Кто наложил').textContent).not.toContain('сам:');
      expect(cards().arg('На ком').textContent).not.toContain('сам:');
      expect(cards().arg('Запомненное число').textContent).toContain('не передано');
      expect(cards().arg('Срок').textContent).toContain('как у эффекта: 1');
      expect(screen.queryByText(/ещё/)).toBeNull();
    });

    it('выбор состояния сразу пишет в args явные формулы, ничего не подставляется молча', () => {
      const step = { type: 'status', to: { expr: '@цель' } } as any;
      shown(step);
      pickCombo(screen.getByPlaceholderText('— какое состояние —'), 'blinded');
      expect(step.effect).toBe('blinded');
      expect(step.args).toEqual({ кто: { expr: '@действующий' }, на_ком: { expr: '@цель' } });
    });

    it('смена состояния оставляет вписанное руками, если такой вход есть и у нового', () => {
      const step = { type: 'status', effect: 'calm', to: { expr: '@цель' }, args: { запомнено: { expr: '7' }, лишнее: { expr: '1' } } } as any;
      shown(step);
      pickCombo(screen.getByDisplayValue('«Спокоен»'), 'blinded');
      expect(step.args).toEqual({ запомнено: { expr: '7' }, кто: { expr: '@действующий' }, на_ком: { expr: '@цель' } });
    });

    const valueOf = (name: string) => cards().arg(name).querySelector<HTMLElement>('.chips')?.getAttribute('data-value');

    it('правка в таблице пишет step.args', () => {
      const step = { type: 'status', effect: 'blinded', to: { expr: '@цель' } } as any;
      shown(step);
      cards().formula(cards().arg('Запомненное число'), '@действующий.spell_dc');
      expect(step.args).toEqual({ запомнено: { expr: '@действующий.spell_dc' } });
      cards().formula(cards().arg('Кто наложил'), '@действующий');
      expect(step.args).toEqual({ запомнено: { expr: '@действующий.spell_dc' }, кто: { expr: '@действующий' } });
    });

    it('пустая правка снимает ключ, а последний снятый ключ убирает и сам args', () => {
      const step = { type: 'status', effect: 'blinded', to: { expr: '@цель' }, args: { запомнено: { expr: '5' }, кто: { expr: '@действующий' } } } as any;
      shown(step);
      cards().formula(cards().arg('Запомненное число'), '');
      expect(step.args).toEqual({ кто: { expr: '@действующий' } });
      cards().formula(cards().arg('Кто наложил'), '');
      expect(step.args).toBeUndefined();
    });

    it('значения из step.args стоят в таблице; выбора эффекта в таблице нет — он выше, в «Какое»', () => {
      shown({ type: 'status', effect: 'blinded', to: { expr: '@цель' }, args: { запомнено: { expr: '@действующий.spell_dc' } } });
      expect(valueOf('Запомненное число')).toBe('@действующий.spell_dc');
      expect(cards().arg('Запомненное число').textContent).not.toContain('не заполнено');
      expect(screen.queryByText('Какой эффект')).toBeNull();
      expect(cards().field('Какое')).toBeTruthy();
    });

    it('эффект из входа или клетки записи — таблицы нет: входы заранее неизвестны, остаются поля «Запомнит»', () => {
      shown({ type: 'status', effect: { expr: '@status' }, to: { expr: '@цель' } });
      expect(cards().args()).toEqual([]);
      expect(screen.getByText('Запомнит: Запомненное число')).toBeTruthy();
    });

    it('«Снять» входов не показывает, эффект без входов — тоже', () => {
      shown({ type: 'status', mode: 'remove', effect: 'blinded', to: { expr: '@цель' } });
      expect(cards().args()).toEqual([]);
      document.body.innerHTML = '';
      shown({ type: 'status', effect: 'calm', to: { expr: '@цель' } });
      expect(cards().args()).toEqual([]);
      expect(document.querySelector('.call-row')).toBeNull();
    });
  });

  it('без вызываемых эффектов режима «вызов» нет', () => {
    const group = groupSteps(attackSteps())[2]!;
    expect(group.kind).toBe('change');
    render(<GroupCard group={group} position={2} system={system} effect={effect} steps={effect.steps ?? []}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
    expect(screen.queryByText('вызов')).toBeNull();
  });
});

describe('GroupCard: величина из записи', () => {
  const steps = () => [
    { id: 'n', type: 'roll', die: { expr: '@кость_урона' } },
    { type: 'apply', target: { expr: '@цель.armor' }, direction: 'subtract', value: { expr: '@n' } },
  ] as unknown as Step[];
  const withParam = { params: [{ key: 'кость_урона', label: 'Кость урона', kind: 'dice' }] } as unknown as Effect;

  it('направление — отдельный выбор, в формуле только величина', () => {
    const group = groupSteps(steps())[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={withParam} steps={withParam.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);

    expect(screen.getByRole('button', { name: 'отнять' }).getAttribute('aria-pressed')).toBe('true');
    const line = screen.getByText('Сколько').closest('.field')!;
    expect(line.textContent).toContain('Кость урона');
    expect(line.textContent).not.toContain('Класс брони');
    expect(line.textContent).not.toContain('@n');
  });

  it('правка выражения кладёт его в «применить» и не трогает величину', () => {
    const list = steps();
    const amount = list[0] as Record<string, any>;
    const apply = list[1] as Record<string, any>;
    const group = groupSteps(list)[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={withParam} steps={withParam.steps ?? []} sheets={sheets}
      earlier={[]} problem={null}
      edit={(at, change) => change((at === 0 ? amount : apply) as never)} onDelete={() => {}} />);

    const line = screen.getByText('Сколько').closest('.field')!;
    const tail = [...line.querySelectorAll('.chips__text')].at(-1) as HTMLInputElement;
    fireEvent.change(tail, { target: { value: ' - 2' } });
    fireEvent.keyDown(tail, { key: 'Enter' });

    expect(apply.value).toEqual({ expr: '@n - 2' });
    expect(apply.direction).toBe('subtract');
    expect(amount.die).toEqual({ expr: '@кость_урона' }, 'величина осталась своей');
  });
});

describe('GroupCard: присланное число по слагаемым', () => {
  const steps = () => [
    { id: 'n', type: 'roll', die: { expr: '@кость_урона' }, bonus: { expr: '@armor' } },
    { type: 'apply', target: { expr: '@цель.armor' }, direction: 'subtract', value: { expr: '@n' } },
  ] as unknown as Step[];
  const withParam = { params: [{ key: 'кость_урона', label: 'Кость урона', kind: 'dice' }] } as unknown as Effect;

  it('кость и прибавка стоят разными фишками', () => {
    const group = groupSteps(steps())[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={withParam} steps={withParam.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);

    const line = screen.getByText('Сколько').closest('.field')!;
    const sent = [...line.querySelectorAll('.chips__chip--sent')];
    expect(sent).toHaveLength(2);
    expect(sent[0]!.textContent).toContain('Кость урона');
    expect(sent[1]!.textContent).toContain('Класс брони');

    expect(sent.every(c => c.textContent?.includes('расчёт'))).toBe(true);
  });

  it('крестик убирает ровно своё слагаемое', () => {
    const list = steps();
    const amount = list[0] as Record<string, any>;
    const group = groupSteps(list)[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={withParam} steps={withParam.steps ?? []} sheets={sheets}
      earlier={[]} problem={null}
      edit={(at, change) => { if (at === 0) change(amount as never); }} onDelete={() => {}} />);

    const line = screen.getByText('Сколько').closest('.field')!;
    const [diceX] = [...line.querySelectorAll('.chips__chip--sent .chips__x')];
    fireEvent.mouseDown(diceX!);

    expect(amount.die).toBeUndefined();
    expect(amount.bonus).toEqual({ expr: '@armor' }, 'прибавка не тронута');
  });
});

describe('GroupCard: изменение само заводит число', () => {
  const lone = () => [
    { type: 'apply', target: { expr: '@цель.armor' }, direction: 'set' },
  ] as unknown as Step[];

  const mount = (steps: Step[], effectOf: Effect = effect) => {
    const group = groupSteps(steps)[0]!;
    render(<GroupCard group={group} position={1} system={system} effect={effectOf} steps={effectOf.steps ?? []} sheets={sheets}
      earlier={[]} problem={null}
      edit={(at, change) => change(steps[group.indices[at] ?? group.indices[0]!]!)}
      withNumber={change => {
        const applyAt = group.indices[group.indices.length - 1]!;
        let amountAt = group.amount ? group.indices[0]! : -1;
        if (amountAt < 0) {
          steps.splice(applyAt, 0, { id: 'n', type: 'roll' } as never);
          amountAt = applyAt;
        }
        change(steps[amountAt]!, steps[amountAt + 1]!, String(steps[amountAt]!.id));
      }}
      onDelete={() => {}} />);
    const line = screen.getByText('Сколько').closest('.field')!;
    return { line, value: [...line.querySelectorAll('.chips__text')].at(-1) as HTMLInputElement };
  };

  it('набранная кость заводит число и оставляет в строке его имя', () => {
    const steps = lone();
    const { value } = mount(steps);
    fireEvent.change(value, { target: { value: '1d8' } });
    fireEvent.keyDown(value, { key: 'Enter' });

    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ type: 'roll', die: { expr: '"1d8"' } });
    expect((steps[1] as any).value).toEqual({ expr: '@n' });
  });

  it('«из записи» больше не проваливается в пустоту', () => {
    const steps = [
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'set', value: { expr: '@цель.armor - ' } },
    ] as unknown as Step[];
    const withParam = { params: [{ key: 'урон', label: 'Кость урона', kind: 'dice' }] } as unknown as Effect;
    const { value } = mount(steps, withParam);

    fireEvent.focus(value);
    fireEvent.change(value, { target: { value: ' - @' } });
    value.selectionStart = 4;
    fireEvent.keyUp(value, { key: '@' });
    fireEvent.mouseDown(screen.getByText('Кость урона'));

    expect(steps[0]).toMatchObject({ type: 'roll', die: { expr: '@урон' } });
    expect((steps[1] as any).value).toEqual({ expr: '@цель.armor - @n' });
  });

  it('у поля в формуле подписан лист, а не роль: значок только показывает, чьё поле', () => {
    const steps = [
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'set',
        value: { expr: '@цель.armor - @действующий.armor / 2' } },
    ] as unknown as Step[];
    const { line } = mount(steps);

    const badges = [...line.querySelectorAll('.chips__side--sheet')];
    expect(badges.map(b => b.textContent)).toEqual(['цель', 'Кто действует']);
    expect(line.querySelector('.chips__side--pick')).toBeNull();
    fireEvent.mouseDown(badges[1]!);
    const value = [...line.querySelectorAll('.chips__text')].at(-1) as HTMLInputElement;
    fireEvent.keyDown(value, { key: 'Enter' });

    expect((steps[0] as any).value).toEqual({ expr: '@цель.armor - @действующий.armor / 2' });
  });

  it('смена направления пишет только направление, величина остаётся', () => {
    const steps = [
      { type: 'apply', target: { expr: '@цель.armor' }, direction: 'subtract', value: { expr: '1' } },
    ] as unknown as Step[];
    mount(steps);
    fireEvent.click(screen.getByRole('button', { name: 'прибавить' }));
    expect((steps[0] as any).direction).toBe('add');
    expect((steps[0] as any).value).toEqual({ expr: '1' });
  });
});

describe('GroupCard: бросок', () => {
  it('смена «Что бросает» с кости на поле снимает кость, число костей и прибавку; бросающий — голова адреса', () => {
    const rolled = { ...system, rolls: { skill: { label: 'Навык', fields: [{ table: 'лист', column: 'armor' }] } } } as unknown as System;
    const roll = { id: 'r', type: 'roll', die: 'lead', count: { expr: '2' }, bonus: { expr: '1' }, by: { expr: '@действующий' } } as Record<string, any>;
    const group = groupSteps([roll as unknown as Step])[0]!;
    render(<GroupCard group={group} position={1} system={rolled} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(roll as never)} onDelete={() => {}} />);
    cards().select('Что бросает', 'field:armor');
    expect(roll).not.toHaveProperty('die');
    expect(roll).not.toHaveProperty('count');
    expect(roll).not.toHaveProperty('bonus');
    expect(roll).not.toHaveProperty('by');
    expect(roll.field).toEqual({ expr: '@действующий.armor' });
  });
});

describe('GroupCard: взять из таблицы', () => {
  it('шаг «таблица» — свой вид: правка числа не стирает таблицу', () => {
    const step = { id: 'dv', type: 'table', table: 'броски', value: { expr: '@distance' } } as Record<string, any>;
    const withTable = { ...system, tables: { ...(system.tables ?? {}), броски: { label: 'Броски', key: 'word', rows: [{ value: 'атака' }] } } } as typeof system;
    const group = groupSteps([step as unknown as Step])[0]!;
    expect(group.kind).toBe('table');
    render(<GroupCard group={group} position={1} system={withTable} effect={effect} steps={effect.steps ?? []} sheets={sheets}
      earlier={[]} problem={null} edit={(_, change) => change(step as never)} onDelete={() => {}} />);
    expect(screen.getByDisplayValue('Броски')).toBeTruthy();
    fireEvent.click(screen.getByText('бросить кость'));
    expect(step.table).toBe('броски');
    expect(step.value).toBeUndefined();
    expect(step.dice).toBeDefined();
  });
});

describe('GroupCard: проверка читает бросок', () => {
  const warned = (value: string) => {
    const effect = { label: 'Удар', params: [{ key: 'действующий', label: 'Кто действует', kind: 'sheet' }], steps: [
      { id: 'удар', type: 'roll', die: 'lead', by: { expr: '@действующий' } },
      { id: 'попал', type: 'check', value: { expr: value }, versus: { expr: '10' } },
    ] } as unknown as Effect;
    const groups = groupSteps(effect.steps!);
    const view = render(<GroupCard group={groups[1]!} position={2} system={system} effect={effect} steps={effect.steps ?? []} earlier={[{ id: 'удар', type: 'roll' }]} sheets={sheets} edit={() => {}} onDelete={() => {}} />);
    const text = view.container.textContent!;
    view.unmount();
    return text.includes('стоит внутри формулы');
  };

  it('итог броска целиком или его часть — без предупреждения; бросок в арифметике — с ним', () => {
    expect(warned('@удар')).toBe(false);
    expect(warned('@удар.margin')).toBe(false);
    expect(warned('@удар + 1')).toBe(true);
  });
});
