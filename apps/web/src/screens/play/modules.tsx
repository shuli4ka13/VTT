import { useEffect, useMemo, useState } from 'react';
import { fieldsOf, fitsSetting } from '@vtt/engine';
import type { RoomState, System } from '@vtt/schema';
import type { module as schemaModule } from '@vtt/schema';
import { tableSocket } from '../../api/socket.ts';
import { listModules, loadModule, getPage, getReset } from '../../api/modules.ts';
import type { ModuleCard, Loaded, Manifest, ResetRow } from '../../api/modules.ts';
import { useModules, usesOf, useSound } from '../../store/modules.ts';
import type { Use } from '../../store/modules.ts';
import { useRoom } from '../../store/room.ts';
import { useLocale } from '../../store/locale.ts';
import { useSession } from '../../store/session.ts';
import { Button, Card, CardHead, Chip, Input, Verdict } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/play.ts';

type Setting = schemaModule.ModuleSetting;
type Values = Record<string, string | number | boolean>;
type Scope = 'room' | 'personal';

const PALETTE = ['e0524d', 'e08a3c', 'e6c84a', '58b368', '3fa7a7', '4a7fd4', '7a5cc8', 'd05fa0', '8a8f98', '2b2f36'].map(hex => `\u0023${hex}`);

const said = (value: { ru: string; en: string } | undefined, lang: string, fallback: string): string => (value ? (lang === 'en' ? value.en : value.ru) : fallback);

const scoped = (manifest: Manifest, scope: Scope): Setting[] =>
  (manifest.settings ?? []).filter(one => (scope === 'room' ? one.level === 'room' : one.personal === true));

export function problemsOf(manifest: Manifest, draft: Values, scope: Scope): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(draft)) {
    const setting = scoped(manifest, scope).find(one => one.key === key);
    if (!setting || !fitsSetting(setting, value)) out.push(key);
  }
  return out;
}

export function SettingRow({ setting, manifest, room, value, onChange, bad }: {
  setting: Setting; manifest: Manifest; room?: Pick<RoomState, 'system'>; value: unknown; onChange: (next: string | number | boolean | undefined) => void; bad?: boolean;
}) {
  const t = useT('play');
  const lang = useLocale(s => s.lang);
  const name = said(setting.label, lang, setting.key);
  const shown = value ?? setting.default;
  const options = (setting.options ?? []).map(one => (typeof one === 'string' ? { value: one, label: one } : { value: one.value, label: said(one.label, lang, one.value) }));
  const fields = useMemo(() => (room ? fieldsOf(room.system as System) : []).filter(one => (setting.lives ?? []).includes((one.lives ?? 'sheet') as 'sheet' | 'desk' | 'group')), [room?.system, setting.lives]);
  const files = (manifest.assets ?? []).filter(one => one.type === setting.asset);
  let control;
  switch (setting.type) {
    case 'number': {
      const now = typeof shown === 'number' ? shown : setting.min ?? 0;
      const step = setting.step ?? 1;
      control = (
        <span className="inline inline--tight">
          <Button size="sm" variant="ghost" ariaLabel={t('modules.minus')} onClick={() => onChange(now - step)}>−</Button>
          <input className="input" type="number" aria-label={name} value={String(now)} min={setting.min} max={setting.max} step={step}
            onChange={e => { const n = Number(e.target.value); onChange(e.target.value.trim() === '' || !Number.isFinite(n) ? undefined : n); }} />
          <Button size="sm" variant="ghost" ariaLabel={t('modules.plus')} onClick={() => onChange(now + step)}>+</Button>
        </span>
      );
      break;
    }
    case 'toggle':
      control = <Chip active={shown === true} onClick={() => onChange(shown !== true)}>{shown === true ? t('modules.yes') : t('modules.no')}</Chip>;
      break;
    case 'choice':
      control = (
        <span className="inline inline--tight" role="group" aria-label={name}>
          {options.map(one => <Chip key={one.value} active={shown === one.value} onClick={() => onChange(one.value)}>{one.label}</Chip>)}
        </span>
      );
      break;
    case 'color':
      control = (
        <span className="inline inline--tight" role="group" aria-label={name}>
          {PALETTE.map(color => (
            <button key={color} type="button" className={`modules__swatch${shown === color ? ' modules__swatch--on' : ''}`} style={{ background: color }}
              aria-pressed={shown === color} aria-label={t('modules.color', { name: color })} onClick={() => onChange(color)} />
          ))}
        </span>
      );
      break;
    case 'text':
      control = <Input value={typeof shown === 'string' ? shown : ''} onChange={text => onChange(text)} />;
      break;
    case 'system-field':
      control = (
        <select className="input" aria-label={name} value={typeof shown === 'string' ? shown : ''} onChange={e => onChange(e.target.value || undefined)}>
          <option value="">{t('modules.pickField')}</option>
          {fields.map(one => <option key={one.tag} value={one.tag}>{one.label || one.tag}</option>)}
        </select>
      );
      break;
    case 'asset':
      control = (
        <select className="input" aria-label={name} value={typeof shown === 'string' ? shown : ''} onChange={e => onChange(e.target.value || undefined)}>
          <option value="">{t('modules.pickFile')}</option>
          {files.map(one => <option key={one.path} value={one.path}>{one.path}</option>)}
        </select>
      );
      break;
  }
  return (
    <div className="modules__setting" data-bad={bad ? 'yes' : undefined}>
      <span className="faint">{name}</span>
      {control}
      {bad ? <span className="looks-problem" role="alert">{t('modules.badValue', { name })}</span> : null}
    </div>
  );
}

function SettingsForm({ manifest, room, scope, draft, setDraft, bad }: {
  manifest: Manifest; room: RoomState; scope: Scope; draft: Values; setDraft: (next: Values) => void; bad: string[];
}) {
  const list = scoped(manifest, scope);
  if (!list.length) return null;
  return (
    <div className="stack stack--tight">
      {list.map(setting => (
        <SettingRow
          key={setting.key} setting={setting} manifest={manifest} room={room} value={draft[setting.key]} bad={bad.includes(setting.key)}
          onChange={next => {
            const { [setting.key]: _was, ...rest } = draft;
            setDraft(next === undefined ? rest : { ...rest, [setting.key]: next });
          }}
        />
      ))}
    </div>
  );
}

function Warnings({ loaded, manifest, room }: { loaded: Loaded | undefined; manifest: Manifest | null; room: RoomState }) {
  const t = useT('play');
  if (!loaded) return <span className="faint">{t('modules.loading')}</span>;
  if (loaded.gone) return <Verdict tone="warn">{t('modules.gone')}</Verdict>;
  if (!manifest) return <Verdict tone="bad">{t('modules.failed', { why: loaded.problems.join('; ') })}</Verdict>;
  if (manifest.system && room.system.id && manifest.system.id !== room.system.id) return <Verdict tone="warn">{t('modules.other')}</Verdict>;
  return null;
}

function useNewer(id: string, version: string, on: boolean): string | null {
  const [newer, setNewer] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    let dead = false;
    getPage(id).then(page => {
      if (dead) return;
      const list = page.versions.filter(one => one.status === 'published').map(one => one.version);
      const latest = page.card?.version ?? list[0] ?? null;
      setNewer(latest && latest !== version && list.indexOf(version) !== 0 ? latest : null);
    }).catch(() => { if (!dead) setNewer(null); });
    return () => { dead = true; };
  }, [id, version, on]);
  return newer;
}

function Dropped({ rows, manifest }: { rows: ResetRow[]; manifest: Manifest | null }) {
  const t = useT('play');
  const lang = useLocale(s => s.lang);
  return (
    <>
      {rows.map(one => {
        const own = manifest?.settings?.find(setting => setting.key === one.key)?.label;
        const label = one.label.ru === one.key && one.label.en === one.key ? own : one.label;
        return <Verdict key={`${one.level}:${one.by ?? ''}:${one.key}`} tone="warn">{label ? t('modules.resetOne', { name: said(label, lang, '') }) : t('modules.resetAny')}</Verdict>;
      })}
    </>
  );
}

function Enabled({ use, room, scope, readOnly, keep, dropped }: { use: Use; room: RoomState; scope: Scope; readOnly?: boolean; keep?: boolean; dropped?: ResetRow[] }) {
  const t = useT('play');
  const lang = useLocale(s => s.lang);
  const loaded = useModules(s => s.loaded[`${use.id}@${use.version}`]);
  const error = useRoom(s => s.error);
  const manifest = loaded?.manifest ?? null;
  const [draft, setDraft] = useState<Values>(() => ({ ...(use.values ?? {}) }));
  const [bad, setBad] = useState<string[]>([]);
  const [sent, setSent] = useState(false);
  const name = manifest ? said(manifest.name, lang, use.id) : use.id;
  const newer = useNewer(use.id, use.version, !readOnly && !keep && use.level !== 'system');
  const save = () => {
    if (!manifest) return;
    const wrong = problemsOf(manifest, draft, scope);
    setBad(wrong);
    if (wrong.length) return;
    setSent(true);
    tableSocket.setModule(room.id, use.id, use.version, scope, draft);
  };
  return (
    <div className="modules__row" data-module={use.id}>
      <div className="inline inline--tight">
        <strong>{name}</strong>
        <span className="faint">{use.version}</span>
        {use.level === 'system' ? <Chip>{t('modules.systemTag')}</Chip> : null}
      </div>
      <Warnings loaded={loaded} manifest={manifest} room={room} />
      {dropped?.length ? <Dropped rows={dropped} manifest={manifest} /> : null}
      {manifest && !readOnly ? <SettingsForm manifest={manifest} room={room} scope={scope} draft={draft} setDraft={next => { setDraft(next); setBad([]); }} bad={bad} /> : null}
      {!readOnly ? (
        <div className="inline inline--tight">
          {manifest && scoped(manifest, scope).length ? <Button size="sm" onClick={save}>{t('modules.save')}</Button> : null}
          {newer ? <Button size="sm" variant="primary" onClick={() => { setSent(true); tableSocket.setModule(room.id, use.id, newer, scope); }}>{t('modules.update', { version: newer })}</Button> : null}
          {keep ? null : <Button size="sm" variant="ghost" onClick={() => { setSent(true); tableSocket.setModule(room.id, use.id, null, scope); }}>{t('modules.remove')}</Button>}
        </div>
      ) : null}
      {sent && error ? <Verdict tone="bad">{error}</Verdict> : null}
    </div>
  );
}

function Picker({ room, scope, first, onClose }: { room: RoomState; scope: Scope; first: string | null; onClose: () => void }) {
  const t = useT('play');
  const lang = useLocale(s => s.lang);
  const error = useRoom(s => s.error);
  const [cards, setCards] = useState<ModuleCard[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [point, setPoint] = useState('');
  const [chosen, setChosen] = useState<string | null>(first);
  const [versions, setVersions] = useState<string[]>([]);
  const [version, setVersion] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [draft, setDraft] = useState<Values>({});
  const [bad, setBad] = useState<string[]>([]);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let dead = false;
    listModules(undefined, room.system.id).then(list => { if (!dead) setCards(list); }).catch((e: unknown) => { if (!dead) setFailed(e instanceof Error ? e.message : String(e)); });
    return () => { dead = true; };
  }, [room.system.id]);

  useEffect(() => {
    if (!chosen) return;
    let dead = false;
    setVersions([]); setVersion(null); setLoaded(undefined); setDraft({});
    getPage(chosen).then(page => {
      if (dead) return;
      const list = page.versions.filter(one => one.status === 'published').map(one => one.version);
      setVersions(list);
      setVersion(page.card?.version ?? list[0] ?? null);
    }).catch((e: unknown) => { if (!dead) setFailed(e instanceof Error ? e.message : String(e)); });
    return () => { dead = true; };
  }, [chosen]);

  useEffect(() => {
    if (!chosen || !version) return;
    let dead = false;
    setLoaded(undefined);
    void loadModule(chosen, version).then(done => { if (!dead) setLoaded(done); });
    return () => { dead = true; };
  }, [chosen, version]);

  const points = useMemo(() => [...new Set((cards ?? []).flatMap(one => one.points))], [cards]);
  const shown = (cards ?? []).filter(one => one.levels.includes(scope) && (!point || one.points.includes(point)) && said(one.name, lang, one.id).toLowerCase().includes(text.trim().toLowerCase()));
  const manifest = loaded?.manifest ?? null;
  const enable = () => {
    if (!manifest || !chosen || !version) return;
    const wrong = problemsOf(manifest, draft, scope);
    setBad(wrong);
    if (wrong.length) return;
    setSent(true);
    tableSocket.setModule(room.id, chosen, version, scope, draft);
  };
  useEffect(() => {
    if (sent && usesOf(room).some(one => one.id === chosen && one.version === version && one.level === scope)) onClose();
  }, [room.modules]);

  return (
    <div className="stack stack--tight modules__picker">
      <div className="inline inline--tight">
        <input className="input" value={text} aria-label={t('modules.search')} placeholder={t('modules.search')} onChange={e => setText(e.target.value)} />
        <Button size="sm" variant="ghost" onClick={onClose}>{t('modules.close')}</Button>
      </div>
      <div className="inline inline--tight" role="group" aria-label={t('modules.point')}>
        <Chip active={!point} onClick={() => setPoint('')}>{t('modules.allPoints')}</Chip>
        {points.map(one => <Chip key={one} active={point === one} onClick={() => setPoint(one)}>{t(`modules.points_.${one}`)}</Chip>)}
      </div>
      {failed ? <Verdict tone="bad">{t('modules.catalogFailed', { message: failed })}</Verdict> : null}
      {!cards && !failed ? <span className="faint">{t('modules.loading')}</span> : null}
      {cards && !shown.length ? <span className="faint">{t('modules.empty')}</span> : null}
      {shown.map(card => (
        <div key={card.id} className={`modules__card${chosen === card.id ? ' modules__card--on' : ''}`}>
          <button type="button" className="modules__pick" aria-pressed={chosen === card.id} onClick={() => setChosen(card.id)}>
            <strong>{said(card.name, lang, card.id)}</strong>
            <span className="faint">{said(card.description, lang, '')}</span>
            <span className="faint">{t('modules.by', { name: card.author })}</span>
          </button>
          {chosen === card.id ? (
            <div className="stack stack--tight">
              {versions.length ? (
                <label className="inline inline--tight">
                  <span className="faint">{t('modules.version')}</span>
                  <select className="input" value={version ?? ''} aria-label={t('modules.version')} onChange={e => setVersion(e.target.value)}>
                    {versions.map((one, at) => <option key={one} value={one}>{at === 0 ? `${one} · ${t('modules.latest')}` : one}</option>)}
                  </select>
                </label>
              ) : null}
              <Warnings loaded={loaded} manifest={manifest} room={room} />
              {manifest ? <SettingsForm manifest={manifest} room={room} scope={scope} draft={draft} setDraft={next => { setDraft(next); setBad([]); }} bad={bad} /> : null}
              <Button variant="primary" disabled={!manifest} onClick={enable}>{t('modules.enable')}</Button>
              {sent && error ? <Verdict tone="bad">{error}</Verdict> : null}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export function SoundSwitch() {
  const t = useT('play');
  const on = useSound(s => s.on);
  const set = useSound(s => s.set);
  return (
    <div className="inline inline--tight">
      <Chip active={on} title={t('modules.soundHint')} onClick={() => set(!on)}>{t('modules.sound')}</Chip>
      <span className="faint">{on ? t('modules.yes') : t('modules.no')}</span>
    </div>
  );
}

export function ModulesPanel({ room, gm }: { room: RoomState; gm: boolean }) {
  const t = useT('play');
  const me = useSession(s => s.userId);
  const [reset, setReset] = useState<ResetRow[]>([]);
  const used = JSON.stringify(room.modules ?? []);
  useEffect(() => {
    let dead = false;
    getReset(room.id).then(list => { if (!dead) setReset(list); }).catch(() => { if (!dead) setReset([]); });
    return () => { dead = true; };
  }, [room.id, used]);
  const droppedOf = (id: string, level: Scope): ResetRow[] => reset.filter(one => one.id === id && one.level === level && (level === 'room' || one.by === undefined || one.by === me));
  const [wanted] = useState(() => new URLSearchParams(window.location.search).get('module'));
  const [adding, setAdding] = useState<Scope | null>(wanted ? (gm ? 'room' : 'personal') : null);
  const uses = usesOf(room);
  const system = uses.filter(one => one.level === 'system');
  const inRoom = uses.filter(one => one.level === 'room');
  const loaded = useModules(s => s.loaded);
  const manifestOf = (use: Use): Manifest | null => loaded[`${use.id}@${use.version}`]?.manifest ?? null;
  const mine = uses.filter(one => {
    if (one.level !== 'personal' || one.by !== me) return false;
    const manifest = manifestOf(one);
    if (manifest) return manifest.levels.includes('personal');
    return !uses.some(other => other.level !== 'personal' && other.id === one.id);
  });
  const ownValues = (id: string) => uses.find(one => one.level === 'personal' && one.by === me && one.id === id)?.values;
  const close = () => {
    setAdding(null);
    if (wanted) {
      const next = new URLSearchParams(window.location.search);
      next.delete('module');
      const query = next.toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
    }
  };
  const tweakable = uses
    .filter(one => one.level !== 'personal' && manifestOf(one) && scoped(manifestOf(one)!, 'personal').length)
    .filter(one => !mine.some(own => own.id === one.id));
  return (
    <Card>
      <CardHead title={t('modules.title')} />
      <div className="stack stack--tight">
        {system.length ? <span className="faint">{t('modules.inSystem')}</span> : null}
        {system.map(one => <Enabled key={`s:${one.id}`} use={one} room={room} scope="room" readOnly />)}
        {gm ? (
          <>
            <span className="faint">{t('modules.inRoom')}</span>
            {inRoom.length ? inRoom.map(one => <Enabled key={`r:${one.id}@${one.version}`} use={one} room={room} scope="room" dropped={droppedOf(one.id, 'room')} />) : <span className="faint">{t('modules.none')}</span>}
            {adding === 'room' ? <Picker room={room} scope="room" first={wanted} onClose={close} /> : <Button size="sm" onClick={() => setAdding('room')}>{t('modules.add')}</Button>}
          </>
        ) : null}
        <span className="faint">{t('modules.mine')}</span>
        {mine.length ? mine.map(one => <Enabled key={`p:${one.id}@${one.version}`} use={one} room={room} scope="personal" dropped={droppedOf(one.id, 'personal')} />) : <span className="faint">{t('modules.noneMine')}</span>}
        {tweakable.map(one => <Enabled key={`t:${one.id}`} use={{ id: one.id, version: one.version, level: 'personal', values: ownValues(one.id) }} room={room} scope="personal" keep dropped={droppedOf(one.id, 'personal')} />)}
        {adding === 'personal' ? <Picker room={room} scope="personal" first={wanted} onClose={close} /> : <Button size="sm" onClick={() => setAdding('personal')}>{t('modules.add')}</Button>}
        <SoundSwitch />
      </div>
    </Card>
  );
}
