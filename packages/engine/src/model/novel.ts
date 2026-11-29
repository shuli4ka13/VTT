import { isDesk } from '../engine/owners.ts';
import type { Sheet } from './types.ts';
import type { CastEntry, SceneRoom } from './scene.ts';

export interface NovelFrame { left: string[]; right: string[]; more: string[] }

export const NOVEL_SIDE = 3;

interface Standing { sheet: string; party: boolean; at?: 'left' | 'right'; out: boolean }

const isHolder = (sheet: Sheet, sheets: readonly Sheet[]): boolean => sheets.some(other => other.group === sheet.id);

export function novelCast(room: SceneRoom): Standing[] {
  const scene = room.scene;
  if (!scene) return [];
  const stands = (id: string): boolean => {
    const sheet = room.sheets.find(one => one.id === id);
    return Boolean(sheet && !isDesk(sheet) && !isHolder(sheet, room.sheets));
  };
  const played = new Set(room.members.filter(member => member.role !== 'gm' && member.sheetId).map(member => member.sheetId as string));
  const listed = new Set(scene.cast.map(entry => entry.sheet));
  const fromCast = (entry: CastEntry): Standing => ({
    sheet: entry.sheet, party: entry.as === 'pc' || played.has(entry.sheet),
    ...(entry.at ? { at: entry.at } : {}), out: Boolean((entry.hidden && !played.has(entry.sheet)) || entry.aside),
  });
  return [
    ...scene.cast.filter(entry => stands(entry.sheet)).map(fromCast),
    ...room.sheets.filter(sheet => played.has(sheet.id) && !listed.has(sheet.id) && stands(sheet.id)).map(sheet => ({ sheet: sheet.id, party: true, out: false })),
  ];
}

export function novelFrame(room: SceneRoom): NovelFrame {
  const all = novelCast(room);
  const left: string[] = [];
  const right: string[] = [];
  const seated = new Set<string>();
  const sit = (side: string[], id: string): void => { side.push(id); seated.add(id); };
  const inFrame = all.filter(one => !one.out);
  for (const one of inFrame) {
    if (!one.at) continue;
    const side = one.at === 'left' ? left : right;
    if (side.length < NOVEL_SIDE) sit(side, one.sheet);
  }
  for (const group of [inFrame.filter(one => !one.at && one.party), inFrame.filter(one => !one.at && !one.party)]) {
    for (const one of group) {
      const lean = left.length === right.length ? (one.party ? left : right) : left.length < right.length ? left : right;
      const side = lean.length < NOVEL_SIDE ? lean : lean === left ? right : left;
      if (side.length < NOVEL_SIDE) sit(side, one.sheet);
    }
  }
  return { left, right, more: all.filter(one => !seated.has(one.sheet)).map(one => one.sheet) };
}
