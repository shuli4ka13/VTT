import { keyFrom } from '@vtt/engine';

const KEY_MAX = 64;

const cut = (base: string, room: number): string => base.slice(0, room).replace(/_+$/u, '');

export function freshKey(label: string, taken: ReadonlySet<string>, fallback: string): string {
  const base = keyFrom(label) || fallback;
  let id = cut(base, KEY_MAX) || fallback;
  for (let n = 2; taken.has(id); n++) {
    const tail = `_${n}`;
    id = (cut(base, KEY_MAX - tail.length) || fallback) + tail;
  }
  return id;
}
