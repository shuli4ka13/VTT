import { useState } from 'react';
import { looksProblem, lookOf, LOOKS_MAX, LOOK_LABEL_MAX, LOOK_LINK_MAX } from '@vtt/engine';
import type { Sheet, SheetLook } from '@vtt/schema';
import { Card, CardHead, Button, Select } from '../../ui/primitives.tsx';
import { tableSocket } from '../../api/socket.ts';
import { useT } from '../../i18n/index.ts';
import { freshKey } from './fresh-key.ts';

interface Row { uid: number; id?: string; label: string; token: string; art: string }

const rowsOf = (sheet: Sheet): { rows: Row[]; active: number } => {
  const rows = (sheet.looks ?? []).map((look, uid) => ({ uid, id: look.id, label: look.label, token: look.token ?? '', art: look.art ?? '' }));
  const now = lookOf(sheet);
  return { rows, active: Math.max(0, rows.findIndex(row => row.id === now?.id)) };
};

const looksOf = (rows: Row[]): SheetLook[] => {
  const taken = new Set(rows.flatMap(row => (row.id ? [row.id] : [])));
  return rows.map(row => {
    let id = row.id;
    if (!id) {
      id = freshKey(row.label, taken, 'look');
      taken.add(id);
    }
    const token = row.token.trim();
    const art = row.art.trim();
    return { id, label: row.label.trim(), ...(token ? { token } : {}), ...(art ? { art } : {}) };
  });
};

export function LooksEditor({ roomId, sheet, byHealth }: { roomId: string; sheet: Sheet; byHealth?: string | null }) {
  const t = useT('sheet');
  const start = rowsOf(sheet);
  const [rows, setRows] = useState<Row[]>(start.rows);
  const [active, setActive] = useState<number>(start.rows[start.active]?.uid ?? 0);
  const [next, setNext] = useState(start.rows.length);
  const looks = looksOf(rows);
  const problem = rows.length ? looksProblem(looks) : null;
  const patch = (uid: number, change: Partial<Row>) => setRows(rows.map(row => (row.uid === uid ? { ...row, ...change } : row)));
  const activeAt = Math.max(0, rows.findIndex(row => row.uid === active));
  const save = () => tableSocket.setLooks(roomId, sheet.id, looks, looks[activeAt]?.id);
  return (
    <Card>
      <CardHead title={t('looks.title')} />
      {rows.length ? null : <span className="faint">{t('looks.empty')}</span>}
      {rows.map(row => (
        <div key={row.uid} className="looks-row">
          <input className="input" value={row.label} placeholder={t('looks.labelPh')} aria-label={t('looks.label')} onChange={e => patch(row.uid, { label: e.target.value.slice(0, LOOK_LABEL_MAX) })} />
          <input className="input" inputMode="url" value={row.token} placeholder={t('looks.tokenPh')} aria-label={t('looks.token')} onChange={e => patch(row.uid, { token: e.target.value.slice(0, LOOK_LINK_MAX) })} />
          <input className="input" inputMode="url" value={row.art} placeholder={t('looks.artPh')} aria-label={t('looks.art')} onChange={e => patch(row.uid, { art: e.target.value.slice(0, LOOK_LINK_MAX) })} />
          <Button size="sm" onClick={() => setRows(rows.filter(one => one.uid !== row.uid))}>{t('looks.remove')}</Button>
        </div>
      ))}
      {problem ? <div className="looks-problem" role="alert">{problem}</div> : null}
      {byHealth ? <span className="faint">{t('looks.byHealth', { label: byHealth })}</span> : null}
      <span className="faint">{t('looks.hint')}</span>
      <div className="inline">
        <Button size="sm" disabled={rows.length >= LOOKS_MAX} title={rows.length >= LOOKS_MAX ? t('looks.max') : undefined} onClick={() => { setRows([...rows, { uid: next, label: '', token: '', art: '' }]); setNext(next + 1); }}>{t('looks.add')}</Button>
        {rows.length > 1 ? (
          <Select value={String(rows[activeAt]!.uid)} label={t('looks.active')} options={rows.map((row, index) => [String(row.uid), row.label.trim() || String(index + 1)] as const)} onChange={value => setActive(Number(value))} />
        ) : null}
        <span className="spacer" />
        <Button variant="primary" disabled={problem !== null} onClick={save}>{t('looks.save')}</Button>
      </div>
    </Card>
  );
}
