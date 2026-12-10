import type { Sun, SunBubble, SunKind, SunRay, SunRole } from '@vtt/engine';

export interface SunGroup { key: string; kind: SunKind; role: SunRole; items: SunBubble[]; label: string; more: number }

export interface Label { x: number; y: number; w: number; h: number; side: 'left' | 'right' }

export interface Placed {
  id: string;
  what: 'center' | 'ray' | 'group';
  x: number;
  y: number;
  r: number;
  ray?: SunRay;
  group?: SunGroup;
  label?: Label;
}

export interface SunLayout { placed: Placed[]; left: number; top: number; right: number; bottom: number }

export type Say = (group: SunGroup) => string;

export const CENTER_R = 70;
export const RAY_R = 39;
export const GAP = 6;
export const DOT_R = 14;
export const SPOKE = 50;
export const LABEL_MAX = 168;
const LABEL_H = 18;
const LABEL_GAP = 6;
const CHAR_W = 6.6;
const STEP = 4;
const SHOWN = 2;

const ORDER: readonly (readonly [SunRole, SunKind | null])[] = [
  ['reads', 'input'], ['reads', 'aside'], ['reads', 'field'], ['reads', 'state'], ['reads', 'result'], ['reads', 'value'],
  ['calls', null], ['meddle', null], ['gives', null], ['sets', 'tag'], ['sets', 'field'], ['sets', 'state'], ['sets', 'ask'], ['sets', 'stop'],
  ['stand', null],
];

const SPLIT: ReadonlySet<SunRole> = new Set<SunRole>(['calls', 'meddle', 'gives']);

const groupOf = (key: string, items: SunBubble[]): SunGroup => {
  const names = [...new Set(items.map(item => item.label))];
  return { key, kind: items[0]!.kind, role: items[0]!.role, items, label: names.slice(0, SHOWN).join(', '), more: Math.max(0, names.length - SHOWN) };
};

export function groupsOf(ray: SunRay): SunGroup[] {
  const out: SunGroup[] = [];
  const seams = (side: 'before' | 'after'): SunBubble[] => ray.bubbles.filter(one => one.role === 'seam' && (one.seam?.side ?? 'after') === side);
  const before = seams('before');
  if (before.length) out.push(groupOf('seam:before', before));
  const taken = new Set<SunBubble>();
  for (const [role, kind] of ORDER) {
    const items = ray.bubbles.filter(one => one.role === role && (kind === null || one.kind === kind) && !taken.has(one));
    if (!items.length) continue;
    items.forEach(item => taken.add(item));
    if (SPLIT.has(role)) items.slice(0, 3).forEach((item, at) => out.push(groupOf(`${role}:${at}`, at === 2 ? items.slice(2) : [item])));
    else out.push(groupOf(`${role}:${kind ?? 'all'}`, items));
  }
  const rest = ray.bubbles.filter(one => one.role !== 'seam' && !taken.has(one));
  if (rest.length) out.push(groupOf('rest', rest));
  const after = seams('after');
  if (after.length) out.push(groupOf('seam:after', after));
  return out;
}

const told: ReadonlySet<SunRole> = new Set<SunRole>(['meddle', 'seam', 'stand']);

export const plainSay: Say = group => (told.has(group.role) ? `${'·'.repeat(14)}${group.label}` : group.label + (group.more ? ` +${group.more}` : ''));

const labelOf = (x: number, y: number, r: number, text: string, side: 'left' | 'right'): Label => {
  const w = Math.min(LABEL_MAX, Math.ceil(text.length * CHAR_W) + 4);
  return { x: side === 'right' ? x + r + LABEL_GAP : x - r - LABEL_GAP - w, y: y - LABEL_H / 2, w, h: LABEL_H, side };
};

const rectsMeet = (a: Label, b: Label): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const rectCircle = (a: Label, c: { x: number; y: number; r: number }): boolean => {
  const nx = Math.max(a.x, Math.min(c.x, a.x + a.w));
  const ny = Math.max(a.y, Math.min(c.y, a.y + a.h));
  return Math.hypot(c.x - nx, c.y - ny) < c.r;
};

const clash = (one: Placed, other: Placed): boolean => {
  if (Math.hypot(one.x - other.x, one.y - other.y) < one.r + other.r - 0.5) return true;
  if (one.label && rectCircle(one.label, other)) return true;
  if (other.label && rectCircle(other.label, one)) return true;
  return Boolean(one.label && other.label && rectsMeet(one.label, other.label));
};

export function ringOf(count: number): number {
  const spoke = CENTER_R + RAY_R + SPOKE;
  if (count < 3) return spoke;
  return Math.max(spoke, (RAY_R + GAP / 2) / Math.sin(Math.PI / count));
}

export function layoutOf(sun: Sun, say: Say = plainSay): SunLayout {
  const count = sun.rays.length;
  const ring = ringOf(count);
  const placed: Placed[] = [{ id: 'center', what: 'center', x: 0, y: 0, r: CENTER_R }];
  const angleOf = (index: number): number => -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(1, count);
  sun.rays.forEach((ray, index) => {
    const angle = angleOf(index);
    placed.push({ id: ray.key, what: 'ray', x: Math.cos(angle) * ring, y: Math.sin(angle) * ring, r: RAY_R, ray });
  });
  sun.rays.forEach((ray, index) => {
    const angle = angleOf(index);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const side: 'left' | 'right' = cos < -0.05 ? 'left' : 'right';
    let edge = ring + RAY_R;
    for (const group of groupsOf(ray)) {
      const text = say(group);
      let distance = edge + GAP + DOT_R;
      const at = (): Placed => {
        const x = cos * distance;
        const y = sin * distance;
        return { id: `${ray.key}|${group.key}`, what: 'group', x, y, r: DOT_R, ray, group, label: labelOf(x, y, DOT_R, text, side) };
      };
      let spot = at();
      for (let tries = 0; tries < 400 && placed.some(other => clash(spot, other)); tries += 1) {
        distance += STEP;
        spot = at();
      }
      placed.push(spot);
      edge = distance + DOT_R;
    }
  });
  const lefts = placed.map(one => Math.min(one.x - one.r, one.label?.x ?? Infinity));
  const rights = placed.map(one => Math.max(one.x + one.r, one.label ? one.label.x + one.label.w : -Infinity));
  const tops = placed.map(one => Math.min(one.y - one.r, one.label?.y ?? Infinity));
  const bottoms = placed.map(one => Math.max(one.y + one.r, one.label ? one.label.y + one.label.h : -Infinity));
  return { placed, left: Math.min(...lefts), top: Math.min(...tops), right: Math.max(...rights), bottom: Math.max(...bottoms) };
}

export function overlaps(layout: SunLayout): [string, string][] {
  const out: [string, string][] = [];
  const outer = layout.placed.filter(one => one.what !== 'center');
  outer.forEach((a, i) => outer.slice(i + 1).forEach(b => {
    if (clash(a, b)) out.push([a.id, b.id]);
  }));
  return out;
}
