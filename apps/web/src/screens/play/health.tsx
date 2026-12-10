import { closedOf, healthSteps, sideOf } from '@vtt/engine';
import type { HealthDigest, RoomState, Sheet, System } from '@vtt/schema';
import { actingRules } from '../../engine/rules.ts';
import { useSession } from '../../store/session.ts';
import { useT } from '../../i18n/play.ts';

export type Tone = 'good' | 'warn' | 'bad' | 'muted';

export function sceneRoom(room: RoomState) {
  const rules = actingRules(room);
  return {
    system: room.system as System,
    sheets: room.sheets,
    members: room.members.map(member => ({ sheetId: member.sheetId ?? null })),
    scene: room.scene ?? null,
    health: rules.health,
    looks: rules.looks,
  };
}

export function viewerOf(room: RoomState, userId: string): { gm: boolean; sheetId: string | null } {
  const me = room.members.find(member => member.userId === userId);
  return { gm: me?.role === 'gm', sheetId: me?.sheetId ?? null };
}

export function digestOf(room: RoomState, sheetId: string): HealthDigest | null {
  if (!room.scene) return null;
  return room.health?.[sheetId] ?? null;
}

export function shownDigest(room: RoomState, userId: string, sheetId: string): HealthDigest | null {
  return seenAsOther(room, userId, sheetId) ? digestOf(room, sheetId) : null;
}

export function closedTags(room: RoomState, userId: string, sheetId: string): ReadonlySet<string> {
  if (!room.scene) return new Set();
  return closedOf(sceneRoom(room), viewerOf(room, userId), sheetId).tags;
}

export function seenAsOther(room: RoomState, userId: string, sheetId: string): boolean {
  if (!room.scene) return false;
  const side = sideOf(sceneRoom(room), viewerOf(room, userId), sheetId);
  return side === 'ally' || side === 'foe' || side === 'npc';
}

export function toneOf(system: System, step: { key: string; at: number }): Tone {
  let all: ReturnType<typeof healthSteps> = [];
  try { all = healthSteps(system); } catch { all = []; }
  const one = all.find(entry => entry.step.key === step.key) ?? all[step.at];
  if (!one) return 'muted';
  if (one.state !== null) return 'bad';
  const ladder = all.filter(entry => entry.state === null && entry.from !== null).map(entry => entry.from as number).sort((x, y) => y - x);
  const rank = one.from === null ? -1 : ladder.indexOf(one.from);
  if (rank < 0 || ladder.length < 2) return rank === 0 ? 'good' : 'muted';
  if (rank === 0) return 'good';
  if (rank === ladder.length - 1) return 'bad';
  return 'warn';
}

export function HealthLine({ room, sheet }: { room: RoomState; sheet: Sheet }) {
  const t = useT('play');
  const userId = useSession(s => s.userId);
  const digest = shownDigest(room, userId, sheet.id);
  if (!digest) return null;
  const parts: string[] = [];
  if (digest.value !== undefined) parts.push(digest.max !== undefined ? t('health.of', { value: digest.value, max: digest.max }) : String(digest.value));
  if (digest.share !== undefined && digest.value === undefined) parts.push(t('health.share', { n: digest.share }));
  if (digest.step) parts.push(digest.step.label);
  if (!parts.length) return null;
  const tone = digest.step ? toneOf(room.system as System, digest.step) : 'muted';
  return (
    <div className="health-line">
      {digest.step ? <span className={`health-dot health-dot--${tone}`} aria-hidden="true" /> : null}
      <span>{t('health.line', { words: parts.join(' · ') })}</span>
    </div>
  );
}
