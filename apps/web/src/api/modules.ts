import { z } from 'zod';
import { checkManifest, moduleProblemText, ENGINE_VERSION } from '@vtt/engine';
import type { module as schemaModule } from '@vtt/schema';
import { BASE, getJson, ApiError } from './client.ts';

export type Manifest = schemaModule.ModuleManifest;

const said = z.object({ ru: z.string(), en: z.string() });

export const moduleCard = z.object({
  id: z.string(),
  version: z.string(),
  name: said,
  description: said,
  points: z.array(z.string()),
  levels: z.array(z.enum(['system', 'room', 'personal'])),
  system: z.object({ id: z.string(), range: z.string() }).optional(),
  author: z.string(),
});

export type ModuleCard = z.infer<typeof moduleCard>;

export interface Loaded {
  id: string;
  version: string;
  manifest: Manifest | null;
  problems: string[];
  gone: boolean;
  transient?: boolean;
}

const KEY = 'vtt.module.';
const memory = new Map<string, Loaded>();
const flying = new Map<string, Promise<Loaded>>();

export const keyOf = (id: string, version: string): string => `${id}@${version}`;

export const forgetModules = (): void => { memory.clear(); flying.clear(); };

const page = z.object({
  id: z.string(),
  author: z.string(),
  versions: z.array(z.object({ version: z.string(), status: z.string(), at: z.string().optional() })),
  card: moduleCard.optional(),
});

const resetRow = z.object({
  id: z.string(),
  name: said,
  key: z.string(),
  label: said,
  level: z.enum(['room', 'personal']),
  by: z.string().optional(),
});

export type ResetRow = z.infer<typeof resetRow>;

export const getReset = (roomId: string): Promise<ResetRow[]> =>
  getJson(`/rooms/${roomId}/modules/reset`, z.object({ reset: resetRow.array() })).then(one => one.reset);

export const getPage = (id: string) => getJson(`/modules/${id}`, page);

export const listModules = (point?: string, system?: string): Promise<ModuleCard[]> => {
  const query = [point ? `point=${encodeURIComponent(point)}` : '', system ? `system=${encodeURIComponent(system)}` : ''].filter(Boolean).join('&');
  return getJson(`/modules${query ? `?${query}` : ''}`, moduleCard.array());
};

export function checked(id: string, version: string, raw: unknown): Loaded {
  const found = checkManifest(raw, ENGINE_VERSION);
  const wrong = found.manifest && (found.manifest.id !== id || found.manifest.version !== version);
  const problems = found.problems.map(moduleProblemText);
  return {
    id, version, gone: false,
    manifest: found.manifest && !problems.length && !wrong ? found.manifest : null,
    problems: wrong ? [...problems, `${found.manifest!.id}@${found.manifest!.version}`] : problems,
  };
}

function cached(id: string, version: string): Loaded | null {
  try {
    const raw = localStorage.getItem(KEY + keyOf(id, version));
    return raw ? checked(id, version, JSON.parse(raw)) : null;
  } catch { return null; }
}

function remember(id: string, version: string, raw: unknown): void {
  try { localStorage.setItem(KEY + keyOf(id, version), JSON.stringify(raw)); } catch { return; }
}

export function loadedOf(id: string, version: string): Loaded | undefined {
  return memory.get(keyOf(id, version));
}

export function loadModule(id: string, version: string): Promise<Loaded> {
  const key = keyOf(id, version);
  const have = memory.get(key);
  if (have) return Promise.resolve(have);
  const going = flying.get(key);
  if (going) return going;
  const own = cached(id, version);
  if (own) { memory.set(key, own); return Promise.resolve(own); }
  const job = getJson(`/modules/${id}/${version}`, z.unknown()).then(raw => {
    const done = checked(id, version, raw);
    if (done.manifest) remember(id, version, raw);
    memory.set(key, done);
    return done;
  }).catch((error: unknown): Loaded => {
    const gone = error instanceof ApiError && (error.status === 410 || error.status === 404);
    const transient = !gone && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500 || error.status === 408 || error.status === 429);
    return { id, version, manifest: null, problems: [error instanceof Error ? error.message : String(error)], gone, ...(transient ? { transient: true } : {}) };
  }).finally(() => { flying.delete(key); });
  flying.set(key, job);
  return job;
}

export const assetUrl = (manifest: Manifest, path: string): string | null => {
  const hash = manifest.assets?.find(asset => asset.path === path)?.hash;
  return hash ? `${BASE}/m/${hash}` : null;
};
