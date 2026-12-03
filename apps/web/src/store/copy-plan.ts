import { copyWorld, publishCompendium } from '../api/client.ts';

export type CopyPlan = {
  books: { from: string; to: string; title: string; published?: boolean }[];
  worlds: { id: string; title: string; compendiumIds: string[] }[];
};

const keyOf = (systemId: string): string => `vtt.copyPlan.${systemId}`;

export const planLeft = (plan: CopyPlan): { books: number; worlds: number } =>
  ({ books: plan.books.filter(book => !book.published).length, worlds: plan.worlds.length });

export function readPlan(systemId: string): CopyPlan | null {
  try {
    const raw = localStorage.getItem(keyOf(systemId));
    if (!raw) return null;
    const plan = JSON.parse(raw) as CopyPlan;
    const left = planLeft(plan);
    return left.books || left.worlds ? plan : null;
  } catch { return null; }
}

export function writePlan(systemId: string, plan: CopyPlan): void {
  const left = planLeft(plan);
  if (!left.books && !left.worlds) localStorage.removeItem(keyOf(systemId));
  else localStorage.setItem(keyOf(systemId), JSON.stringify(plan));
}

export async function runPlan(systemId: string, plan: CopyPlan): Promise<{ left: CopyPlan; troubles: string[] }> {
  const troubles: string[] = [];
  const books = await Promise.all(plan.books.map(async book => {
    if (book.published) return book;
    try {
      await publishCompendium(book.to);
      return { ...book, published: true };
    } catch (err) {
      troubles.push(`«${book.title}»: ${(err as Error).message}`);
      return book;
    }
  }));
  const worlds: CopyPlan['worlds'] = [];
  for (const world of plan.worlds) {
    const waiting = books.filter(book => world.compendiumIds.includes(book.from) && !book.published);
    if (waiting.length) { worlds.push(world); continue; }
    const ids = books.filter(book => world.compendiumIds.includes(book.from)).map(book => book.to);
    try {
      await copyWorld(world.id, world.title, systemId, ids);
    } catch (err) {
      worlds.push(world);
      troubles.push(`«${world.title}»: ${(err as Error).message}`);
    }
  }
  const left = { books, worlds };
  writePlan(systemId, left);
  return { left, troubles };
}
