import dnd5eWorld from '../../../../samples/dnd5e.world.json' with { type: 'json' };
import cyberpunkWorld from '../../../../samples/cyberpunk.world.json' with { type: 'json' };
import age13World from '../../../../samples/13age.world.json' with { type: 'json' };
import bladesWorld from '../../../../samples/blades.world.json' with { type: 'json' };
import shadowrunWorld from '../../../../samples/shadowrun.world.json' with { type: 'json' };
import daggerheartWorld from '../../../../samples/daggerheart.world.json' with { type: 'json' };
import dnd5eLite from '../../../../samples/dnd5e.lite.world.json' with { type: 'json' };
import cyberpunkLite from '../../../../samples/cyberpunk.lite.world.json' with { type: 'json' };
import age13Lite from '../../../../samples/13age.lite.world.json' with { type: 'json' };
import bladesLite from '../../../../samples/blades.lite.world.json' with { type: 'json' };
import shadowrunLite from '../../../../samples/shadowrun.lite.world.json' with { type: 'json' };
import daggerheartLite from '../../../../samples/daggerheart.lite.world.json' with { type: 'json' };
import warhammerLite from '../../../../samples/warhammer.lite.world.json' with { type: 'json' };
import fabulaLite from '../../../../samples/fabula.lite.world.json' with { type: 'json' };
import { flattenSystem } from './inherit.ts';
import { bookView, joinBooks } from './book-view.ts';
import { withLibrary } from './owned.ts';
import type { System, Compendium, Sheet } from './types.ts';

export interface SampleBook {
  title: string;
  compendium: Compendium;
}

export interface SampleWorld {
  title: string;
  system: System;
  compendium: Compendium;
  main: Compendium;
  books: SampleBook[];
  sheets: Sheet[];
}

interface SampleFile {
  title: string;
  system: System;
  compendium: Compendium;
  books?: SampleBook[];
  sheets: Sheet[];
}

const loaded = (file: SampleFile): SampleWorld => {
  const { books = [], ...rest } = file;
  return { ...rest, compendium: books.length ? joinBooks([file.compendium, ...books.map(book => book.compendium)]) : file.compendium, main: file.compendium, books };
};

export const SAMPLE_WORLDS: SampleWorld[] = ([dnd5eWorld, cyberpunkWorld, age13World, bladesWorld, shadowrunWorld, daggerheartWorld] as unknown as SampleFile[]).map(loaded);

export const LITE_WORLDS: SampleWorld[] = ([dnd5eLite, cyberpunkLite, age13Lite, bladesLite, shadowrunLite, daggerheartLite, warhammerLite, fabulaLite] as unknown as SampleFile[]).map(loaded);

export const SAMPLE_SYSTEMS: System[] = SAMPLE_WORLDS.map(w => w.system);

export const PLAYABLE_WORLDS: SampleWorld[] = SAMPLE_WORLDS.map(
  world => {
    const flat = flattenSystem(world.system);
    return { ...world, system: bookView(flat, withLibrary(flat, world.compendium)) };
  },
);

export const PLAYABLE_SYSTEMS: System[] = PLAYABLE_WORLDS.map(world => world.system);
