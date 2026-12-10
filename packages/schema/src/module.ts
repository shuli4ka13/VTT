import { z } from 'zod';
import { controlKind, moduleUse } from './world.ts';

declare class TextDecoder { constructor(label?: string, options?: { fatal?: boolean }); decode(input?: Uint8Array): string }

const ID_PART = '[a-z0-9]+(?:-[a-z0-9]+)*';
export const MODULE_ID = new RegExp(`^${ID_PART}\\/${ID_PART}$`, 'u');
export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const ELEMENT_KEY = /^[a-z][a-z0-9_]*$/u;

export const LEVELS = ['system', 'room', 'personal'] as const;
export type ModuleLevel = typeof LEVELS[number];

export const ASSET_TYPES = ['lottie', 'image/png', 'image/webp', 'image/svg+xml', 'audio/ogg', 'audio/mpeg'] as const;
export type AssetType = typeof ASSET_TYPES[number];

export const LIMITS = { asset: 2 * 1024 * 1024, lottie: 500 * 1024, module: 20 * 1024 * 1024, perRoom: 20 } as const;

const said = z.object({ ru: z.string().min(1).max(200), en: z.string().min(1).max(200) }).strict();
const saidLong = z.object({ ru: z.string().min(1).max(2000), en: z.string().min(1).max(2000) }).strict();
const elementKey = z.string().regex(ELEMENT_KEY).max(64);
const assetPath = z.string().min(1).max(200).regex(/^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*(?:\/[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*)*$/u);
const settingRef = z.object({ setting: elementKey }).strict();

export const moduleAsset = z.object({
  path: assetPath,
  type: z.enum(ASSET_TYPES),
  size: z.number().int().nonnegative().optional(),
  hash: z.string().regex(/^[a-f0-9]{64}$/u).optional(),
}).strict();

const fxKinds = ['on-target', 'projectile', 'area', 'on-actor'] as const;

const fxElement = z.object({
  key: elementKey, label: said.optional(), file: assetPath, kind: z.enum(fxKinds),
  ms: z.number().int().min(100).max(10_000), sound: assetPath.optional(),
}).strict();
const diceSkin = z.object({
  key: elementKey, die: z.string().regex(/^d\d{1,3}$/u), faces: z.array(assetPath).min(2).max(100).optional(), roll: assetPath.optional(),
}).strict();
const tokenStyle = z.object({
  key: elementKey, frame: assetPath.optional(),
  bar: z.object({ color: z.string().regex(/^#[0-9a-f]{6}$/iu).optional(), height: z.number().int().min(2).max(16).optional() }).strict().optional(),
  icons: z.record(z.string().min(1), assetPath).optional(),
}).strict();
const counterIcons = z.object({ key: elementKey, full: assetPath, empty: assetPath, spend: assetPath.optional() }).strict();
const valueAnimation = z.object({ key: elementKey, file: assetPath, frames: z.array(z.number().int().nonnegative()).min(2).max(101) }).strict();
const tableWidget = z.object({
  key: elementKey, view: controlKind, icons: z.string().min(1).optional(),
  field: z.union([z.string().min(1), settingRef]),
  place: z.union([z.enum(['top', 'side']), settingRef]).optional(),
  seen: z.union([z.enum(['all', 'gm']), settingRef]).optional(),
}).strict();
const contentPack = z.object({
  key: elementKey, label: said,
  tables: z.record(z.string(), z.unknown()).optional(),
  effects: z.record(z.string(), z.unknown()).optional(),
  records: z.array(z.object({ id: z.string().min(1) }).passthrough()).optional(),
  blocks: z.array(z.object({ key: z.string().min(1) }).passthrough()).optional(),
}).strict();
const backdropPack = z.object({ key: elementKey, label: said, art: assetPath, cell: z.number().int().min(8).max(512).optional() }).strict();

export interface PointSpec {
  element: z.ZodType;
  levels: readonly ModuleLevel[];
  shows: boolean;
  files: (element: Record<string, unknown>) => string[];
}

const listed = (...keys: string[]) => (element: Record<string, unknown>): string[] =>
  keys.flatMap(key => {
    const value = element[key];
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.filter((one): one is string => typeof one === 'string');
    if (value && typeof value === 'object' && key === 'icons') return Object.values(value).filter((one): one is string => typeof one === 'string');
    return [];
  });

export const POINTS: Record<string, PointSpec> = {
  fx: { element: fxElement, levels: ['system', 'room'], shows: true, files: listed('file', 'sound') },
  'dice-skins': { element: diceSkin, levels: ['personal'], shows: true, files: listed('faces', 'roll') },
  'token-style': { element: tokenStyle, levels: ['system', 'room', 'personal'], shows: true, files: listed('frame', 'icons') },
  'counter-icons': { element: counterIcons, levels: ['system', 'room'], shows: true, files: listed('full', 'empty', 'spend') },
  'value-animation': { element: valueAnimation, levels: ['system', 'room'], shows: true, files: listed('file') },
  'table-widgets': { element: tableWidget, levels: ['system', 'room'], shows: true, files: () => [] },
  content: { element: contentPack, levels: ['system'], shows: false, files: () => [] },
  backdrops: { element: backdropPack, levels: ['system', 'room'], shows: true, files: listed('art') },
};

export const SETTING_TYPES = ['number', 'toggle', 'choice', 'color', 'text', 'system-field', 'asset'] as const;

export const moduleSetting = z.object({
  key: elementKey,
  type: z.enum(SETTING_TYPES),
  label: said.optional(),
  level: z.enum(['system', 'room']),
  personal: z.boolean().optional(),
  default: z.union([z.number(), z.boolean(), z.string()]).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().positive().optional(),
  options: z.array(z.union([z.string().min(1), z.object({ value: z.string().min(1), label: said }).strict()])).min(1).optional(),
  lives: z.array(z.enum(['sheet', 'desk', 'group'])).min(1).optional(),
  asset: z.enum(ASSET_TYPES).optional(),
}).strict();

export const moduleManifest = z.object({
  id: z.string().regex(MODULE_ID).max(80),
  version: z.string().regex(SEMVER),
  name: said,
  description: saidLong,
  core: z.string().min(1).max(80),
  system: z.object({ id: z.string().min(1).max(80), range: z.string().min(1).max(80) }).strict().optional(),
  levels: z.array(z.enum(LEVELS)).min(1),
  requires: z.array(z.object({ id: z.string().regex(MODULE_ID), range: z.string().min(1).max(80) }).strict()).optional(),
  provides: z.record(z.string(), z.array(z.record(z.string(), z.unknown())).min(1)),
  settings: z.array(moduleSetting).optional(),
  assets: z.array(moduleAsset).optional(),
  license: z.string().min(1).max(80),
}).strict();

export type ModuleManifest = z.infer<typeof moduleManifest>;
export type ModuleSetting = z.infer<typeof moduleSetting>;
export type ModuleAsset = z.infer<typeof moduleAsset>;

export type ModuleProblemCode =
  | 'schema' | 'point' | 'level' | 'element' | 'file' | 'setting' | 'prefix' | 'duplicate' | 'range'
  | 'size' | 'sniff' | 'svg' | 'lottie' | 'limit';

export interface ModuleProblem { code: ModuleProblemCode; path: string; detail?: string }

const parts = (version: string): number[] | null => {
  const found = SEMVER.exec(version);
  return found ? [Number(found[1]), Number(found[2]), Number(found[3])] : null;
};

const compare = (a: number[], b: number[]): number => {
  for (let i = 0; i < 3; i += 1) if (a[i]! !== b[i]!) return a[i]! < b[i]! ? -1 : 1;
  return 0;
};

const looseParts = (text: string): { at: number[]; given: number } | null => {
  const found = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?$/u.exec(text);
  if (!found) return null;
  return { at: [Number(found[1]), Number(found[2] ?? 0), Number(found[3] ?? 0)], given: found[3] !== undefined ? 3 : found[2] !== undefined ? 2 : 1 };
};

const ceiling = (op: '^' | '~', want: { at: number[]; given: number }): number[] => {
  const [major, minor, patch] = want.at as [number, number, number];
  if (op === '~') return want.given === 1 ? [major + 1, 0, 0] : [major, minor + 1, 0];
  if (major > 0 || want.given === 1) return [major + 1, 0, 0];
  if (minor > 0 || want.given === 2) return [0, minor + 1, 0];
  return [0, 0, patch + 1];
};

export function validRange(range: string): boolean {
  return range.trim().split(/\s+/u).every(one => one === '*' || /^(?:>=|<=|>|<|=|\^|~)?\d+(?:\.\d+){0,2}$/u.test(one));
}

export function satisfies(version: string, range: string): boolean {
  const have = parts(version);
  if (!have || !validRange(range)) return false;
  return range.trim().split(/\s+/u).every(term => {
    if (term === '*') return true;
    const found = /^(>=|<=|>|<|=|\^|~)?(.+)$/u.exec(term)!;
    const op = found[1] ?? '=';
    const want = looseParts(found[2]!)!;
    const order = compare(have, want.at);
    if (op === '>=') return order >= 0;
    if (op === '>') return order > 0;
    if (op === '<=') return order <= 0;
    if (op === '<') return order < 0;
    if (op === '^' || op === '~') return order >= 0 && compare(have, ceiling(op, want)) < 0;
    return order === 0;
  });
}

export const prefixOf = (id: string): string => `m_${id.replace(/-/gu, '_').replace('/', '__')}__`;

export const moduleRef = (id: string, key: string): string => `${id}:${key}`;

export function splitRef(ref: string): { id: string; key: string } | null {
  const at = ref.lastIndexOf(':');
  if (at < 0) return null;
  const id = ref.slice(0, at);
  const key = ref.slice(at + 1);
  return MODULE_ID.test(id) && ELEMENT_KEY.test(key) ? { id, key } : null;
}

const pathOf = (issue: { path: PropertyKey[] }): string => issue.path.map(String).join('.');

export function checkManifest(raw: unknown, engine?: string): { manifest: ModuleManifest | null; problems: ModuleProblem[] } {
  const parsed = moduleManifest.safeParse(raw);
  if (!parsed.success) return { manifest: null, problems: parsed.error.issues.map(issue => ({ code: 'schema', path: pathOf(issue), detail: issue.message })) };
  const manifest = parsed.data;
  const problems: ModuleProblem[] = [];
  if (!validRange(manifest.core)) problems.push({ code: 'range', path: 'core', detail: manifest.core });
  else if (engine && !satisfies(engine, manifest.core)) problems.push({ code: 'range', path: 'core', detail: engine });
  if (manifest.system && !validRange(manifest.system.range)) problems.push({ code: 'range', path: 'system.range', detail: manifest.system.range });
  for (const [at, need] of (manifest.requires ?? []).entries()) if (!validRange(need.range)) problems.push({ code: 'range', path: `requires.${at}.range`, detail: need.range });
  const files = new Map((manifest.assets ?? []).map(asset => [asset.path, asset]));
  const settings = new Map((manifest.settings ?? []).map(setting => [setting.key, setting]));
  const seenSettings = new Set<string>();
  for (const [at, setting] of (manifest.settings ?? []).entries()) {
    if (seenSettings.has(setting.key)) problems.push({ code: 'duplicate', path: `settings.${at}.key`, detail: setting.key });
    seenSettings.add(setting.key);
    if (setting.type === 'choice' && !setting.options) problems.push({ code: 'setting', path: `settings.${at}.options` });
    if (setting.type === 'system-field' && !setting.lives) problems.push({ code: 'setting', path: `settings.${at}.lives` });
    if (setting.type === 'asset' && !setting.asset) problems.push({ code: 'setting', path: `settings.${at}.asset` });
    if (setting.default !== undefined && !fitsSetting(setting, setting.default)) problems.push({ code: 'setting', path: `settings.${at}.default` });
    else if (setting.type === 'asset' && typeof setting.default === 'string' && files.get(setting.default)?.type !== setting.asset) problems.push({ code: 'setting', path: `settings.${at}.default` });
  }
  const seenPaths = new Set<string>();
  for (const [at, asset] of (manifest.assets ?? []).entries()) {
    if (seenPaths.has(asset.path)) problems.push({ code: 'duplicate', path: `assets.${at}.path`, detail: asset.path });
    seenPaths.add(asset.path);
  }
  const prefix = prefixOf(manifest.id);
  for (const [point, elements] of Object.entries(manifest.provides)) {
    const spec = POINTS[point];
    if (!spec) { problems.push({ code: 'point', path: `provides.${point}`, detail: point }); continue; }
    if (!spec.levels.some(level => manifest.levels.includes(level))) problems.push({ code: 'level', path: `provides.${point}`, detail: spec.levels.join(', ') });
    const keys = new Set<string>();
    for (const [index, element] of elements.entries()) {
      const where = `provides.${point}.${index}`;
      const checked = spec.element.safeParse(element);
      if (!checked.success) { for (const issue of checked.error.issues) problems.push({ code: 'element', path: `${where}.${pathOf(issue)}`, detail: issue.message }); continue; }
      const key = String(element.key);
      if (keys.has(key)) problems.push({ code: 'duplicate', path: `${where}.key`, detail: key });
      keys.add(key);
      for (const file of spec.files(element)) if (!files.has(file)) problems.push({ code: 'file', path: where, detail: file });
      for (const [name, value] of Object.entries(element)) {
        if (value && typeof value === 'object' && 'setting' in value && !settings.has(String((value as { setting: unknown }).setting))) {
          problems.push({ code: 'setting', path: `${where}.${name}`, detail: String((value as { setting: unknown }).setting) });
        }
      }
      if (point === 'content') {
        const pack = element as { tables?: object; effects?: object; records?: { id: string }[]; blocks?: { key: string }[] };
        const owned = [
          ...Object.keys(pack.tables ?? {}).map(one => ['tables', one] as const),
          ...Object.keys(pack.effects ?? {}).map(one => ['effects', one] as const),
          ...(pack.records ?? []).map(one => ['records', one.id] as const),
          ...(pack.blocks ?? []).map(one => ['blocks', one.key] as const),
        ];
        for (const [kind, key] of owned) if (!key.startsWith(prefix)) problems.push({ code: 'prefix', path: `${where}.${kind}.${key}`, detail: prefix });
      }
    }
  }
  return { manifest, problems };
}

export function fitsSetting(setting: ModuleSetting, value: unknown): boolean {
  switch (setting.type) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        && (setting.min === undefined || value >= setting.min) && (setting.max === undefined || value <= setting.max);
    case 'toggle': return typeof value === 'boolean';
    case 'choice': return typeof value === 'string' && (setting.options ?? []).some(one => (typeof one === 'string' ? one : one.value) === value);
    case 'color': return typeof value === 'string' && /^#[0-9a-f]{6}$/iu.test(value);
    case 'text': return typeof value === 'string' && value.length <= 200;
    case 'system-field': return typeof value === 'string' && value.length > 0 && value.length <= 200;
    case 'asset': return typeof value === 'string' && value.length > 0 && value.length <= 200;
  }
}

export function settingValue(setting: ModuleSetting, layers: { personal?: Record<string, unknown>; room?: Record<string, unknown>; system?: Record<string, unknown> }): unknown {
  const take = (from?: Record<string, unknown>) => (from && setting.key in from && fitsSetting(setting, from[setting.key]) ? from[setting.key] : undefined);
  return (setting.personal ? take(layers.personal) : undefined)
    ?? (setting.level === 'room' ? take(layers.room) : undefined)
    ?? take(layers.system)
    ?? setting.default;
}

const starts = (bytes: Uint8Array, sign: number[], from = 0): boolean => sign.every((one, at) => bytes[from + at] === one);

export function sniff(bytes: Uint8Array): AssetType | null {
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts(bytes, [0x52, 0x49, 0x46, 0x46]) && starts(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  if (starts(bytes, [0x4f, 0x67, 0x67, 0x53])) return 'audio/ogg';
  if (starts(bytes, [0x49, 0x44, 0x33]) || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) return 'audio/mpeg';
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).replace(/^﻿/u, '').trimStart();
  if (head.startsWith('<?xml') || head.startsWith('<svg') || head.startsWith('<!--')) return /<svg[\s>]/u.test(new TextDecoder().decode(bytes)) ? 'image/svg+xml' : null;
  if (head.startsWith('{')) return 'lottie';
  return null;
}

const NAMED = /&(?!(?:amp|lt|gt|quot|apos);)/iu;

function urlOutside(text: string): boolean {
  const lower = text.toLowerCase();
  const blank = (at: number): boolean => at < lower.length && lower[at]!.trim() === '';
  for (let at = lower.indexOf('url('); at !== -1; at = lower.indexOf('url(', at + 4)) {
    let next = at + 4;
    while (blank(next)) next += 1;
    if (lower[next] === '"' || lower[next] === "'") next += 1;
    while (blank(next)) next += 1;
    if (next < lower.length && lower[next] !== '#' && lower[next] !== ')') return true;
  }
  return false;
}

export function svgProblems(text: string): string[] {
  const out: string[] = [];
  const tag = (name: string) => new RegExp(`<\\s*(?:[\\w.-]+:)?${name}[\\s/>]`, 'iu');
  if (tag('script').test(text)) out.push('script');
  if (tag('foreignObject').test(text)) out.push('foreignObject');
  if (tag('(?:set|animate|animateTransform|animateMotion)').test(text) && /attributeName\s*=\s*["']\s*(?:[\w.-]+:)?href/iu.test(text)) out.push('animate href');
  if (/\s(?:[\w.-]+:)?on[a-z]+\s*=/iu.test(text)) out.push('on*');
  for (const found of text.matchAll(/(?<![\w.-])(?:[\w.-]+:)?href\s*=\s*["']\s*([^"']*)["']/giu)) {
    if (!found[1]!.startsWith('#')) out.push('href');
  }
  if (urlOutside(text)) out.push('url');
  if (/@import/iu.test(text)) out.push('@import');
  if (/javascript:/iu.test(text)) out.push('javascript');
  if (/<!(?:ENTITY|DOCTYPE)/iu.test(text)) out.push('entity');
  if (NAMED.test(text) || /\\[0-9a-f]/iu.test(text)) out.push('escape');
  return [...new Set(out)];
}

export function lottieProblems(json: unknown): string[] {
  const out = new Set<string>();
  if (!json || typeof json !== 'object' || !('layers' in json) || !Array.isArray((json as { layers: unknown }).layers)) return ['shape'];
  const stack: { node: unknown; depth: number }[] = [{ node: json, depth: 0 }];
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    if (depth > 64) { out.add('depth'); break; }
    if (Array.isArray(node)) { for (const one of node) stack.push({ node: one, depth: depth + 1 }); continue; }
    if (!node || typeof node !== 'object') continue;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'x' && typeof value === 'string') out.add('expression');
      stack.push({ node: value, depth: depth + 1 });
    }
  }
  for (const font of (json as { fonts?: { list?: { fPath?: unknown }[] } }).fonts?.list ?? []) {
    if (typeof font.fPath === 'string' && font.fPath && !font.fPath.startsWith('data:')) out.add('link');
  }
  for (const asset of (json as { assets?: { u?: unknown; p?: unknown }[] }).assets ?? []) {
    const path = typeof asset.p === 'string' ? asset.p : '';
    const base = typeof asset.u === 'string' ? asset.u : '';
    if (path && !path.startsWith('data:')) out.add('link');
    if (base && !base.startsWith('data:')) out.add('link');
  }
  return [...out];
}

export function checkAsset(asset: ModuleAsset, bytes: Uint8Array): ModuleProblem[] {
  const at = `assets.${asset.path}`;
  if (bytes.byteLength > LIMITS.asset) return [{ code: 'size', path: at, detail: String(bytes.byteLength) }];
  const kind = sniff(bytes);
  if (kind !== asset.type) return [{ code: 'sniff', path: at, detail: kind ?? '' }];
  if (kind === 'image/svg+xml') {
    const found = svgProblems(new TextDecoder().decode(bytes));
    return found.length ? [{ code: 'svg', path: at, detail: found.join(', ') }] : [];
  }
  if (kind === 'lottie') {
    if (bytes.byteLength > LIMITS.lottie) return [{ code: 'size', path: at, detail: String(bytes.byteLength) }];
    let json: unknown;
    try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { return [{ code: 'lottie', path: at, detail: 'json' }]; }
    const found = lottieProblems(json);
    return found.length ? [{ code: 'lottie', path: at, detail: found.join(', ') }] : [];
  }
  return [];
}

export interface ModuleReset {
  id: string;
  name: { ru: string; en: string };
  key: string;
  label: { ru: string; en: string };
  level: 'room' | 'personal';
  by?: string;
}

export { moduleUse };
export type { ModuleUse } from './world.ts';
