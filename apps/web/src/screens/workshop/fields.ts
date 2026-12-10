import type { ModuleAsset } from '@vtt/schema';
import type { Element } from './manifest.ts';

export type FieldKind =
  | 'text' | 'int' | 'choice' | 'file' | 'files' | 'said' | 'color' | 'ints' | 'pairs' | 'json'
  | 'viewChoice' | 'valueOrSetting' | 'choiceOrSetting';

export type AssetKind = 'image' | 'audio' | 'lottie' | 'any';

export interface FieldDef {
  name: string;
  path: string[];
  kind: FieldKind;
  needed?: boolean;
  more?: boolean;
  options?: string[];
  assets?: AssetKind;
  least?: number;
}

const f = (name: string, kind: FieldKind, extra: Partial<FieldDef> = {}): FieldDef => ({ name, path: [name], kind, ...extra });

export const POINT_FIELDS: Record<string, FieldDef[]> = {
  fx: [
    f('label', 'said'),
    f('file', 'file', { needed: true, assets: 'any' }),
    f('kind', 'choice', { needed: true, options: ['on-target', 'projectile', 'area', 'on-actor'] }),
    f('ms', 'int', { needed: true, least: 100 }),
    f('sound', 'file', { assets: 'audio', more: true }),
  ],
  'dice-skins': [
    f('die', 'text', { needed: true }),
    f('faces', 'files', { assets: 'image' }),
    f('roll', 'file', { assets: 'audio', more: true }),
  ],
  'token-style': [
    f('frame', 'file', { assets: 'image' }),
    { name: 'barColor', path: ['bar', 'color'], kind: 'color' },
    { name: 'barHeight', path: ['bar', 'height'], kind: 'int', least: 2 },
    f('icons', 'pairs', { assets: 'image', more: true }),
  ],
  'counter-icons': [
    f('full', 'file', { needed: true, assets: 'image' }),
    f('empty', 'file', { needed: true, assets: 'image' }),
    f('spend', 'file', { assets: 'lottie', more: true }),
  ],
  'value-animation': [
    f('file', 'file', { needed: true, assets: 'lottie' }),
    f('frames', 'ints', { needed: true }),
  ],
  'table-widgets': [
    f('view', 'viewChoice', { needed: true }),
    f('icons', 'text', { more: true }),
    f('field', 'valueOrSetting', { needed: true }),
    f('place', 'choiceOrSetting', { options: ['top', 'side'] }),
    f('seen', 'choiceOrSetting', { options: ['all', 'gm'] }),
  ],
  content: [
    f('label', 'said', { needed: true }),
    f('tables', 'json', { more: true }),
    f('effects', 'json', { more: true }),
    f('records', 'json', { more: true }),
    f('blocks', 'json', { more: true }),
  ],
  backdrops: [
    f('label', 'said', { needed: true }),
    f('art', 'file', { needed: true, assets: 'image' }),
    f('cell', 'int', { least: 8, more: true }),
  ],
};

export const fits = (kind: AssetKind, type: ModuleAsset['type']): boolean =>
  kind === 'any' || (kind === 'lottie' ? type === 'lottie' : kind === 'audio' ? type.startsWith('audio') : kind === 'image' ? type.startsWith('image') : true);

export const getAt = (element: Element, path: readonly string[]): unknown => {
  let at: unknown = element;
  for (const step of path) {
    if (!at || typeof at !== 'object') return undefined;
    at = (at as Record<string, unknown>)[step];
  }
  return at;
};

export const setAt = (element: Element, path: readonly string[], value: unknown): Element => {
  const [head, ...rest] = path;
  if (head === undefined) return element;
  if (!rest.length) return { ...element, [head]: value };
  const inner = element[head] && typeof element[head] === 'object' ? element[head] as Element : {};
  return { ...element, [head]: setAt(inner, rest, value) };
};
