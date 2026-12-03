import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import { useWorld } from '../../store/world.ts';
import { useSession } from '../../store/session.ts';
import { useAutosave, rememberVersion, settle, saveLabel, markClean } from '../../store/autosave.ts';
import { Button, Input } from '../../ui/primitives.tsx';
import { ApiError, publishSystem, misfitBooks } from '../../api/client.ts';
import { readPlan, runPlan, planLeft } from '../../store/copy-plan.ts';
import type { BookMisfit } from '@vtt/schema';
import { ProblemsButton, useProblemsPanel } from './problems-panel.tsx';
import { GuideButton } from '../../guide/guide-card.tsx';
import { pathWords } from './problems.ts';
import { Tabs } from '../../ui/layout.tsx';
import { FormulaBar } from '../../ui/formula-bar.tsx';
import { useLocale } from '../../store/locale.ts';
import { useFormulaBar } from '../../store/formula-bar.ts';
import { TABS } from '../../words.ts';
import { Trans, langName, useT } from '../../i18n/author.ts';

const NOT_READY = 'not-ready';

export const TAB_LIST = [
  { key: 'sheet' as const, get label() { return TABS.sheet; } },
  { key: 'dictionaries' as const, get label() { return TABS.rules; } },
  { key: 'effects' as const, get label() { return TABS.effects; } },
  { key: 'records' as const, get label() { return TABS.records; } },
];

export function SystemBar() {
  const system = useWorld(s => s.system);
  const origin = useWorld(s => s.origin);
  const editSystem = useWorld(s => s.editSystem);
  const name = useSession(s => s.name);
  const saving = useAutosave(s => s.state);
  const tab = useWorld(s => s.activeTab);
  const pick = useWorld(s => s.pick);
  const lang = useLocale(s => s.lang);
  const setLang = useLocale(s => s.setLang);
  const setOrigin = useWorld(s => s.setOrigin);
  const t = useT('constructor');

  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [armed, setArmed] = useState(false);
  const [misfits, setMisfits] = useState<BookMisfit[]>([]);
  const [plan, setPlan] = useState(() => (origin.systemId ? readPlan(origin.systemId) : null));
  const [planBusy, setPlanBusy] = useState(false);
  useEffect(() => { setPlan(origin.systemId ? readPlan(origin.systemId) : null); }, [origin.systemId]);

  const fail = (err: unknown) => {
    const issues = err instanceof ApiError && err.issues.length ? ` (${pathWords(err.issues[0]!, system)})` : '';
    setNote({ text: (err as Error).message + issues, bad: true });
  };

  const publish = async () => {
    if (!origin.systemId) return;
    setArmed(false);
    if (!await settle()) {
      setNote({ text: t('publish.notSaved'), bad: true });
      return;
    }
    try {
      const saved = await publishSystem(origin.systemId);
      rememberVersion({ system: saved.updatedAt });
      markClean();
      setOrigin({ publication: 'live' });
      setNote(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === NOT_READY) {
        setNote({ text: t('publish.problems'), bad: true });
        useProblemsPanel.getState().set(true);
      } else fail(err);
    }
  };

  const ask = async () => {
    if (!origin.systemId) return;
    setMisfits([]);
    if ((origin.publication ?? 'draft') === 'draft') { void publish(); return; }
    if (!await settle()) {
      setNote({ text: t('publish.notSaved'), bad: true });
      return;
    }
    const found = await misfitBooks(origin.systemId).catch(() => []);
    setMisfits(found);
    if (found.length) setArmed(true);
    else void publish();
  };

  const carry = async () => {
    if (!origin.systemId || !plan) return;
    setPlanBusy(true);
    const { left, troubles } = await runPlan(origin.systemId, plan);
    setPlanBusy(false);
    const rest = planLeft(left);
    setPlan(rest.books || rest.worlds ? left : null);
    setNote(troubles.length ? { text: troubles.join('; '), bad: true } : { text: t('copyPlan.done'), bad: false });
  };

  const misfitText = misfits.map(book => (book.mine
    ? t('misfit.mine', { title: book.title, problem: book.problems[0] ? `${book.problems[0].where}: ${book.problems[0].text}` : '' })
    : t('misfit.other', { title: book.title, author: book.authorName }))).join('; ');
  const left = plan ? planLeft(plan) : null;

  const saved = saveLabel(saving, origin.systemId ? t('bar.noChanges') : t('bar.notCreated'));
  const details = saving.kind === 'failed' && saving.issues.length ? saving.issues.map(issue => pathWords(issue, system)).join('\n') : undefined;

  return <header className="appbar">
    <div className="appbar__row">
      <NavLink className="topbar__brand" to="/" title={t('bar.brandTitle')}><Trans i18nKey="constructor:bar.brand" components={{ em: <em /> }} /></NavLink>
      <span className="appbar__sep" aria-hidden />
      <div className="worldbar__name">
        <Input value={system.name ?? ''} onChange={next => editSystem(draft => { draft.name = next; })} />
      </div>
      <span className={`worldbar__state${saving.kind === 'failed' ? ' field__error' : ''}`} title={details}>{saved}</span>
      <NavLink className="topbar__link" to="/author/start">{t('bar.switch')}</NavLink>
      <span className="appbar__sep" aria-hidden />
      <Tabs value={tab} options={TAB_LIST} onChange={next => { useFormulaBar.getState().commit(); pick({ activeTab: next }); }} />

      <span className="spacer" />

      {origin.systemId && !origin.lesson ? <span
        className={`worldbar__publication${origin.publication === 'behind' ? ' worldbar__publication--behind' : ''}`}
        title={origin.publication === 'behind' ? t('publication.behindTitle') : undefined}
      >{t(`publication.${origin.publication ?? 'draft'}`)}</span> : null}
      {note ? <span className={`worldbar__note ${note.bad ? 'field__error' : 'muted'}`} title={note.text}>{note.text}</span> : null}
      {left && origin.systemId && !origin.lesson && origin.publication !== 'draft' ? <span className="muted worldbar__next--wait">
        <Button size="sm" disabled={planBusy} title={t('copyPlan.run', { books: left.books, worlds: left.worlds })} onClick={() => void carry()}>{t('copyPlan.short', { n: left.books + left.worlds })}</Button>
      </span> : null}
      <span className="muted">{name}</span>
      <button type="button" className="worldbar__lang" title={t('bar.langTitle')}
        onClick={() => { useFormulaBar.getState().commit(); setLang(lang === 'ru' ? 'en' : 'ru'); }}>{t('bar.langButton', { name: langName(lang) })}</button>
      <GuideButton />
      <span data-guide="problems"><ProblemsButton /></span>
      {armed
        ? <span className="danger-confirm">
          <Button size="sm" variant="primary" onClick={() => void publish()}>{t('misfit.anyway')}</Button>
          <Button size="sm" variant="ghost" onClick={() => setArmed(false)}>{t('common:cancel')}</Button>
        </span>
        : <Button size="sm" variant="primary" onClick={() => void ask()} disabled={!origin.systemId}>{t('bar.publish')}</Button>}
    </div>
    {armed && misfits.length ? <div className="worldbar__misfit field__error">{t('misfit.lead', { books: misfitText })}</div> : null}
    <FormulaBar />
  </header>;
}
