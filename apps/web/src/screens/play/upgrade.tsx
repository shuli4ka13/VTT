import { useEffect, useState } from 'react';
import type { RoomState, UpgradePlan } from '@vtt/schema';
import { Button, Dialog, Verdict } from '../../ui/primitives.tsx';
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
    <div className="upg">
      {added.length ? (
        <section className="upg__part">
          <b>{t('upgrade.added')}</b>
          <div className="upg__chips">{added.map(note => <span key={note.tag} className="upg__chip upg__chip--add">{note.label}</span>)}</div>
        </section>
      ) : null}
      {removed.length ? (
        <section className="upg__part">
          <b>{t('upgrade.removed')}</b>
          <div className="upg__chips">{removed.map(note => <span key={note.tag} className="upg__chip upg__chip--gone">{note.label}</span>)}</div>
        </section>
      ) : null}
      {computed.length ? (
        <section className="upg__part">
          <b>{t('upgrade.computedHead')}</b>
          <div className="upg__chips">{computed.map(note => <span key={note.tag} className="upg__chip">{note.label}</span>)}</div>
        </section>
      ) : null}
      {retyped.length ? (
        <section className="upg__part">
          <b>{t('upgrade.retyped')}</b>
          <div className="upg__chips">{retyped.map(note => <span key={note.tag} className="upg__chip upg__chip--gone">{t('upgrade.was', { label: note.label, was: note.was ?? '', now: note.now ?? '' })}</span>)}</div>
        </section>
      ) : null}
      {shown.length ? (
        <section className="upg__part">
          <b>{t('upgrade.bySheet')}</b>
          {shown.map(one => (
            <div key={one.id} className="upg__sheet">
              <b>{one.name}</b>
              <span className="upg__lines">
                {one.archived.map(entry => <span key={entry.tag}>{entry.label}: {valueWords(entry.value, yes, no)}</span>)}
                {one.warnings.map((text, i) => <span key={i}>{text}</span>)}
              </span>
            </div>
          ))}
        </section>
      ) : null}
      {plan.problems.length ? (
        <section className="upg__part">
          <b>{t('upgrade.problems')}</b>
          {plan.problems.map((text, i) => <Verdict key={i} tone="bad">{text}</Verdict>)}
        </section>
      ) : <div className="upg__ok"><b>{t('upgrade.breaks')}</b> {t('upgrade.nothing')}</div>}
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
    <Dialog
      open
      title={title}
      sub={solo ? t('upgrade.solo.sub') : t('upgrade.sub')}
      onClose={onClose}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t('upgrade.later')}</Button>
          <span className="spacer" />
          <Button variant="primary" disabled={!plan || busy || offline} onClick={() => void go()}>{solo ? t('upgrade.solo.go') : t('upgrade.go')}</Button>
        </>
      )}
    >
      {failed ? <Verdict tone="bad">{failed}</Verdict> : plan ? <PlanBody plan={plan} /> : <span className="faint">{t('upgrade.loading')}</span>}
      {refusal ? <Verdict tone="bad">{refusal}</Verdict> : null}
    </Dialog>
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
