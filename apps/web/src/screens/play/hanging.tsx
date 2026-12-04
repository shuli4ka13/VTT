import type { RoomState, Sheet } from '@vtt/schema';
import { expiryWords, ruleSpanWords } from './clock-words.ts';
import { useT } from '../../i18n/play.ts';
import { StateIcon } from '../../ui/state-icon.tsx';
import { useTokenStyle } from './token-style.ts';

type Worn = NonNullable<Sheet['effects']>[number];

export interface HangingOne {
  key: string;
  entry: Worn;
  label: string;
  icon: string | undefined;
  description: string | undefined;
  held: string | null;
  left: string | null;
  reminder: string | null;
}

export function hangingOf(room: RoomState, sheet: Sheet): HangingOne[] {
  return (sheet.effects ?? []).map((entry, index) => {
    const effect = room.system.effects?.[entry.effectId];
    const left = expiryWords(entry, room.clock);
    return {
      key: `${entry.effectId}|${entry.inst ?? ''}|${index}`,
      entry,
      label: effect?.label ?? entry.effectId,
      icon: effect?.icon,
      description: effect?.description,
      held: entry.bond ? room.sheets.find(one => one.id === entry.bond!.sheet)?.name ?? null : null,
      left,
      reminder: left === null && room.solo ? ruleSpanWords(effect) : null,
    };
  });
}

export function Hanging({ room, sheet, compact, limit, onRemove, may }: {
  room: RoomState;
  sheet: Sheet;
  compact?: boolean;
  limit?: number;
  onRemove?: (entry: Worn) => void;
  may?: (entry: Worn) => boolean;
}) {
  const t = useT('play');
  const style = useTokenStyle(room, sheet.id);
  const list = hangingOf(room, sheet);
  if (!list.length) return compact ? null : <span className="faint">{t('hanging.none')}</span>;
  if (compact) {
    const newest = [...list].reverse();
    const shown = limit === undefined ? newest : newest.slice(0, limit);
    return (
      <span className="hang hang--compact">
        {shown.map(one => <StateIcon key={one.key} icon={one.icon} art={style.icons[one.entry.effectId]} label={one.label} left={one.left} size="token" />)}
        {limit !== undefined && newest.length > limit ? (
          <span className="state-icon state-icon--token state-icon--more" title={newest.slice(limit).map(one => one.label).join(', ')}>+{newest.length - limit}</span>
        ) : null}
      </span>
    );
  }
  return (
    <div className="hang">
      {list.map(one => (
        <div key={one.key} className="hang__row">
          <StateIcon icon={one.icon} label={one.label} size="row" decorative />
          <span className="hang__name">{one.label}</span>
          <span className="hang__left">{one.left ?? one.reminder ?? t('hanging.forever')}</span>
          {onRemove && (!may || may(one.entry)) ? (
            <button type="button" className="hang__x" title={t('hanging.remove')} aria-label={t('hanging.removeNamed', { name: one.label })} onClick={() => onRemove(one.entry)}>×</button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
