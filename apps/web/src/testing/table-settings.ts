import { fireEvent, screen, act } from '@testing-library/react';

const OPEN = 'Настройки стола';

const labelOf = (tab: HTMLElement): string => (tab.querySelector('span')?.textContent ?? tab.textContent ?? '').trim();

export function openSettings(tab?: string): void {
  if (!screen.queryByRole('dialog', { name: OPEN })) {
    act(() => { fireEvent.click(screen.getByRole('button', { name: OPEN })); });
  }
  if (!tab) return;
  const found = screen.getAllByRole('tab').find(item => labelOf(item) === tab);
  if (!found) throw new Error(`в настройках стола нет вкладки «${tab}»; есть: ${screen.getAllByRole('tab').map(labelOf).join(' | ')}`);
  if (found.getAttribute('aria-selected') !== 'true') act(() => { fireEvent.click(found); });
}
