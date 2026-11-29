import type { RoomState } from '@vtt/schema';
import { useModules } from './modules.ts';
import type { Manifest } from '../api/modules.ts';

export const HASH = (n: number): string => String(n).padStart(64, '0').replace(/0/gu, 'a').slice(0, 64 - String(n).length) + String(n);

export function manifestOf(id: string, provides: Record<string, Record<string, unknown>[]>, extra: Partial<Manifest> = {}, files: string[] = []): Manifest {
  return {
    id, version: '1.0.0', name: { ru: 'Pack', en: 'Pack' }, description: { ru: 'About', en: 'About' },
    core: '*', levels: ['system', 'room', 'personal'], provides,
    assets: files.map((path, at) => ({ path, type: path.endsWith('.json') ? 'lottie' : 'image/png', hash: HASH(at + 1) })),
    license: 'MIT', ...extra,
  } as Manifest;
}

export function loadInto(manifest: Manifest): void {
  useModules.setState(state => ({ loaded: { ...state.loaded, [`${manifest.id}@${manifest.version}`]: { id: manifest.id, version: manifest.version, manifest, problems: [], gone: false } } }));
}

export const roomWith = (patch: Partial<RoomState>): RoomState => ({
  id: 'k', title: 'Table', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [], log: [], ...patch,
}) as unknown as RoomState;
