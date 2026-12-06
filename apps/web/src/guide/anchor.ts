import type { Anchor } from './types.ts';
import { same } from './find.ts';
import { t } from '../i18n/author.ts';

const NAMED = [
  'button', '[role="tab"]', '[role="button"]', 'a', 'label', 'summary', 'select', '[role="combobox"]',
  '.field__label', '.add-card__title', '.list__name', '.fold__title', '.block-fold__name', '.card__title', '.param-line__name', '.cond__title', '.summary-row__name', '.book-list__name', '.book-effects__name',
].join(', ');

const CLICKABLE = 'button, [role="button"], [role="tab"], a, summary, select, label, [role="combobox"]';

const textOf = (el: Element): string => {
  if (el instanceof HTMLSelectElement) return el.options[el.selectedIndex]?.text ?? '';
  if (el instanceof HTMLInputElement && el.getAttribute('role') === 'combobox') return el.value || el.placeholder;
  const spoken = [...el.querySelectorAll('[aria-hidden]')].reduce((text, mark) => text.replace(mark.textContent ?? '', ''), el.textContent ?? '');
  return spoken.replace(/\s+/g, ' ');
};

export function shown(el: Element): boolean {
  if (el.closest('[hidden], .guide')) return false;
  for (let at: Element | null = el.parentElement; at; at = at.parentElement) {
    if (at instanceof HTMLDetailsElement && !at.open) {
      const summary = at.querySelector(':scope > summary');
      if (!summary || !summary.contains(el)) return false;
    }
  }
  return true;
}

function homes(name: string, root: ParentNode): Element[] {
  const out = new Set<Element>();
  for (const el of root.querySelectorAll('[aria-label]')) if (same(el.getAttribute('aria-label'), name)) out.add(el);
  for (const head of root.querySelectorAll('.column__head > span:first-child, .column__spine')) {
    if (same(textOf(head), name)) { const column = head.closest('.column'); if (column) out.add(column); }
  }
  for (const block of root.querySelectorAll('.block-fold__name')) {
    if (same(textOf(block), name)) { const fold = block.closest('details'); if (fold) out.add(fold); }
  }
  for (const title of root.querySelectorAll('.card__title')) {
    if (same(textOf(title), name)) { const card = title.closest('.card'); if (card) out.add(card); }
  }
  for (const fold of root.querySelectorAll('.step-fold')) {
    if (same(textOf(fold), name)) { const card = fold.closest('.step-card'); if (card) out.add(card); }
  }
  for (const title of root.querySelectorAll('.step-row__title')) {
    const called = title.getAttribute('data-called');
    const full = called ? `${textOf(title).replace(/ ·.*$/, '')} · ${called}` : textOf(title);
    if (same(full, name)) { const card = title.closest('.step-card, .step-row'); if (card) out.add(card); }
  }
  return [...out].filter(shown);
}

export function findAnchor(anchor: Anchor | undefined, root: ParentNode = document): HTMLElement | null {
  if (!anchor) return null;
  if ('field' in anchor) {
    return [...root.querySelectorAll<HTMLElement>('[data-field]')].find(el => el.dataset.field === anchor.field && shown(el)) ?? null;
  }
  if ('input' in anchor) {
    const fields = [...root.querySelectorAll<HTMLInputElement>('input[placeholder], textarea[placeholder]')]
      .filter(el => shown(el) && same(el.getAttribute('placeholder'), anchor.input));
    const focused = fields.find(el => el === document.activeElement);
    return focused ?? fields.find(el => !el.value) ?? fields[0] ?? null;
  }
  if ('guide' in anchor) {
    return [...root.querySelectorAll<HTMLElement>('[data-guide]')].find(el => el.dataset.guide === anchor.guide && shown(el)) ?? null;
  }
  const places = anchor.in ? homes(anchor.in, root) : [root];
  for (const place of places) {
    const found = [...place.querySelectorAll<HTMLElement>(NAMED)].find(el => shown(el) && same(textOf(el), anchor.text));
    if (found) return (found.closest<HTMLElement>(CLICKABLE) ?? found);
  }
  if (!anchor.in) {
    const row = homes(anchor.text, root).find(el => el.classList.contains('step-row'));
    if (row) return row as HTMLElement;
  }
  return null;
}

export const visible = (anchor: Anchor, root: ParentNode = document): boolean => findAnchor(anchor, root) !== null;

export const firstOf = (anchors: Anchor | Anchor[] | undefined, root: ParentNode = document): HTMLElement | null => {
  for (const anchor of anchors === undefined ? [] : Array.isArray(anchors) ? anchors : [anchors]) {
    const found = findAnchor(anchor, root);
    if (found) return found;
  }
  return null;
};

export const foldOf = (panel: string, root: ParentNode = document): HTMLElement | null => {
  const head = t('common:fold.expand', { name: '\u0000' }).split('\u0000')[0]!.replace(/["\\]/g, '\\$&');
  const label = t('common:fold.expand', { name: panel });
  return [...root.querySelectorAll<HTMLElement>(`[aria-label^="${head}"]`)].find(el => el.getAttribute('aria-label') === label) ?? null;
};

export const openedDialog = (name: string, root: ParentNode = document): boolean =>
  [...root.querySelectorAll('[role="dialog"]')].some(el => same(el.getAttribute('aria-label'), name));
