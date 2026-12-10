import type { EmittedEvent } from '../engine/rule.ts';

export interface Change { tag: string; from: unknown; to: unknown; sheetId?: string }

export interface Stop { step: string | number; type: string; reason?: string; note?: string }

export type Would =
  | { effect: string; amount?: number; tags: string[]; values: Record<string, number | string | boolean> }
  | { field: string; direction: string; amount?: number }
  | { status: string; mode: string }
  | { roll: string; tags: string[] };

export interface World { label: string; trace: Record<string, unknown>[]; would: Would[] }

export interface Report {
  kind: 'effect' | 'cost' | 'moment';
  effect: string;
  from: string;
  label: string;
  reply: boolean;
  trace: Record<string, unknown>[];
  stopped: Stop | null;
  changes: Change[];
  effects: string[];
  removed: string[];
  spent: string[];
  emitted: EmittedEvent[];
  reactions?: Report[];
  would?: Would[];
  worlds?: World[];
  shows?: Show[];
}

export interface Show { fx: string; own?: string; from: string | null; to: string[] }

export interface CardDie { value: number; was?: number }

export interface CardAdd { label: string; value: number; dice?: { sides: number; value: number }[] }

export interface CardLanded { label: string; amount?: string; details: string[] }

export interface CardRoll {
  kind: 'roll';
  title: string;
  dice: CardDie[];
  kept?: number;
  hits?: number;
  edits: string[];
  adds: CardAdd[];
  bonus?: { label?: string; value: number };
  total: number;
  parts: { label: string; value: number }[];
  verdict?: string;
  judged?: { threshold?: number; success?: boolean; margin?: number; degree?: string };
  gone?: string;
}

export type CardRow = CardRoll | { kind: 'text'; text: string; outcome?: true } | { kind: 'landed'; items: CardLanded[] };

export interface Card { rows: CardRow[] }

export type Entry =
  | { fromId: string; toId: string; report: Report; hidden?: boolean }
  | { text: string; hidden?: boolean; card?: Card };

export const isText = (entry: Entry): entry is { text: string; hidden?: boolean; card?: Card } => 'text' in entry;

export function showsIn(entries: readonly Entry[]): Show[] {
  const out: Show[] = [];
  const walk = (report: Report): void => { out.push(...(report.shows ?? [])); for (const one of report.reactions ?? []) walk(one); };
  for (const entry of entries) if (!isText(entry)) walk(entry.report);
  return out;
}
