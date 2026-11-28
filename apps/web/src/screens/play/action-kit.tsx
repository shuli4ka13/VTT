import { availableActions, costRefusal, fieldsOf, circleOf, isNoteField } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { Chip } from '../../ui/primitives.tsx';
import type { ActionRequest } from './action-form.tsx';

export { NOBODY } from '@vtt/engine';

export const isBlind = (system: System, leading: boolean): boolean =>
  !leading && fieldsOf(system).some(field => circleOf(field) === 'gm' && !isNoteField(field));

export function claimsOf(actorId: string, targets: Sheet[], mine: string[], theirs: string[]): { claims?: Record<string, string[]> } {
  const claims: Record<string, string[]> = {};
  if (mine.length) claims[actorId] = [...mine];
  if (theirs.length) for (const sheet of targets) claims[sheet.id] = [...new Set([...(claims[sheet.id] ?? []), ...theirs])];
  return Object.keys(claims).length ? { claims } : {};
}

export const listActions = (room: RoomState, sender: Sheet): { id: string; label: string; manual?: string }[] => {
  try { return availableActions(sender, { system: room.system, compendium: room.compendium }); } catch { return []; }
};

export const unpaidWhy = (room: RoomState, fromId: string, toIds: string[], actionId: string, inputs?: ActionRequest['inputs']): string | null => costRefusal(
  { system: room.system as System, compendium: room.compendium, clock: room.clock ?? null }, room.sheets,
  { actionId, fromId, toIds, ...(inputs ? { inputs } : {}) });

export function ClaimWordsRow({ label, words, picked, onToggle }: {
  label: string;
  words: [string, string][];
  picked: string[];
  onToggle: (key: string) => void;
}) {
  return (
    <div className="inline inline--tight">
      <span className="faint">{label}:</span>
      {words.map(([key, word]) => (
        <Chip key={key} active={picked.includes(key)} onClick={() => onToggle(key)}>
          {word}
        </Chip>
      ))}
    </div>
  );
}
