import { fireEvent, act } from '@testing-library/react';
import { openAll } from './render-open.tsx';

const CREATE = ['+ кнопкой', '+ висит'];
const BACK = '← Эффекты';
const ADD = '+ Эффект';

const MODE_WORDS: Record<string, string> = { must: 'обязательно', empty: 'можно пусто', value: 'по умолчанию', actor: 'спросить игрока', gm: 'спросить ведущего' };

const textOf = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

const ADD_END = '+ шаг в конец';

const MENU_PILLS: Record<string, string> = {
  '+ бросок': 'Бросок', '+ проверка': 'Проверка', '+ таблица': 'Таблица', '+ число': 'Число', '+ изменение': 'Изменение',
  '+ спросить': 'Спросить', '+ показать': 'Показать', '+ если': 'Если', '+ для каждого из списка': 'Для каждого', '+ стоп': 'Стоп',
};

const titleOfRow = (el: Element): string => {
  const own = el.querySelector('.step-row__title');
  if (!own) return textOf(el);
  const called = own.getAttribute('data-called');
  const text = textOf(own);
  return called ? text.replace(/^(\d+)(?: ·.*)?$/, `$1 · ${called}`) : text;
};

const ARROWS: Record<string, string> = { '↑': '↑ выше', '↓': '↓ ниже', 'Удалить': 'Удалить шаг' };

export function addStep(pill: string, root: ParentNode = document): void {
  const end = root.querySelector<HTMLElement>('.step-add-end__button');
  if (!end) throw new Error('нет «+ шаг в конец»');
  act(() => { fireEvent.click(end); });
  const item = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].find(el => textOf(el.querySelector('.step-plate') ?? el).toLowerCase() === pill.toLowerCase());
  if (!item) throw new Error(`в меню «+ шаг» нет «${pill}»; есть: ${[...document.querySelectorAll('.step-menu__item')].map(textOf).join(' | ')}`);
  act(() => { fireEvent.click(item); });
}

export function addCost(key: string, root: ParentNode = document): void {
  const divider = root.querySelector<HTMLElement>('.pay-divider');
  const gap = divider?.previousElementSibling?.querySelector<HTMLElement>('.step-gap__add');
  const opener = gap ?? root.querySelector<HTMLElement>('.step-add-end__button');
  if (!opener) throw new Error('нет «+ шаг» для платы');
  act(() => { fireEvent.click(opener); });
  if (!gap) {
    const pay = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].find(el => textOf(el.querySelector('.step-plate') ?? el) === 'Плата');
    if (!pay) throw new Error('в меню «+ шаг» нет «Плата»');
    act(() => { fireEvent.click(pay); });
  }
  const item = document.querySelector<HTMLElement>(`.step-menu__item[data-key="${key}"]`);
  if (!item) throw new Error(`в плате нет «${key}»; есть: ${[...document.querySelectorAll('.step-menu__item')].map(el => el.getAttribute('data-key')).join(' | ')}`);
  act(() => { fireEvent.click(item); });
  openAll();
}

export function within(root: ParentNode = document) {
  const buttons = () => [...root.querySelectorAll<HTMLElement>('button, [role="button"]')];

  const button = (text: string | RegExp): HTMLElement => {
    const found = buttons().find(b => (typeof text === 'string' ? textOf(b) === text : text.test(textOf(b))))
      ?? (typeof text === 'string' && ARROWS[text] ? buttons().find(b => textOf(b) === ARROWS[text]) : undefined);
    if (!found) throw new Error(`нет кнопки «${String(text)}»; есть: ${buttons().map(textOf).filter(Boolean).slice(-60).join(' | ')}`);
    return found;
  };

  const has = (text: string | RegExp): boolean => buttons().some(b => (typeof text === 'string' ? textOf(b) === text || textOf(b) === ARROWS[text] : text.test(textOf(b))));

  const addByMenu = (pill: string): void => {
    act(() => { fireEvent.click(button(ADD_END)); });
    const item = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].find(el => textOf(el.querySelector('.step-plate') ?? el).toLowerCase() === pill.toLowerCase());
    if (!item) throw new Error(`в меню «+ шаг» нет «${pill}»; есть: ${[...document.querySelectorAll('.step-menu__item')].map(textOf).join(' | ')}`);
    act(() => { fireEvent.click(item); });
    openAll();
  };

  const click = (text: string | RegExp): void => {
    if (typeof text === 'string' && has(ADD_END) && (MENU_PILLS[text] || (text.startsWith('+ ') && !has(text)))) { addByMenu(MENU_PILLS[text] ?? text.slice(2)); return; }
    if (!has(text)) {
      const more = [...root.querySelectorAll<HTMLElement>('.effect-head__toggle button')].find(b => textOf(b) === 'ещё');
      if (more) { act(() => { fireEvent.click(more); }); openAll(); }
    }
    if (!has(text) && typeof text === 'string' && CREATE.includes(text)) {
      if (has(BACK)) { act(() => { fireEvent.click(button(BACK)); }); openAll(); }
      if (has(ADD)) { act(() => { fireEvent.click(button(ADD)); }); openAll(); }
    }
    act(() => { fireEvent.click(button(text)); });
    openAll();
  };

  const openParam = (item: HTMLElement): HTMLElement | null => {
    const find = () => document.querySelector<HTMLElement>(`.param-form[data-param="${item.dataset.param}"]`);
    if (!find()) {
      act(() => { fireEvent.click(item.querySelector('.param-line')!); });
      openAll();
      const more = [...document.querySelectorAll<HTMLElement>('.popover button')].find(b => textOf(b) === 'Все настройки');
      if (more) { act(() => { fireEvent.click(more); }); openAll(); }
    }
    return find();
  };

  const lookup = (label: string, row: number): HTMLElement | null => {
    const named = root.querySelector<HTMLElement>(`[data-field="${label}"]`);
    if (named) return named;
    for (const grid of root.querySelectorAll<HTMLElement>('.sheet-grid')) {
      const children = [...grid.children] as HTMLElement[];
      const heads = children.filter(c => c.classList.contains('sheet-grid__head'));
      const at = heads.findIndex(h => textOf(h.querySelector('.sheet-grid__title') ?? h) === label);
      if (at < 0) continue;
      const found = children[heads.length * (row + 1) + at];
      if (found) return found;
    }
    const item = root.querySelectorAll<HTMLElement>('.param-item')[row];
    if (item && item.dataset.param === undefined) {
      if (!item.querySelector('.param-form')) {
        act(() => { fireEvent.click(item.querySelector('.param-line__sum')!); });
        openAll();
      }
      const find = () => [...item.querySelectorAll<HTMLElement>('.param-form .field')]
        .find(f => textOf(f.querySelector('.field__label') ?? f) === label) ?? null;
      let found = find();
      const more = [...item.querySelectorAll<HTMLElement>('.param-form button')].find(b => textOf(b) === 'ещё');
      if (!found && more) { act(() => { fireEvent.click(more); }); openAll(); found = find(); }
      if (found) return found;
    } else if (item) {
      const form = openParam(item);
      const found = form ? [...form.querySelectorAll<HTMLElement>('.field')]
        .find(f => textOf(f.querySelector('.field__label') ?? f) === label) ?? null : null;
      if (found) return found;
    }
    return null;
  };

  const cell = (label: string, row = 0): HTMLElement => {
    let found = lookup(label, row);
    if (!found) {
      const more = [...root.querySelectorAll<HTMLElement>('.effect-head__toggle button')].find(b => textOf(b) === 'ещё');
      if (more) { act(() => { fireEvent.click(more); }); openAll(); found = lookup(label, row); }
    }
    if (!found) throw new Error(`нет клетки «${label}» в строке ${row}`);
    return found;
  };

  const field = (label: string): HTMLElement => {
    const heads = [...root.querySelectorAll<HTMLElement>('.field__label')];
    const head = heads.find(h => textOf(h) === label || textOf(h).startsWith(`${label}·`));
    if (head) return head.closest('.field') as HTMLElement;
    try { return cell(label); } catch {
      const titles = [...root.querySelectorAll<HTMLElement>('.field__label, .sheet-grid__title')].map(textOf);
      throw new Error(`нет поля «${label}»; есть: ${titles.join(' | ')}`);
    }
  };

  const select = (label: string | HTMLElement, option: string): void => {
    const box = typeof label === 'string' ? field(label) : label;
    const cards = box.querySelector<HTMLElement>('.choice-cards');
    if (cards) {
      const word = MODE_WORDS[option] ?? option;
      const card = [...cards.querySelectorAll<HTMLElement>('.choice-card')].find(c => textOf(c.querySelector('.choice-card__title') ?? c) === word);
      if (!card) throw new Error(`в «${String(label)}» нет «${option}»`);
      act(() => { fireEvent.click(card); });
      openAll();
      return;
    }
    const el = box instanceof HTMLSelectElement ? box : box.querySelector('select');
    const combo = el ? null : box.matches('[role="combobox"]') ? box : box.querySelector<HTMLElement>('[role="combobox"]');
    const segments = [...box.querySelectorAll<HTMLElement>('.segmented__item')];
    if (combo) {
      const listed = () => comboOptions(combo).some(one => one.value === option || one.label === option);
      for (const item of segments) {
        if (listed()) break;
        act(() => { fireEvent.click(item); });
        openAll();
      }
      pickCombo(combo, option, String(label));
      openAll();
      return;
    }
    if (!el && segments.length) {
      const values = (box.querySelector<HTMLElement>('.seg-pick')?.dataset.values ?? '').split('|');
      const at = values.indexOf(option);
      const item = at >= 0 ? segments[at] : segments.find(one => textOf(one) === option);
      if (!item) throw new Error(`в «${String(label)}» нет «${option}»; есть: ${segments.map(textOf).join(' | ')}`);
      act(() => { fireEvent.click(item); });
      openAll();
      return;
    }
    if (!el) throw new Error(`в «${String(label)}» нет списка`);
    const found = [...el.options].find(o => o.value === option || textOf(o) === option);
    if (!found) throw new Error(`в списке «${String(label)}» нет «${option}»; есть: ${[...el.options].map(o => `${o.value}=${textOf(o)}`).join(' | ')}`);
    act(() => { fireEvent.change(el, { target: { value: found.value } }); });
    openAll();
  };

  const type = (label: string | HTMLElement, text: string): void => {
    const box = typeof label === 'string' ? field(label) : label;
    const input = (box instanceof HTMLInputElement ? box : box.querySelector('input:not([type="checkbox"]):not([role="combobox"]), textarea') ?? box.querySelector('input:not([type="checkbox"])')) as HTMLInputElement | null;
    if (!input) throw new Error(`в «${String(label)}» нет поля ввода`);
    act(() => {
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: text } });
      const chips = input.closest('.chips');
      if (chips) fireEvent.keyDown(chips, { key: 'Enter' });
      fireEvent.blur(input);
    });
    openAll();
  };

  const formula = (label: string | HTMLElement, text: string): void => {
    const box = typeof label === 'string' ? field(label) : label;
    const bound = box.classList.contains('bound') ? box : box.querySelector<HTMLElement>('.bound');
    if (bound && !bound.querySelector('.chips, .formula-words, .formula-field')) {
      const plain = bound.querySelector<HTMLInputElement>('input[type="number"]');
      if (plain && /^-?\d+(\.\d+)?$/.test(text.trim())) {
        act(() => { fireEvent.change(plain, { target: { value: text.trim() } }); });
        openAll();
        return;
      }
      const toFormula = bound.querySelector<HTMLButtonElement>('button');
      if (toFormula) { act(() => { fireEvent.click(toFormula); }); openAll(); }
    }
    const spoken = box.classList.contains('formula-words') ? box : box.querySelector<HTMLElement>('.formula-words');
    if (spoken) { act(() => { fireEvent.click(spoken); }); }
    const typed = box.querySelector<HTMLElement>('.typed-pick > .combo [role="combobox"]');
    if (typed && !box.querySelector('.chips')) {
      act(() => { fireEvent.focus(typed); });
      const menu = [...(typed.closest('.combo')!).querySelectorAll<HTMLElement>('.slot__option')];
      const hit = menu.find(o => o.dataset.value === text.trim());
      act(() => { fireEvent.blur(typed); });
      pickCombo(typed, hit ? text.trim() : ':formula', String(label));
      openAll();
      if (hit) return;
    }
    const byList = [...box.querySelectorAll('select')].find(el => [...el.options].some(o => o.value === ':formula'));
    if (byList && !box.querySelector('.chips')) { act(() => { fireEvent.change(byList, { target: { value: ':formula' } }); }); openAll(); }
    if (!box.querySelector('.chips') && !box.classList.contains('chips')) {
      const byCombo = [...box.querySelectorAll<HTMLElement>('[role="combobox"]')].find(el => comboOptions(el).some(o => o.value === ':formula'));
      if (byCombo) { pickCombo(byCombo, ':formula', String(label)); openAll(); }
    }
    const chips = box.classList.contains('chips') ? box : box.querySelector('.chips');
    if (!chips) throw new Error(`в «${String(label)}» нет поля формулы`);
    const inputs = [...chips.querySelectorAll<HTMLInputElement>('input.chips__text')];
    act(() => {
      for (const x of [...chips.querySelectorAll<HTMLElement>('.chips__x')].reverse()) fireEvent.mouseDown(x);
    });
    const left = [...chips.querySelectorAll<HTMLInputElement>('input.chips__text')];
    const input = left[0] ?? inputs[0];
    if (!input) throw new Error(`в «${String(label)}» нет ввода формулы`);
    act(() => {
      for (const other of left.slice(1)) fireEvent.change(other, { target: { value: '' } });
      fireEvent.change(input, { target: { value: text } });
      fireEvent.keyDown(chips, { key: 'Enter' });
    });
    openAll();
  };

  const check = (label: string, on = true): void => {
    const find = () => document.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${label}"]`) ?? root.querySelector<HTMLInputElement>(`input[type="checkbox"][aria-label="${label}"]`);
    if (!find()) {
      for (const item of root.querySelectorAll<HTMLElement>('.param-item')) {
        if (item.dataset.param === undefined) {
          if (!item.querySelector('.param-form')) { act(() => { fireEvent.click(item.querySelector('.param-line__sum')!); }); openAll(); }
        } else openParam(item);
        if (find()) break;
      }
      for (const form of root.querySelectorAll<HTMLElement>('.param-form')) {
        const more = [...form.querySelectorAll<HTMLElement>('button')].find(b => textOf(b) === 'ещё');
        if (more) { act(() => { fireEvent.click(more); }); openAll(); }
      }
    }
    const el = find();
    if (!el) throw new Error(`нет флажка «${label}»`);
    if (el.checked !== on) act(() => { fireEvent.click(el); });
  };

  const arg = (name: string): HTMLElement => {
    const pairs = [...root.querySelectorAll<HTMLElement>('.pair')];
    const found = pairs.find(p => textOf(p.querySelector('.call-args__name') ?? p) === name);
    if (!found) throw new Error(`нет аргумента «${name}»; есть: ${pairs.map(p => textOf(p.querySelector('.call-args__name') ?? p)).join(' | ')}`);
    return found;
  };

  const args = (): string[] => [...root.querySelectorAll<HTMLElement>('.pair .call-args__name')].map(textOf);

  const condBox = (): HTMLElement => {
    openAll();
    const all = [...root.querySelectorAll<HTMLElement>('.cond')];
    const own = all.find(c => !c.closest('.flow-head') || c.closest('.flow-head') === root);
    if (!own) throw new Error('нет условия');
    return own;
  };

  const condField = (): HTMLElement => condBox().querySelector<HTMLElement>('.cond__formula')!;

  const menuFor = (query: string): HTMLElement[] => {
    const box = condField();
    const spoken = box.querySelector<HTMLElement>('.formula-words');
    if (spoken) { act(() => { fireEvent.click(spoken); }); }
    const input = [...box.querySelectorAll<HTMLInputElement>('input.chips__text')].at(-1);
    if (!input) throw new Error('нет ввода формулы условия');
    act(() => {
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: `${input.value}${query}`, selectionStart: input.value.length + query.length } });
    });
    return [...document.querySelectorAll<HTMLElement>('.slot__option')];
  };

  const when = (...facts: string[]): void => {
    formula(condField(), facts[0]?.startsWith('=') ? facts[0].slice(1) : '');
    facts.forEach((fact, at) => {
      if (at === 0 && fact.startsWith('=')) return;
      const glue = at === 0 ? '' : ' и ';
      if (fact.startsWith('=')) {
        const input = [...condField().querySelectorAll<HTMLInputElement>('input.chips__text')].at(-1)!;
        act(() => { fireEvent.change(input, { target: { value: `${input.value}${glue}${fact.slice(1)}` } }); });
      } else {
        const options = menuFor(`${glue}@${fact.split(/\s+/u)[0]}`);
        const found = options.find(one => labelOf(one) === fact) ?? options.find(one => labelOf(one).includes(fact));
        if (!found) throw new Error(`в подсказках условия нет «${fact}»; есть: ${options.map(textOf).slice(0, 30).join(' | ')}`);
        act(() => { fireEvent.mouseDown(found); });
      }
    });
    const chips = condField().querySelector('.chips');
    if (chips) act(() => { fireEvent.keyDown(chips, { key: 'Enter' }); });
    openAll();
  };

  const READY = 'частые условия';
  const labelOf = (option: HTMLElement): string => textOf(option).slice(textOf(option.querySelector('.slot__group') ?? option).length).trim();

  const whenOptions = (group: string = READY): string[] => {
    const options = menuFor('@').filter(one => textOf(one.querySelector('.slot__group') ?? one) === group).map(labelOf);
    const chips = condField().querySelector('.chips');
    if (chips) act(() => { fireEvent.keyDown(chips, { key: 'Escape' }); });
    return options;
  };

  const clickName = (): void => {
    const own = root.querySelector<HTMLElement>('.step-name .result-row__name');
    if (own) { act(() => { fireEvent.click(own); }); openAll(); } else click(/^имя в формулах/);
  };

  return { arg, args, button, has, click, clickName, cell, field, select, type, formula, check, when, whenOptions };
}

export interface ComboItem { value: string; label: string; group: string }

export const comboOptions = (combo: HTMLElement): ComboItem[] => {
  act(() => { fireEvent.focus(combo); });
  const out: ComboItem[] = [];
  let group = '';
  for (const node of (combo.closest('.combo') ?? combo.parentElement!).querySelectorAll<HTMLElement>('.combo__group, .slot__option')) {
    if (node.classList.contains('combo__group')) { group = textOf(node); continue; }
    if (node.dataset.value === '\u0000more') continue;
    out.push({ value: node.dataset.value ?? '', label: textOf(node), group });
  }
  act(() => { fireEvent.blur(combo); });
  return out;
};

export const comboGroups = (combo: HTMLElement): [string, string[]][] => {
  const out: [string, string[]][] = [];
  for (const item of comboOptions(combo)) {
    const last = out[out.length - 1];
    if (last && last[0] === item.group) last[1].push(item.value); else out.push([item.group, [item.value]]);
  }
  return out;
};

export const pickCombo = (combo: HTMLElement, option: string, label = ''): void => {
  act(() => { fireEvent.focus(combo); });
  const menu = () => [...(combo.closest('.combo') ?? combo.parentElement!).querySelectorAll<HTMLElement>('.slot__option')];
  const find = () => menu().find(o => o.dataset.value === option || textOf(o) === option);
  let found = find();
  const more = menu().find(o => o.dataset.value === '\u0000more');
  if (!found && more) { act(() => { fireEvent.mouseDown(more); }); found = find(); }
  if (!found) throw new Error(`в списке «${label}» нет «${option}»; есть: ${menu().map(o => `${o.dataset.value}=${textOf(o)}`).join(' | ')}`);
  act(() => { fireEvent.mouseDown(found); });
  act(() => { fireEvent.blur(combo); });
};

export const blocks = (root: ParentNode = document): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.flow-block')];

export const block = (at: number, root: ParentNode = document): HTMLElement => {
  const found = blocks(root)[at];
  if (!found) throw new Error(`нет блока «Если» №${at + 1}; всего ${blocks(root).length}`);
  return found;
};

export const armOf = (flow: HTMLElement, at = 0): HTMLElement => {
  const found = [...flow.querySelectorAll<HTMLElement>(':scope > .flow-block__part')][at];
  if (!found) throw new Error(`в блоке нет ветки №${at + 1}`);
  return found;
};

export const headOf = (flow: HTMLElement, at = 0): HTMLElement => armOf(flow, at).querySelector<HTMLElement>(':scope > .flow-head')!;

export const armWord = (flow: HTMLElement, at = 0): string => textOf(headOf(flow, at).querySelector('.flow-head__word')!);

export const armLabel = (flow: HTMLElement, at = 0): string => {
  const arm = armOf(flow, at);
  const own = arm.querySelector<HTMLElement>(':scope > .flow-block__arm > .flow-block__then');
  return textOf(own ?? headOf(flow, at).querySelector('.flow-head__word')!);
};

export const addToArm = (flow: HTMLElement, at: number, brick: string): void => {
  const slot = armOf(flow, at).querySelector<HTMLElement>(':scope > .flow-block__arm > .flow-block__add');
  const opener = slot?.querySelector<HTMLElement>('button');
  if (!opener) throw new Error('в ветке нет «+ шаг»');
  act(() => { fireEvent.click(opener); });
  const item = document.querySelector<HTMLElement>(`.step-menu__item[data-key="${brick}"]`);
  if (!item) throw new Error(`в меню ветки нет «${brick}»; есть: ${[...document.querySelectorAll('.step-menu__item')].map(el => el.getAttribute('data-key')).join(' | ')}`);
  act(() => { fireEvent.click(item); });
  openAll();
};

export const addArm = (flow: HTMLElement, label: string): void => {
  const foot = flow.querySelector<HTMLElement>(':scope > .flow-block__foot');
  within(foot ?? headOf(flow, 0)).click(label);
};

export const isFused = (flow: HTMLElement): boolean => flow.classList.contains('flow-block--check');

export const outcomeIf = (check: number, passed: boolean, root: ParentNode = document): number => {
  within(root).click('+ если');
  const at = blocks(root).length - 1;
  within(headOf(block(at, root))).when(`Проверка — ${passed ? 'пройдена' : 'не пройдена'}`);
  if (!isFused(block(at, root))) throw new Error(`блок по исходу шага ${check} не склеился с проверкой`);
  return at;
};

export const callIf = (step: number, called: string, outcome: string, root: ParentNode = document): number => {
  within(root).click('+ если');
  const at = blocks(root).length - 1;
  within(headOf(block(at, root))).when(`${called} — ${outcome}`);
  if (!isFused(block(at, root))) throw new Error(`блок по исходу шага ${step} не склеился с вызовом`);
  return at;
};

export const forkBy = (card: HTMLElement, chip: string, fork?: string): void => {
  const found = [...card.querySelectorAll<HTMLElement>('.result-chip')].find(one => textOf(one.querySelector('.result-chip__label')!) === chip);
  if (!found) throw new Error(`нет фишки «${chip}»`);
  act(() => { fireEvent.click(found.querySelector<HTMLElement>('.result-chip__face')!); });
  const forks = [...found.querySelectorAll<HTMLElement>('.result-table__fork')];
  const pick = fork ? forks.find(one => textOf(one).includes(fork)) : forks[forks.length - 1];
  if (!pick) throw new Error(`у «${chip}» нет развилки «${fork ?? ''}»; есть: ${forks.map(textOf).join(' | ')}`);
  act(() => { fireEvent.click(pick); });
};

export const stopStrip = (n: number, root: ParentNode = document): HTMLElement => {
  const all = [...root.querySelectorAll<HTMLElement>('.flow-stop')];
  const found = all.find(el => textOf(el.querySelector('.flow-stop__word')!).startsWith(`${n} · `));
  if (!found) throw new Error(`нет стопа ${n}; есть: ${all.map(el => textOf(el.querySelector('.flow-stop__word')!)).join(' | ')}`);
  return found;
};

export const stopNote = (n: number, text: string, root: ParentNode = document): void => {
  const strip = stopStrip(n, root);
  within(strip).type(strip.querySelector<HTMLElement>('.flow-stop__note input')!, text);
};

export const lastNumber = (root: ParentNode = document): number => {
  const heads = [...root.querySelectorAll<HTMLElement>('.card .step-fold, .card .card__head, .card .step-row__title, .flow-stop__word, .steps__split-title, .flow-head__word')].map(textOf);
  return Math.max(0, ...heads.map(t => Number(/^[▾▸]?\s*(\d+) · /.exec(t)?.[1] ?? 0)));
};

export const stepCard = (title: RegExp, root: ParentNode = document): HTMLElement => {
  const heads = [...root.querySelectorAll<HTMLElement>('.card')];
  const head = (card: HTMLElement) => titleOfRow(card.querySelector('.card__head, .step-fold, .step-fold__row') ?? card).replace(/^[▾▸]\s*/, '');
  const found = heads.find(card => title.test(head(card)));
  if (!found) throw new Error(`нет шага ${String(title)}; есть: ${heads.map(c => textOf(c.querySelector('.card__head, .step-fold__row') ?? c).slice(0, 40)).join(' | ')}`);
  return found;
};

export const wrapIf = (card: () => HTMLElement, fact: string, root: ParentNode = document): void => {
  const headText = (el: HTMLElement) => titleOfRow(el.querySelector('.card__head, .step-fold, .step-fold__row') ?? el).replace(/^[▾▸]?\s*\d+ · /, '');
  const name = headText(card());
  let chain: HTMLElement | null = card().closest<HTMLElement>('.flow-block__arm') ?? card();
  while (chain && ![...chain.querySelectorAll('button')].some(el => textOf(el) === ADD_END && !el.closest('.flow-block'))) chain = chain.parentElement;
  const scope: ParentNode = chain ?? root;
  const same = () => [...scope.querySelectorAll<HTMLElement>('.card')].filter(el => headText(el) === name);
  const nth = same().indexOf(card());
  const mine = () => same()[nth]!;
  const arm = card().closest<HTMLElement>('.flow-block__arm');
  const armAdd = arm?.querySelector<HTMLElement>(':scope > .flow-block__add button');
  if (armAdd) {
    act(() => { fireEvent.click(armAdd); });
    act(() => { fireEvent.click(document.querySelector<HTMLElement>('.step-menu__item[data-key="branch"]')!); });
    openAll();
  } else within(scope).click('+ если');
  const empty = () => blocks(scope).filter(flow => !flow.querySelector(':scope .flow-block__arm .card, :scope .flow-block__arm .flow-stop')).length;
  for (let k = 0; k < 40 && empty(); k++) within(mine()).click('↓ ниже');
  const flow = mine().closest<HTMLElement>('.flow-block');
  if (!flow) throw new Error('шаг не попал в «Если»');
  within(headOf(flow)).when(fact);
};


export const dragParamBefore = (from: string, to: string, root: ParentNode = document): void => {
  const line = (name: string) => [...root.querySelectorAll<HTMLElement>('.param-line')]
    .find(el => textOf(el.querySelector('.param-line__name') ?? el) === name);
  const source = line(from);
  const target = line(to);
  if (!source || !target) throw new Error(`нет входа «${from}» или «${to}»`);
  const dataTransfer = { setData: () => {}, effectAllowed: '' };
  act(() => { fireEvent.dragStart(source, { dataTransfer }); });
  act(() => { fireEvent.dragOver(target, { dataTransfer }); });
  act(() => { fireEvent.drop(target, { dataTransfer }); });
  openAll();
};

export const SHOW_WORDS = { actor: 'кто действует', action: 'что делает', roll: 'бросок', versus: 'против чего' } as const;

export const askWith = (ui: ReturnType<typeof within>, more: { question?: string; show?: readonly (keyof typeof SHOW_WORDS)[] }): void => {
  ui.select('Решение', 'ask');
  if (more.question) ui.type('Слова вопроса', more.question);
  for (const key of more.show ?? []) ui.check(SHOW_WORDS[key]);
};
