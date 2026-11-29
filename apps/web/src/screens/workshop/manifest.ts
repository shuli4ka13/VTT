import { module as M } from '@vtt/schema';
import type { ModuleAsset } from '@vtt/schema';

export type Said = { ru: string; en: string };
export type Element = Record<string, unknown>;

export interface Setting {
  key: string;
  type: (typeof M.SETTING_TYPES)[number];
  label?: Said;
  level: 'system' | 'room';
  personal?: boolean;
  default?: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  lives?: ('sheet' | 'desk' | 'group')[];
  asset?: ModuleAsset['type'];
}

export interface Manifest {
  id: string;
  version: string;
  name: Said;
  description: Said;
  core: string;
  system?: { id: string; range: string };
  levels: ('system' | 'room' | 'personal')[];
  requires?: { id: string; range: string }[];
  provides: Record<string, Element[]>;
  settings?: Setting[];
  assets?: ModuleAsset[];
  license: string;
}

export const DEFAULT_CORE = '>=0.1 <2.0';

export const ID_PATTERN = M.MODULE_ID;

export const isModuleId = (text: string): boolean => ID_PATTERN.test(text);

export function blankManifest(id: string): Manifest {
  return {
    id, version: '0.1.0', name: { ru: '', en: '' }, description: { ru: '', en: '' },
    core: DEFAULT_CORE, levels: ['room'], provides: {}, license: 'CC-BY-4.0',
  };
}

const fromRecord = <T,>(value: unknown, fallback: T): T => (value && typeof value === 'object' ? value as T : fallback);

export function manifestOf(raw: Record<string, unknown>, id: string): Manifest {
  const base = blankManifest(id);
  const said = (value: unknown): Said => {
    const found = fromRecord<Partial<Said>>(value, {});
    return { ru: found.ru ?? '', en: found.en ?? '' };
  };
  const provides: Record<string, Element[]> = {};
  for (const [point, list] of Object.entries(fromRecord<Record<string, unknown>>(raw.provides, {}))) {
    if (Array.isArray(list)) provides[point] = list as Element[];
  }
  return {
    ...base,
    ...(raw as Partial<Manifest>),
    id,
    name: said(raw.name),
    description: said(raw.description),
    provides,
    levels: Array.isArray(raw.levels) ? raw.levels as Manifest['levels'] : base.levels,
  };
}

export function saved(manifest: Manifest): Record<string, unknown> {
  const out: Record<string, unknown> = { ...manifest };
  if (!manifest.system || !manifest.system.id) delete out.system;
  if (!manifest.requires?.length) delete out.requires;
  if (!manifest.settings?.length) delete out.settings;
  if (!manifest.assets?.length) delete out.assets;
  const provides: Record<string, Element[]> = {};
  for (const [point, list] of Object.entries(manifest.provides)) if (list.length) provides[point] = list;
  out.provides = provides;
  return out;
}

export function withSaved(manifest: Manifest, asset: ModuleAsset): Manifest {
  return { ...manifest, assets: [...(manifest.assets ?? []).filter(one => one.path !== asset.path), asset] };
}

export const dropEmpty = (element: Element): Element => {
  const out: Element = {};
  for (const [key, value] of Object.entries(element)) {
    if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) continue;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const inner = dropEmpty(value as Element);
      if (Object.keys(inner).length) out[key] = inner;
      continue;
    }
    out[key] = value;
  }
  return out;
};

export const ASSET_BY_EXTENSION: Record<string, ModuleAsset['type']> = {
  png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', ogg: 'audio/ogg', mp3: 'audio/mpeg', json: 'lottie',
};

export const typeOfFile = (name: string): ModuleAsset['type'] | null => {
  const found = /\.([a-z0-9]+)$/iu.exec(name);
  return found ? ASSET_BY_EXTENSION[found[1]!.toLowerCase()] ?? null : null;
};

export function pathOfFile(name: string, taken: readonly string[]): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot + 1) : '';
  const norm = (text: string): string => text.toLowerCase().replace(/[^a-z0-9_-]+/gu, '-').replace(/^[^a-z0-9]+/u, '');
  const base = norm(stem) || 'file';
  const tail = norm(ext);
  const make = (suffix: string): string => `${base}${suffix}${tail ? `.${tail}` : ''}`;
  if (!taken.includes(make(''))) return make('');
  let n = 2;
  while (taken.includes(make(`-${n}`))) n += 1;
  return make(`-${n}`);
}

export const KIND_OF_TYPE = (type: ModuleAsset['type']): 'image' | 'audio' | 'lottie' =>
  type === 'lottie' ? 'lottie' : type.startsWith('audio') ? 'audio' : 'image';

export const nextKey = (prefix: string, taken: readonly string[]): string => {
  let n = taken.length + 1;
  while (taken.includes(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
};

export const sizeWords = (bytes: number | undefined): string => {
  if (bytes === undefined) return '';
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
};
