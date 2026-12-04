import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { POINTS, LEVELS } from '@vtt/engine';
import { Button, Card, CardHead, Empty, Field, Fold, Input, Select, TextArea, Verdict, DangerButton } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import { ApiError, listSystems } from '../../api/client.ts';
import { getModulePage, publishModule, saveModuleDraft, withdrawModule } from '../../api/workshop.ts';
import type { VersionRow } from '../../api/workshop.ts';
import { manifestOf, nextKey, saved, withSaved } from './manifest.ts';
import type { Manifest } from './manifest.ts';
import { ElementForm } from './point-forms.tsx';
import { SettingsForm } from './settings-form.tsx';
import { FilesPanel } from './files-panel.tsx';
import { previewedPoints } from '../catalog/sandbox-points.ts';
import './workshop.css';

export function ModuleForm() {
  const params = useParams();
  const id = `${params.author}/${params.name}`;
  const t = useT('workshop');
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [issues, setIssues] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [systems, setSystems] = useState<[string, string][]>([]);

  const load = async () => {
    try {
      const page = await getModulePage(id);
      setVersions(page.versions);
      setProblems(page.problems ?? []);
      setManifest(manifestOf(page.draft ?? {}, id));
    } catch (err) { setTrouble((err as Error).message); }
  };

  useEffect(() => { void load(); }, [id]);
  useEffect(() => {
    listSystems().then(list => setSystems(list.map(one => [one.id, one.title] as [string, string]))).catch(() => {});
  }, []);

  if (!manifest) return <div className="start__scroll"><div className="start">{trouble ? <Verdict tone="bad">{trouble}</Verdict> : <span className="faint">{t('loading')}</span>}</div></div>;

  const change = (next: Manifest) => { setManifest(next); setDirty(true); setNotice(null); };
  const set = (patch: Partial<Manifest>) => change({ ...manifest, ...patch });

  const save = async (): Promise<boolean> => {
    setBusy(true);
    setTrouble(null);
    try {
      const result = await saveModuleDraft(saved(manifest));
      setProblems(result.problems);
      setDirty(false);
      return true;
    } catch (err) { setTrouble((err as Error).message); return false; } finally { setBusy(false); }
  };

  const publish = async () => {
    setIssues([]);
    if (!(await save())) return;
    setBusy(true);
    try {
      await publishModule(id);
      setNotice(t('published', { version: manifest.version }));
      await load();
    } catch (err) {
      setTrouble((err as Error).message);
      if (err instanceof ApiError) setIssues(err.issues);
    } finally { setBusy(false); }
  };

  const withdraw = async (version: string) => {
    try { await withdrawModule(id, version); await load(); } catch (err) { setTrouble((err as Error).message); }
  };

  const system = manifest.system;
  const setSystem = (sysId: string) => {
    if (sysId) { set({ system: { id: sysId, range: system?.range ?? '>=1' } }); return; }
    const { system: removed, ...rest } = manifest;
    void removed;
    change(rest);
  };
  const unseen = Object.keys(POINTS).filter(point => !previewedPoints().includes(point) && (manifest.provides[point] ?? []).length > 0);
  const known = systems.some(([one]) => one === system?.id);

  return (
    <div className="start__scroll"><div className="start workshop">
      <div className="workshop__head">
        <h1 className="start__title">{manifest.name.ru || manifest.name.en || id}</h1>
        <Link className="btn btn--ghost" to="/author/modules">{t('back')}</Link>
      </div>
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}
      {issues.map((line, at) => <Verdict key={at} tone="bad">{line}</Verdict>)}
      {notice ? <Verdict tone="ok">{notice}</Verdict> : null}

      <Card>
        <CardHead title={t('main.title')} sub={id} />
        <div className="workshop__pair">
          <Field label={`${t('field.name')} · ${t('lang.ru')}`} needed={!manifest.name.ru.trim()}><Input value={manifest.name.ru} onChange={text => set({ name: { ...manifest.name, ru: text } })} /></Field>
          <Field label={`${t('field.name')} · ${t('lang.en')}`} needed={!manifest.name.en.trim()}><Input value={manifest.name.en} onChange={text => set({ name: { ...manifest.name, en: text } })} /></Field>
        </div>
        <div className="workshop__pair">
          <Field label={`${t('field.description')} · ${t('lang.ru')}`} needed={!manifest.description.ru.trim()}><TextArea value={manifest.description.ru} onChange={text => set({ description: { ...manifest.description, ru: text } })} /></Field>
          <Field label={`${t('field.description')} · ${t('lang.en')}`} needed={!manifest.description.en.trim()}><TextArea value={manifest.description.en} onChange={text => set({ description: { ...manifest.description, en: text } })} /></Field>
        </div>
        <div className="workshop__pair">
          <Field label={t('field.version')} hint={t('hint.version')}><Input value={manifest.version} onChange={text => set({ version: text })} /></Field>
          <Field label={t('field.license')}><Input value={manifest.license} onChange={text => set({ license: text })} /></Field>
        </div>
        <Field label={t('field.levels')} hint={t('hint.levels')}>
          <div className="inline">
            {LEVELS.map(level => (
              <label key={level} className="inline workshop__check">
                <input type="checkbox" checked={manifest.levels.includes(level)}
                  onChange={event => set({ levels: event.target.checked ? [...manifest.levels, level] : manifest.levels.filter(one => one !== level) })} />
                <span>{t(`level.${level}`)}</span>
              </label>
            ))}
          </div>
        </Field>
        <Fold title={t('more')}>
          <Field label={t('field.core')} hint={t('hint.core')}><Input value={manifest.core} onChange={text => set({ core: text })} /></Field>
          <div className="workshop__pair">
            <Field label={t('field.system')} hint={t('hint.system')}>
              <Select value={system?.id ?? ''} onChange={setSystem}
                options={[['', t('system.any')] as const, ...(system && !known ? [[system.id, system.id] as const] : []), ...systems]} />
            </Field>
            {system ? (
              <Field label={t('field.systemRange')} hint={t('hint.core')}>
                <Input value={system.range} onChange={text => set({ system: { id: system.id, range: text } })} />
              </Field>
            ) : null}
          </div>
        </Fold>
      </Card>

      <FilesPanel manifest={manifest} ready
        onUploaded={asset => setManifest(current => (current ? withSaved(current, asset) : current))}
        onRemove={path => change({ ...manifest, assets: (manifest.assets ?? []).filter(one => one.path !== path) })} />

      <Card>
        <CardHead title={t('points.title')} sub={t('points.sub')} />
        {Object.keys(POINTS).map(point => {
          const list = manifest.provides[point] ?? [];
          const write = (next: typeof list) => set({ provides: { ...manifest.provides, [point]: next } });
          return (
            <Fold key={point} title={t(`point.${point}`)} count={list.length} open={list.length > 0}>
              {list.map((element, at) => (
                <Card key={String(element.key ?? at)}>
                  <div className="workshop__head">
                    <strong>{t('element', { point: t(`point.${point}`), n: at + 1 })}</strong>
                    <Button size="sm" variant="ghost" onClick={() => write(list.filter((_, i) => i !== at))}>{t('remove')}</Button>
                  </div>
                  <ElementForm point={point} element={element} manifest={manifest}
                    onChange={next => write(list.map((was, i) => (i === at ? { ...next, key: was.key } : was)))} />
                </Card>
              ))}
              <div><Button size="sm" onClick={() => write([...list, { key: nextKey('e', list.map(one => String(one.key))) }])}>{t('addElement')}</Button></div>
            </Fold>
          );
        })}
      </Card>

      <Card>
        <CardHead title={t('settings.title')} sub={t('settings.sub')} />
        <SettingsForm settings={manifest.settings ?? []} onChange={next => set({ settings: next })} />
      </Card>

      <Card>
        <CardHead title={t('problems.title')} />
        {problems.length === 0 ? <Verdict tone="ok">{t('problems.none')}</Verdict> : problems.map((line, at) => <Verdict key={at} tone="warn">{line}</Verdict>)}
        {dirty ? <p className="faint">{t('problems.stale')}</p> : null}
      </Card>

      <div className="inline workshop__actions">
        <Button variant="primary" disabled={busy || !dirty} onClick={() => void save()}>{t('save')}</Button>
        <Button disabled={busy} onClick={() => void publish()}>{t('publish')}</Button>
        <a className="btn btn--ghost" target="_blank" rel="noreferrer"
          href={`/play/sandbox?module=${id}&version=${encodeURIComponent(manifest.version)}`}>{t('sandbox')}</a>
      </div>
      {unseen.length ? <p className="faint" data-id="workshop-no-preview">{t('sandboxNoPreview', { points: unseen.map(point => t(`point.${point}`)).join(', ') })}</p> : null}

      <Card>
        <CardHead title={t('versions.title')} />
        {versions.length === 0 ? <Empty title={t('versions.none')} /> : (
          <div className="workshop__stack">
            {versions.map(row => (
              <div key={row.version} className="workshop__file">
                <strong>{row.version}</strong>
                <span className="faint">{t(`status.${row.status}`)}</span>
                <span className="faint">{row.at.slice(0, 10)}</span>
                {row.status === 'published' ? <DangerButton size="sm" onConfirm={() => void withdraw(row.version)}>{t('withdraw')}</DangerButton> : <span />}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div></div>
  );
}
