import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { useWorld } from '../../store/world.ts';
import { useSession } from '../../store/session.ts';
import { useAutosave, rememberVersion, settle, saveLabel, markClean, knownVersion } from '../../store/autosave.ts';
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
import { useNarrow } from '../../ui/narrow.ts';
import { UndoButtons, useUndoKeys } from './undo-buttons.tsx';
import { ViewingStrip } from './viewing-strip.tsx';

const NOT_READY = 'not-ready';

export const TAB_LIST = [
  { key: 'sheet' as const, get label() { return TABS.sheet; } },
  { key: 'dictionaries' as const, get label() { return TABS.rules; } },
  { key: 'effects' as const, get label() { return TABS.effects; } },
  { key: 'records' as const, get label() { return TABS.records; } },
];

function PhoneMenu({ children }: { children: ReactNode }) {
  const t = useT('constructor');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: Event): void => {
      if (box.current && event.target instanceof Node && !box.current.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent): void => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="bar-menu" ref={box}>
      <button type="button" className="bar-menu__button" aria-haspopup="menu" aria-expanded={open} aria-label={t('bar.more')} title={t('bar.more')}
        onClick={() => setOpen(!open)}>⋯</button>
      {open ? (
        <div className="bar-menu__list" role="menu"
          onClick={event => { if (event.target instanceof Element && event.target.closest('a, button') && !event.target.closest('[data-keep-menu]')) setOpen(false); }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function SystemBar() {
  const system = useWorld(s => s.system);
  const origin = useWorld(s => s.origin);
  const viewing = useWorld(s => s.viewing) !== null;
  const editSystem = useWorld(s => s.editSystem);
  const name = useSession(s => s.name);
  const saving = useAutosave(s => s.state);
  const tab = useWorld(s => s.activeTab);
  const pick = useWorld(s => s.pick);
  const lang = useLocale(s => s.lang);
  const setLang = useLocale(s => s.setLang);
  const setOrigin = useWorld(s => s.setOrigin);
  const t = useT('constructor');
  const narrow = useNarrow();
  useUndoKeys();

  const [version, setVersion] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [armed, setArmed] = useState(false);
  const [misfits, setMisfits] = useState<BookMisfit[]>([]);
  const [next, setNext] = useState(false);
  const [plan, setPlan] = useState(() => (origin.systemId ? readPlan(origin.systemId) : null));
  const [planBusy, setPlanBusy] = useState(false);
  useEffect(() => { setPlan(origin.systemId ? readPlan(origin.systemId) : null); }, [origin.systemId]);
  useEffect(() => { if (origin.publication !== 'live') setNext(false); }, [origin.publication]);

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
      const saved = await publishSystem(origin.systemId, knownVersion().system);
      rememberVersion({ system: saved.updatedAt });
      markClean();
      if (saved.version !== undefined) setVersion(saved.version);
      setOrigin({ publication: 'live' });
      setNote(null);
      setNext(true);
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
    if ((origin.publication ?? 'draft') === 'draft') { setArmed(true); return; }
    if (!await settle()) {
      setNote({ text: t('publish.notSaved'), bad: true });
      return;
    }
    const found = await misfitBooks(origin.systemId).catch(() => null);
    if (!found) {
      setNote({ text: t('misfit.unchecked'), bad: true });
      setArmed(true);
      return;
    }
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

  const saved = saveLabel(saving, origin.systemId ? t('bar.noChanges') : t('bar.notCreated'));
  const details = saving.kind === 'failed' && saving.issues.length ? saving.issues.map(issue => pathWords(issue, system)).join('\n') : undefined;

  const switchLang = () => { useFormulaBar.getState().commit(); setLang(lang === 'ru' ? 'en' : 'ru'); };
  const publication = !viewing && origin.systemId && !origin.lesson ? <span
    className={`worldbar__publication${origin.publication === 'behind' ? ' worldbar__publication--behind' : ''}`}
    title={origin.publication === 'behind' ? t('publication.behindTitle') : undefined}
  >{t(`publication.${origin.publication ?? 'draft'}`)}</span> : null;
  const versionView = !viewing && version !== null && origin.systemId && !origin.lesson ? <span className="muted">{t('publication.version', { n: version })}</span> : null;
  const noteView = note ? <span className={`worldbar__note ${note.bad ? 'field__error' : 'muted'}`} title={note.text}>{note.text}</span> : null;
  const tabs = <Tabs value={tab} options={narrow ? TAB_LIST.map(one => (one.key === 'records' ? { key: one.key, label: t('bar.recordsShort') } : one)) : TAB_LIST} onChange={next => { useFormulaBar.getState().commit(); pick({ activeTab: next }); }} />;
  const misfitText = misfits.map(book => (book.mine
    ? t('misfit.mine', { title: book.title, problem: book.problems[0] ? `${book.problems[0].where}: ${book.problems[0].text}` : '' })
    : t('misfit.other', { title: book.title, author: book.authorName }))).join('; ');
  const publishButton = viewing ? null : armed
    ? <span className="danger-confirm">
      <Button variant="primary" onClick={() => void publish()}>{misfits.length ? t('misfit.anyway') : t('bar.publishSure')}</Button>
      <Button onClick={() => setArmed(false)}>{t('common:cancel')}</Button>
    </span>
    : <Button variant="primary" onClick={() => void ask()} disabled={!origin.systemId}>{t('bar.publish')}</Button>;
  const misfitView = armed && misfits.length ? <div className="worldbar__misfit field__error">{t('misfit.lead', { books: misfitText })}</div> : null;
  const left = plan ? planLeft(plan) : null;
  const planView = left && origin.systemId && !origin.lesson && origin.publication !== 'draft'
    ? <span className="muted worldbar__next worldbar__next--wait">
      <Button variant="task" disabled={planBusy} ariaLabel={t('copyPlan.short', { n: left.books + left.worlds })} title={t('copyPlan.run', { books: left.books, worlds: left.worlds })} onClick={() => void carry()}>{t('copyPlan.word')}<span className="btn__count">{left.books + left.worlds}</span></Button>
    </span>
    : null;
  const nextView = planView ?? (next && origin.systemId && !origin.lesson
    ? <span className="muted worldbar__next">
      {version !== null ? t('publish.done', { n: version }) : t('publish.doneNoVersion')}{' '}
      <NavLink className="topbar__link" to="/play">{t('publish.build')}</NavLink>
    </span>
    : null);
  const nameInput = <div className="worldbar__name" title={system.name ?? ''}><Input value={system.name ?? ''} onChange={next => editSystem(draft => { draft.name = next; })} /></div>;

  if (narrow) {
    return <><header className="appbar appbar--narrow">
      <div className="appbar__row">
        <div className="appbar__id appbar__id--narrow">
          {nameInput}
          {viewing ? null : <span className={`appbar__sub worldbar__state${saving.kind === 'failed' ? ' field__error' : ''}`} title={details}>{saved}</span>}
        </div>
        {publishButton}
        <PhoneMenu>
          {viewing ? null : <div className="bar-menu__item" data-keep-menu><UndoButtons /></div>}
          <div className="bar-menu__item" data-keep-menu data-guide="problems"><ProblemsButton /></div>
          <NavLink className="bar-menu__item" role="menuitem" to="/" title={t('bar.brandTitle')}><Trans i18nKey="constructor:bar.brand" components={{ em: <em /> }} /></NavLink>
          <NavLink className="bar-menu__item" role="menuitem" to="/author/start">{t('bar.switch')}</NavLink>
          <button type="button" className="bar-menu__item" role="menuitem" title={t('bar.langTitle')} onClick={switchLang}>{t('bar.langButton', { name: langName(lang) })}</button>
          <div className="bar-menu__item" data-keep-menu><GuideButton /></div>
          <div className="bar-menu__info">{viewing ? null : <span>{saved}</span>}{publication}{versionView}<span className="muted">{name}</span></div>
        </PhoneMenu>
        {noteView}
        {nextView}
        {tabs}
      </div>
      {misfitView}
      <FormulaBar />
    </header><ViewingStrip /></>;
  }

  return <><header className="appbar appbar--wide">
    <div className="appbar__row">
      <NavLink className="topbar__brand" to="/" title={t('bar.brandTitle')}><Trans i18nKey="constructor:bar.brand" components={{ em: <em /> }} /></NavLink>
      <div className="appbar__id">
        <div className="worldbar__name worldbar__name--quiet" title={system.name ?? ''}>
          <Input value={system.name ?? ''} onChange={next => editSystem(draft => { draft.name = next; })} />
        </div>
        <div className="appbar__sub">
          {publication}
          {viewing ? null : <span className={`worldbar__state${saving.kind === 'failed' ? ' field__error' : ''}`} title={details}>{saved}</span>}
          {versionView}
          {viewing ? null : <UndoButtons />}
        </div>
      </div>
      {tabs}

      <span className="spacer" />

      {noteView}
      <span className="appbar__tools">
      {nextView}
      <GuideButton />
      <span data-guide="problems"><ProblemsButton /></span>
      <PhoneMenu>
        <NavLink className="bar-menu__item" role="menuitem" to="/author/start">{t('bar.switch')}</NavLink>
        <button type="button" className="bar-menu__item" role="menuitem" title={t('bar.langTitle')} onClick={switchLang}>{t('bar.langButton', { name: langName(lang) })}</button>
        <div className="bar-menu__info"><span className="muted">{name}</span></div>
      </PhoneMenu>
      </span>
      {publishButton}
    </div>
    {misfitView}
    <FormulaBar />
  </header><ViewingStrip /></>;
}
