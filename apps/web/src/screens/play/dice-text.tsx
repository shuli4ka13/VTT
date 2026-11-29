import { Fragment, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { LogEntry, RoomState } from '@vtt/schema';
import { useRoom } from '../../store/room.ts';
import { useActive, elementsOf, pathUrl } from '../../store/modules.ts';
import type { Active } from '../../store/modules.ts';

export interface Skin { sides: number; faces: string[] }

export function skinsOf(actives: Active[], room: RoomState | null, from: string | undefined): Skin[] {
  if (!room || !from) return [];
  const owner = room.members.find(member => member.sheetId === from)?.userId;
  if (!owner) return [];
  const out: Skin[] = [];
  for (const found of elementsOf(actives, 'dice-skins')) {
    if (found.active.by !== owner || !Array.isArray(found.element.faces)) continue;
    const faces = (found.element.faces as unknown[]).map(path => pathUrl(found, path));
    if (faces.some(one => one === null)) continue;
    out.push({ sides: faces.length, faces: faces as string[] });
  }
  return out.sort((a, b) => a.sides - b.sides);
}

const LIST = /\[(\d+(?:, ?\d+)*)\]/gu;

export function drawDice(text: string, skins: Skin[]): ReactNode {
  if (!skins.length || !text.includes('[')) return text;
  const out: ReactNode[] = [];
  let at = 0;
  let n = 0;
  for (const found of text.matchAll(LIST)) {
    out.push(text.slice(at, found.index));
    out.push('[');
    found[1]!.split(/, ?/u).forEach((word, i) => {
      const value = Number(word);
      const skin = skins.find(one => one.sides >= value && value >= 1);
      if (i) out.push(', ');
      out.push(skin
        ? <img key={`d${n++}`} className="die-face" src={skin.faces[value - 1]} alt={word} draggable={false} />
        : <Fragment key={`d${n++}`}>{word}</Fragment>);
    });
    out.push(']');
    at = found.index! + found[0].length;
  }
  out.push(text.slice(at));
  return <>{out.map((one, i) => <Fragment key={i}>{one}</Fragment>)}</>;
}

export function useDiceText(entry: LogEntry): (text: string) => ReactNode {
  const room = useRoom(s => s.room);
  const actives = useActive();
  const skins = useMemo(() => skinsOf(actives, room, entry.from), [actives, room?.members, entry.from]);
  return text => drawDice(text, skins);
}
