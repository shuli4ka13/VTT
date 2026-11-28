import { useEffect, useState } from 'react';
import type { RoomState, UpgradePlan } from '@vtt/schema';
import { Button, CardHead, Drawer, Verdict } from '../../ui/primitives.tsx';
import { getUpgradePlan, upgradeRoom } from '../../api/client.ts';
import { useRoom } from '../../store/room.ts';
import { useT } from '../../i18n/index.ts';
import { valueWords } from './archive.tsx';

export const newerVersion = (room: RoomState): number | null => {
  const version = room.version;
  return version?.latest !== undefined && version.latest !== version.n ? version.latest : null;
};

function PlanBody({ plan }: { plan: UpgradePlan }) {
  const t = useT('play');
  const yes = t('upgrade.yes');
  const no = t('upgrade.no');
  const { added, removed, retyped, computed } = plan.diff;
  const shown = plan.sheets.filter(one => one.archived.length > 0 || one.warnings.length > 0);
  const empty = added.length + removed.length + retyped.length + computed.length === 0 && shown.length === 0;
  return (
    <div className="stack">
      {added.length ? (
        <section className="stack stack--tight">
          <CardHead title={t('upgrade.added')} />
          {added.map(note => <span key={note.tag}>{note.label}</span>)}
        </section>
      ) : null}
      {removed.length + computed.length ? (
        <section className="stack stack--tight">
          <CardHead title={t('upgrade.removed')} />
          {removed.map(note => <span key={note.tag}>{note.label}</span>)}
          {computed.map(note => <span key={note.tag}>{note.label} <span className="faint">· {t('upgrade.computed')}</span></span>)}
        </section>
      ) : null}
      {retyped.length ? (
        <section className="stack stack--tight">
          <CardHead title={t('upgrade.retyped')} />
          {retyped.map(note => <span key={note.tag}>{t('upgrade.was', { label: note.label, was: note.was ?? '', now: note.now ?? '' })}</span>)}
        </section>
      ) : null}
      {shown.length ? (
        <section className="stack stack--tight">
          <CardHead title={t('upgrade.bySheet')} />
          {shown.map(one => (
            <div key={one.id} className="stack stack--tight">
              <strong>{one.name}</strong>
              {one.archived.map(entry => <span key={entry.tag} className="faint">{entry.label}: {valueWords(entry.value, yes, no)}</span>)}
              {one.warnings.map((text, i) => <span key={i} className="faint">{text}</span>)}
            </div>
          ))}
        </section>
      ) : null}
      {plan.problems.length ? (
        <section className="stack stack--tight">
          <CardHead title={t('upgrade.problems')} />
          {plan.problems.map((text, i) => <Verdict key={i} tone="bad">{text}</Verdict>)}
        </section>
      ) : null}
      {empty ? <span className="faint">{t('upgrade.same')}</span> : null}
    </div>
  );
}

export function UpgradeWindow({ room, solo, onClose }: { room: RoomState; solo: boolean; onClose: () => void }) {
  const t = useT('play');
  const offline = useRoom(s => s.offline);
  const [plan, setPlan] = useState<UpgradePlan | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getUpgradePlan(room.id).then(found => { if (alive) setPlan(found); }, err => { if (alive) setFailed((err as Error).message); });
    return () => { alive = false; };
  }, [room.id]);
  const go = async () => {
    if (!plan) return;
    setBusy(true);
    setRefusal(null);
    try {
      await upgradeRoom(room.id, plan.to);
      onClose();
    } catch (err) {
      setRefusal((err as Error).message);
      setBusy(false);
    }
  };
  const title = plan ? (plan.from === null ? t('upgrade.titleTo', { to: plan.to }) : t('upgrade.titleFromTo', { from: plan.from, to: plan.to })) : t('upgrade.what');
  return (
    <Drawer
      open
      title={title}
      onClose={onClose}
      footer={(
        <div className="inline">
          <Button variant="primary" disabled={!plan || busy || offline} onClick={() => void go()}>{solo ? t('upgrade.solo.go') : t('upgrade.go')}</Button>
          <Button variant="ghost" onClick={onClose}>{t('upgrade.later')}</Button>
        </div>
      )}
    >
      {failed ? <Verdict tone="bad">{failed}</Verdict> : plan ? <PlanBody plan={plan} /> : <span className="faint">{t('upgrade.loading')}</span>}
      {refusal ? <Verdict tone="bad">{refusal}</Verdict> : null}
    </Drawer>
  );
}

export function UpgradeNote({ room, solo }: { room: RoomState; solo: boolean }) {
  const t = useT('play');
  const offline = useRoom(s => s.offline);
  const [open, setOpen] = useState(false);
  if (newerVersion(room) === null) return null;
  return (
    <div className="stack stack--tight upgrade-note">
      <span className="faint">{solo ? t('upgrade.solo.newer') : t('upgrade.newer')}</span>
      <div className="inline">
        <Button size="sm" disabled={offline} onClick={() => setOpen(true)}>{t('upgrade.what')}</Button>
      </div>
      {open ? <UpgradeWindow room={room} solo={solo} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
