import type { Sheet, Archived } from '@vtt/schema';
import { Card, CardHead, Button } from '../../ui/primitives.tsx';
import { tableSocket } from '../../api/socket.ts';
import { useT } from '../../i18n/play.ts';

export const valueWords = (value: Archived['value'], yes: string, no: string): string => {
  if (Array.isArray(value)) return value.map(one => valueWords(one, yes, no)).join(', ');
  if (typeof value === 'boolean') return value ? yes : no;
  return String(value);
};

export const shownArchive = (sheet: Sheet): Archived[] => (sheet.archive ?? []).filter(entry => entry.sees !== 'none');

export function ArchiveSection({ roomId, sheet, may }: { roomId: string; sheet: Sheet; may: boolean }) {
  const t = useT('play');
  const rows = shownArchive(sheet);
  if (rows.length === 0) return null;
  return (
    <Card className="archive">
      <CardHead title={t('archive.title')} />
      <span className="faint">{t('archive.hint')}</span>
      {rows.map(entry => (
        <div key={entry.tag} className="inline archive-row">
          <span>{entry.label}</span>
          <b className="archive-row__value">{valueWords(entry.value, t('archive.yes'), t('archive.no'))}</b>
          <span className="faint archive-row__why">{t(`archive.why.${entry.why}`)}</span>
          <span className="spacer" />
          {may ? <Button size="sm" variant="ghost" onClick={() => tableSocket.dropArchived(roomId, sheet.id, entry.tag)}>{t('archive.drop')}</Button> : null}
        </div>
      ))}
    </Card>
  );
}
