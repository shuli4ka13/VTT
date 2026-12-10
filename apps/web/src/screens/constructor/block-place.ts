import { placeBlock } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { moveInOutline } from './block-outline.tsx';

export interface Spot { target: string; where: 'before' | 'after' }

export interface Place { page?: string | undefined; spot: Spot | null }

export function putBlock(draft: System, key: string, place: Place): void {
  if (place.spot) { placeBlock(draft, key, place.spot.target, place.spot.where); return; }
  if (place.page) moveInOutline(draft, key, `page:${place.page}`, true);
}
