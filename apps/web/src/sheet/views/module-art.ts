import { useSyncExternalStore } from 'react';

export interface ModuleArt {
  icons(ref: string): { full: string; empty: string; spend?: string } | null;
  anim(ref: string): { src: string; frames: number[] } | null;
}

let current: ModuleArt | null = null;
const listeners = new Set<() => void>();

export function provideModuleArt(art: ModuleArt | null): void {
  current = art;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const moduleArtNow = (): ModuleArt | null => current;

export const useModuleArt = (): ModuleArt | null => useSyncExternalStore(subscribe, moduleArtNow, moduleArtNow);
