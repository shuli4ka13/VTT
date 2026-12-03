import type { ReactNode } from 'react';
import { Fold } from './primitives.tsx';
import { useSession } from '../store/session.ts';
import { SAMPLES_AUTHOR } from '../i18n/samples.ts';
import { useT } from '../i18n/index.ts';

export type Kin = 'mine' | 'samples' | 'others';

export function kinOf(author: string, mine: boolean): Kin {
  if (mine) return 'mine';
  return author === SAMPLES_AUTHOR ? 'samples' : 'others';
}

export function MineGroups<T>({ items, author, mine, hot, children }: {
  items: readonly T[];
  author: (item: T) => string;
  mine?: ((item: T) => boolean) | undefined;
  hot?: ((item: T) => boolean) | undefined;
  children: (items: T[]) => ReactNode;
}) {
  const t = useT('ui');
  const me = useSession(s => s.name);
  const parts: Record<Kin, T[]> = { mine: [], samples: [], others: [] };
  for (const item of items) parts[kinOf(author(item), Boolean(mine?.(item)) || (Boolean(me) && author(item) === me))].push(item);
  const kinds: Kin[] = ['mine', 'samples', 'others'];
  const first = kinds.find(kind => parts[kind].length);
  return (
    <>
      {kinds.filter(kind => parts[kind].length).map(kind => (
        <Fold key={kind} title={t(`groups.${kind}`)} count={parts[kind].length}
          open={kind === 'mine' || kind === first || Boolean(hot && parts[kind].some(hot))}>
          {children(parts[kind])}
        </Fold>
      ))}
    </>
  );
}
