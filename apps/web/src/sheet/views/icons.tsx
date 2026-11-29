import type { ReactNode } from 'react';
import { BUILT_ICONS } from '@vtt/engine';
import { moduleArtNow } from './module-art.ts';

export type BuiltIcon = (typeof BUILT_ICONS)[number];

const SHAPES: Record<BuiltIcon, string> = {
  heart: 'M12 21C5 16.2 2 12.6 2 8.9 2 6.2 4 4.5 6.4 4.5c1.8 0 3.9 1 5.6 3.2 1.7-2.2 3.8-3.2 5.6-3.2C20 4.5 22 6.2 22 8.9c0 3.7-3 7.3-10 12.1z',
  skull: 'M12 2.5c-4.6 0-8 3.2-8 7.5 0 2.6 1.2 4.4 3 5.6V19c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5v-3.4c1.8-1.2 3-3 3-5.6 0-4.3-3.4-7.5-8-7.5zM8.6 9.2a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM15.4 9.2a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z',
  star: 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z',
  shield: 'M12 2.5l8 3v6c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10v-6z',
  drop: 'M12 2.5c3.4 4.4 6.5 8 6.5 11.7a6.5 6.5 0 0 1-13 0C5.5 10.5 8.6 6.9 12 2.5z',
  flame: 'M12 2c.6 3.2 5.5 6 5.5 11.3A5.5 5.5 0 0 1 12 19a5.5 5.5 0 0 1-5.5-5.7c0-2 1-3.4 2-4.3.2 1.6.9 2.3 1.6 2.7C10 8.3 10.6 4.6 12 2z',
};

export const isBuiltIcon = (name: string | undefined): name is BuiltIcon =>
  name !== undefined && (BUILT_ICONS as readonly string[]).includes(name);

export function IconMark({ name, on }: { name: BuiltIcon; on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`v-icon${on ? ' v-icon--on' : ''}`} aria-hidden="true" focusable="false">
      <path d={SHAPES[name]} fillRule="evenodd" />
    </svg>
  );
}

export function iconOf(icons: string | undefined): ((on: boolean) => ReactNode) | null {
  if (isBuiltIcon(icons)) return (on: boolean) => <IconMark name={icons} on={on} />;
  const art = icons ? moduleArtNow()?.icons(icons) ?? null : null;
  if (!art) return null;
  const { full, empty } = art;
  return (on: boolean) => <img className={`v-icon v-icon--img${on ? ' v-icon--on' : ''}`} src={on ? full : empty} alt="" draggable={false} />;
}

export const spendOf = (icons: string | undefined): string | null =>
  icons && !isBuiltIcon(icons) ? moduleArtNow()?.icons(icons)?.spend ?? null : null;
