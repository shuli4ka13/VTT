import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Card, CardHead, Chip, Empty, Field, Input, Verdict } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import { useNarrow } from '../../ui/narrow.ts';
import { myModules, saveModuleDraft, uploadModuleFile } from '../../api/workshop.ts';
import type { MineRow } from '../../api/workshop.ts';
import { blankManifest, isModuleId, saved } from './manifest.ts';
import { TEMPLATES, toBase64 } from './templates.ts';
import './workshop.css';

export function Workshop() {
  const t = useT('workshop');
  const narrow = useNarrow();
  const go = useNavigate();
  const [rows, setRows] = useState<MineRow[] | null>(null);
  const [id, setId] = useState('');
  const [template, setTemplate] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const form = useRef<HTMLDivElement>(null);

  useEffect(() => {
    myModules().then(setRows).catch(err => { setRows([]); setTrouble((err as Error).message); });
  }, []);

  if (narrow) return <div className="start__scroll"><div className="start"><Empty title={t('desktopOnly')} /></div></div>;

  const name = id.trim();
  const valid = isModuleId(name);

  const create = async () => {
    setBusy(true);
    setTrouble(null);
    try {
      const picked = TEMPLATES.find(one => one.key === template);
      const built = picked ? picked.build(name) : { manifest: blankManifest(name), files: [] };
      await saveModuleDraft(saved(built.manifest));
      for (const file of built.files) await uploadModuleFile(name, { path: file.path, type: file.type, data: toBase64(file.text) });
      go(`/author/modules/${name}`);
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="start__scroll"><div className="start workshop workshop--lobby">
      <h1 className="start__title">{t('title')}</h1>
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}
      <div className="workshop__cols workshop__cols--lobby">
        <aside className="workshop__side workshop__side--wide">
          <Card>
            <CardHead title={t('mine.title')} />
            {rows === null ? <span className="faint">{t('loading')}</span> : rows.length === 0 ? <Empty title={t('mine.empty')} hint={t('mine.emptyHint')}
              action={<div><Button variant="primary" onClick={() => form.current?.querySelector('input')?.focus()}>{t('mine.create')}</Button></div>} /> : (
              <div className="workshop__modules">
                {rows.map(row => (
                  <Link key={row.id} to={`/author/modules/${row.id}`} className="workshop__module">
                    <strong>{row.name?.ru || row.name?.en || row.id}</strong>
                    <span className="workshop__module-sub">{row.id} · {row.published.length ? t('mine.published', { versions: row.published.join(', ') }) : t('mine.draft')}</span>
                  </Link>
                ))}
              </div>
            )}
            <button type="button" className="workshop__add" onClick={() => form.current?.querySelector('input')?.focus()}>+ {t('new.title')}</button>
          </Card>
        </aside>
        <div className="workshop__main" ref={form}>
          <Card>
            <CardHead title={t('new.title')} sub={t('new.sub')} />
            <Field label={t('new.id')} hint={t('new.idHint')} error={name && !valid ? t('new.idBad') : undefined}>
              <Input value={id} onChange={setId} placeholder={t('new.idExample')} invalid={Boolean(name) && !valid} />
            </Field>
            <div className="workshop__start">
              <span className="workshop__start-label">{t('new.template')}</span>
              <div className="workshop__chips">
                <Chip active={template === ''} onClick={() => setTemplate('')}>{t('new.blank')}</Chip>
                {TEMPLATES.map(one => <Chip key={one.key} active={template === one.key} onClick={() => setTemplate(one.key)}>{t(`template.${one.key}.name`)}</Chip>)}
              </div>
            </div>
            <div><Button variant="primary" disabled={!valid || busy} onClick={() => void create()}>{busy ? t('new.creating') : t('new.create')}</Button></div>
          </Card>
        </div>
      </div>
    </div></div>
  );
}
