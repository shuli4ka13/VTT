import { render, fireEvent, act } from '@testing-library/react';
import { useOpened } from '../store/opened.ts';
import type { ReactElement } from 'react';
import { i18n, UI_LANGS } from '../i18n/index.ts';

const closedFolds = (): string => {
  const prefixes = UI_LANGS.map(lang => i18n.getFixedT(lang)('common:fold.expand', { name: '\u0000' }).split('\u0000')[0]!);
  return [...prefixes.map(prefix => `[aria-label^="${prefix.replace(/"/g, '\\"')}"]`)].join(', ');
};

export function openRows(): void {
  for (const row of [...document.querySelectorAll<HTMLElement>('.summary-row')]) if (!row.closest('[role="dialog"]')) fireEvent.click(row);
}

export function openAll(): void {
  openRows();
  for (let pass = 0; pass < 4; pass++) {
    const keys = [...document.querySelectorAll<HTMLElement>('[data-fold-key][data-folded="true"]')].map(el => el.dataset.foldKey!);
    const closed = [...document.querySelectorAll<HTMLElement>(`${closedFolds()}, .body-more button`)];
    if (!keys.length && !closed.length) return;
    if (keys.length) act(() => { useOpened.getState().setOpen(keys, true); });
    closed.forEach(button => fireEvent.click(button));
  }
}

export function renderOpen(ui: ReactElement): ReturnType<typeof render> {
  const out = render(ui);
  openAll();
  return out;
}
