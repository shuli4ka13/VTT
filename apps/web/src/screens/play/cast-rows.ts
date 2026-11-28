import { isDesk, isGroup } from '@vtt/engine';
import type { Sheet, SceneState } from '@vtt/schema';

export interface Standing { sheet: Sheet; hidden: boolean }

export interface CastRows { top: Standing[]; bottom: Standing[] }

export const DENSE_FROM = 4;

export const isDense = (row: readonly unknown[]): boolean => row.length > DENSE_FROM;

export function castRows(input: {
  sheets: readonly Sheet[];
  scene: SceneState | null | undefined;
  members: readonly { role?: string; sheetId?: string | null }[];
  gm: boolean;
}): CastRows {
  const { sheets, scene, members, gm } = input;
  const out: CastRows = { top: [], bottom: [] };
  const people = sheets.filter(sheet => !isDesk(sheet));
  if (!scene) {
    const played = new Set(members.map(member => member.sheetId).filter((id): id is string => Boolean(id)));
    for (const sheet of people) (played.has(sheet.id) ? out.bottom : out.top).push({ sheet, hidden: false });
    return out;
  }
  const party = new Set(members.filter(member => member.role !== 'gm').map(member => member.sheetId).filter((id): id is string => Boolean(id)));
  const byId = new Map(people.map(sheet => [sheet.id, sheet]));
  const cast = new Map(scene.cast.map(entry => [entry.sheet, entry]));
  const placed = new Set<string>();
  const put = (row: Standing[], sheet: Sheet, hidden: boolean) => {
    if (placed.has(sheet.id)) return;
    if (hidden && !gm) return;
    placed.add(sheet.id);
    row.push({ sheet, hidden });
  };
  for (const sheet of people) if (party.has(sheet.id)) put(out.bottom, sheet, false);
  for (const sheet of people) if (!cast.has(sheet.id) && !party.has(sheet.id) && isGroup(sheet, sheets)) put(out.bottom, sheet, false);
  for (const entry of scene.cast) {
    const sheet = byId.get(entry.sheet);
    if (!sheet) continue;
    put(entry.as === 'pc' ? out.bottom : out.top, sheet, entry.hidden === true);
  }
  return out;
}

export const onSceneIds = (rows: CastRows): Set<string> =>
  new Set([...rows.top, ...rows.bottom].map(one => one.sheet.id));
