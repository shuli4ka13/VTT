import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { joinBooks } from '@vtt/engine';
import type { Compendium } from '@vtt/schema';

export function sampleFile(name: string): any {
  const raw = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../samples/${name}.world.json`, import.meta.url)), 'utf8'));
  const { books = [], ...rest } = raw as { books?: { compendium: Compendium }[]; compendium: Compendium };
  return books.length ? { ...rest, compendium: joinBooks([raw.compendium, ...books.map(book => book.compendium)]) } : rest;
}
