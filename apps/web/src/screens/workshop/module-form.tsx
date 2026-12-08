import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { POINTS, LEVELS } from '@vtt/engine';
import { Button, Card, CardHead, Chip, Empty, Field, Fold, Input, Select, TextArea, Verdict, DangerButton } from '../../ui/primitives.tsx';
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

  const lastPublished = versions.find(row => row.status === 'published');

  return (
    <div className="start__scroll"><div className="start workshop workshop--editor">
      <Link className="workshop__back" to="/author/modules">← {t('back')}</Link>
      <div className="workshop__title-row">
        <h1 className="workshop__title">{manifest.name.ru || manifest.name.en || id}</h1>
        <Chip>{id}</Chip>
        {lastPublished ? <span className="workshop__status workshop__status--ok">{lastPublished.version} {t('status.published')}</span> : null}
        <span className="workshop__actions">
          <Button variant="secondary" disabled={busy || !dirty} onClick={() => void save()}>{t('save')}</Button>
          <a className="btn" target="_blank" rel="noreferrer"
            href={`/play/sandbox?module=${id}&version=${encodeURIComponent(manifest.version)}`}>{t('sandbox')}</a>
          <Button variant="primary" disabled={busy} onClick={() => void publish()}>{t('publish', { version: manifest.version })}</Button>
        </span>
      </div>
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}
      {issues.map((line, at) => <Verdict key={at} tone="bad">{line}</Verdict>)}
      {notice ? <Verdict tone="ok">{notice}</Verdict> : null}
      {unseen.length ? <p className="faint" data-id="workshop-no-preview">{t('sandboxNoPreview', { points: unseen.map(point => t(`point.${point}`)).join(', ') })}</p> : null}

      <div className="workshop__cols">
        <div className="workshop__main">
          <Card className="workshop__rows">
            <CardHead title={t('main.title')} />
            <Field label={`${t('field.name')} · ${t('lang.ru')}`} needed={!manifest.name.ru.trim()}><Input value={manifest.name.ru} onChange={text => set({ name: { ...manifest.name, ru: text } })} /></Field>
            <Field label={`${t('field.name')} · ${t('lang.en')}`} needed={!manifest.name.en.trim()}><Input value={manifest.name.en} onChange={text => set({ name: { ...manifest.name, en: text } })} /></Field>
            <Field label={`${t('field.description')} · ${t('lang.ru')}`} needed={!manifest.description.ru.trim()}><TextArea value={manifest.description.ru} onChange={text => set({ description: { ...manifest.description, ru: text } })} /></Field>
            <Field label={`${t('field.description')} · ${t('lang.en')}`} needed={!manifest.description.en.trim()}><TextArea value={manifest.description.en} onChange={text => set({ description: { ...manifest.description, en: text } })} /></Field>
            <Field label={t('field.version')} hint={t('hint.version')}><Input value={manifest.version} onChange={text => set({ version: text })} /></Field>
            <Field label={t('field.levels')} hint={t('hint.levels')}>
              <div className="workshop__chips">
                {LEVELS.map(level => (
                  <Chip key={level} active={manifest.levels.includes(level)}
                    onClick={() => set({ levels: manifest.levels.includes(level) ? manifest.levels.filter(one => one !== level) : [...manifest.levels, level] })}>
                    {t(`level.${level}`)}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label={t('field.system')} hint={t('hint.system')}>
              <Select value={system?.id ?? ''} onChange={setSystem}
                options={[['', t('system.any')] as const, ...(system && !known ? [[system.id, system.id] as const] : []), ...systems]} />
            </Field>
            <Fold title={t('more')}>
              {system ? (
                <Field label={t('field.systemRange')} hint={t('hint.core')}>
                  <Input value={system.range} onChange={text => set({ system: { id: system.id, range: text } })} />
                </Field>
              ) : null}
              <Field label={t('field.license')}><Input value={manifest.license} onChange={text => set({ license: text })} /></Field>
              <Field label={t('field.core')} hint={t('hint.core')}><Input value={manifest.core} onChange={text => set({ core: text })} /></Field>
            </Fold>
          </Card>

          <Card>
            <CardHead title={t('points.title')} sub={t('points.sub')} />
            {Object.keys(POINTS).map(point => {
              const list = manifest.provides[point] ?? [];
              const write = (next: typeof list) => set({ provides: { ...manifest.provides, [point]: next } });
              return (
                <Fold key={point} title={t(`point.${point}`)} count={list.length} open={list.length > 0}>
                  {list.map((element, at) => (
                    <Card key={String(element.key ?? at)} className="workshop__element-card">
                      <div className="workshop__head">
                        <strong>{t('element', { point: t(`point.${point}`), n: at + 1 })}</strong>
                        <Button size="sm" onClick={() => write(list.filter((_, i) => i !== at))}>{t('remove')}</Button>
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
        </div>

        <div className="workshop__side">
          <FilesPanel manifest={manifest} ready
            onUploaded={asset => setManifest(current => (current ? withSaved(current, asset) : current))}
            onRemove={path => change({ ...manifest, assets: (manifest.assets ?? []).filter(one => one.path !== path) })} />

          <Card>
            <CardHead title={t('settings.title')} sub={t('settings.sub')} />
            <SettingsForm settings={manifest.settings ?? []} onChange={next => set({ settings: next })} />
          </Card>

          <Card>
            <CardHead title={t('problems.title')} />
            {problems.length === 0 ? <span className="workshop__ok">{t('problems.none')}</span> : problems.map((line, at) => <Verdict key={at} tone="warn">{line}</Verdict>)}
            {dirty ? <p className="faint">{t('problems.stale')}</p> : null}
          </Card>

          <Card>
            <CardHead title={t('versions.title')} />
            {versions.length === 0 ? <Empty title={t('versions.none')} /> : (
              <div className="workshop__list">
                {versions.map(row => (
                  <div key={row.version} className="workshop__line">
                    <strong>{row.version}</strong>
                    <span className={row.status === 'published' ? 'workshop__status workshop__status--ok' : 'workshop__status'}>{t(`status.${row.status}`)}</span>
                    <span className="workshop__line-end">
                      {row.status === 'published' ? <DangerButton size="sm" onConfirm={() => void withdraw(row.version)}>{t('withdraw')}</DangerButton> : <span className="faint">{row.at.slice(0, 10)}</span>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div></div>
  );
}
