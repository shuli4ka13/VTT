import { referencesOf } from '@vtt/engine';
import type { Sun } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { stepsOf } from '../carrier.ts';
import type { CarrierPart } from '../carrier.ts';
import { rayOfWhere } from './dock/index.tsx';

export interface Early { name: string; number: number; label: string }

const carrierOf = (part: string | undefined, handler: number | undefined): CarrierPart | null => {
  if (handler !== undefined) return part === undefined || part === 'handler' ? { part: 'handler', handler } : null;
  if (part === undefined || part === 'steps') return { part: 'steps' };
  return part === 'attach' || part === 'detach' ? { part } : null;
};

export function earlyReads(system: System, sun: Sun): Map<string, Early> {
  const out = new Map<string, Early>();
  const effect = system.effects?.[sun.effect];
  if (!effect) return out;
  for (const ref of referencesOf(system as never)) {
    const from = ref.from;
    if (ref.kind !== 'step' || from.effect !== sun.effect || from.step === undefined) continue;
    const at = carrierOf(from.part, from.handler);
    if (!at) continue;
    const steps = stepsOf(effect, at);
    const ids = steps.map(step => (step as { id?: unknown }).id);
    const giver = ids.indexOf(ref.key);
    if (giver <= from.step) continue;
    const readerKey = rayOfWhere(system, sun.effect, sun, from);
    const reader = sun.rays.find(one => one.key === readerKey);
    if (!reader?.span || out.has(reader.key)) continue;
    const { part, handler } = reader.span;
    const giverRay = sun.rays.find(ray => ray.span && ray.span.part === part && ray.span.handler === handler && ray.span.from <= giver && giver <= ray.span.to);
    if (!giverRay || giverRay.number <= reader.number) continue;
    out.set(reader.key, { name: String((steps[giver] as { label?: unknown }).label ?? ref.key), number: giverRay.number, label: giverRay.label });
  }
  return out;
}
