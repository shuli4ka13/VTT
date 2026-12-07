import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useSession } from '../store/session.ts';
import { useT } from '../i18n/index.ts';

export type Section = 'system' | 'book' | 'play';

export function PageHead({ crumb, title, lead, actions }: {
  crumb: string;
  title: string;
  lead: string;
  actions?: ReactNode;
}) {
  const t = useT('ui');
  const navigate = useNavigate();
  const name = useSession(s => s.name);
  return (
    <header className="page-head">
      <div className="page-head__strip">
        <span className="page-head__brand">VTT</span>
        <span className="page-head__kind">{t('head.brand')}</span>
        <span className="spacer" />
        <span className="page-head__user">
          <span className="page-head__avatar" aria-hidden>{(name || '?').slice(0, 1).toUpperCase()}</span>
          <b>{name}</b>
        </span>
      </div>
      <div className="page-head__crumbs">
        <button type="button" className="page-head__back" onClick={() => navigate('/')}>{t('head.menu')}</button>
        <span className="page-head__slash">/</span>
        <span className="page-head__section">{crumb}</span>
      </div>
      <div className="page-head__main">
        <div>
          <h1 className="page-head__title">{title}</h1>
          <p className="page-head__lead">{lead}</p>
        </div>
        {actions ? <div className="page-head__acts">{actions}</div> : null}
      </div>
    </header>
  );
}

export function Page({ section, children }: { section: Section; children: ReactNode }) {
  return <div className="page__scroll"><div className={`page page--${section}`}>{children}</div></div>;
}
