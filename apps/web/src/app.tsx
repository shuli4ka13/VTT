import { Fragment, Suspense, lazy, useEffect } from 'react';
import type { ReactNode } from 'react';
import { NavLink, Route, Routes, Navigate, useLocation } from 'react-router';
import { GateScreen } from './screens/gate/gate.tsx';
import { useSession } from './store/session.ts';
import { useLocale } from './store/locale.ts';
import { useRoom } from './store/room.ts';
import { useT } from './i18n/index.ts';
import { useNarrow } from './ui/narrow.ts';
import { Button } from './ui/primitives.tsx';

const LangSwitch = lazy(() => import('./screens/play/shown.tsx').then(module => ({ default: module.LangSwitch })));
const AuthorApp = lazy(() => import('./apps/author.tsx'));
const BookApp = lazy(() => import('./apps/book.tsx'));
const PlayApp = lazy(() => import('./apps/play.tsx'));
const PreviewApp = lazy(() => import('./apps/preview.tsx'));
const WorkshopApp = lazy(() => import('./apps/workshop.tsx'));
const CatalogApp = lazy(() => import('./apps/catalog.tsx'));
const SandboxApp = lazy(() => import('./apps/sandbox.tsx'));

export function App() {
  const { pathname } = useLocation();
  const lang = useLocale(state => state.lang);
  const t = useT('app');
  const idle = useRoom(state => !state.room);

  useEffect(() => {
    document.title = t('documentTitle');
    document.documentElement.lang = lang;
  }, [lang, t]);

  return (
    <div className="shell">
      <Fragment key={lang}>
        {hasOwnHead(pathname, idle) ? null : (
          <TopBar where={whereOf(pathname)} bare={pathname.endsWith('/start')} />
        )}
        <Suspense fallback={<div className="column column--main"><span className="faint">{t('loading')}</span></div>}>
          <Routes>
            <Route path="/" element={<GateScreen />} />
            <Route path="/author/preview" element={<Guarded><PreviewApp /></Guarded>} />
            <Route path="/author/modules/*" element={<Guarded><WorkshopApp /></Guarded>} />
            <Route path="/author/*" element={<Guarded><AuthorApp /></Guarded>} />
            <Route path="/book/*" element={<Guarded><BookApp /></Guarded>} />
            <Route path="/play/modules/*" element={<Guarded><CatalogApp /></Guarded>} />
            <Route path="/play/sandbox" element={<Guarded><SandboxApp /></Guarded>} />
            <Route path="/play/*" element={<Guarded><PlayApp /></Guarded>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Fragment>
    </div>
  );
}

const LOBBY = ['/play', '/play/sheet', '/play/table'];

const hasOwnHead = (pathname: string, idle: boolean): boolean =>
  pathname === '/' || pathname.startsWith('/author/system') || pathname.startsWith('/author/preview')
  || pathname === '/author/start' || pathname === '/book/start'
  || (idle && LOBBY.includes(pathname.replace(/\/$/, '')));

type Where = 'system' | 'book' | 'play';

const whereOf = (pathname: string): Where =>
  pathname.startsWith('/author') ? 'system' : pathname.startsWith('/book') ? 'book' : 'play';

function TopBar({ where, bare }: { where: Where; bare?: boolean }) {
  const t = useT('app');
  const solo = useRoom(state => state.room?.solo === true);
  const title = where === 'system' ? t('title.system') : where === 'book' ? t('title.book') : t('title.play');
  const tp = useT('play');
  const narrow = useNarrow();
  const room = useRoom(state => state.room);
  const leave = useRoom(state => state.leave);
  if (where === 'play' && narrow && room && !room.solo && !bare) {
    return (
      <header className="topbar topbar--table">
        <span className="topbar__title">{room.title}</span>
        <Suspense fallback={null}><LangSwitch /></Suspense>
        <Button size="sm" variant="ghost" onClick={leave}>{tp('table.leave')}</Button>
      </header>
    );
  }
  return (
    <header className="topbar">
      <NavLink className="topbar__brand" to="/" title={t('switchRole')}>
        <em>VTT</em> {title}
      </NavLink>
      <nav className="topbar__nav">
        {bare || where !== 'system' ? null : (
          <>
            <NavLink className="topbar__link" to="/author/start">{t('nav.systems')}</NavLink>
            <NavLink className="topbar__link" to="/author/modules">{t('nav.workshop')}</NavLink>
          </>
        )}
        {bare || where !== 'play' ? null : (
          <>
            <NavLink className="topbar__link" to="/play/sheet">{t('nav.sheet')}</NavLink>
            {solo ? null : <NavLink className="topbar__link" to="/play/table">{t('nav.table')}</NavLink>}
            <NavLink className="topbar__link" to="/play/modules">{t('nav.catalog')}</NavLink>
          </>
        )}
      </nav>
      <span className="spacer" />
    </header>
  );
}

function Guarded({ children }: { children: ReactNode }) {
  const signed = useSession(s => s.signed);
  return signed ? <>{children}</> : <Navigate to="/" replace />;
}
