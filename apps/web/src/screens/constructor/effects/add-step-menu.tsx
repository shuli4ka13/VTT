import { useState } from 'react';
import { Input } from '../../../ui/primitives.tsx';
import { useT } from '../../../i18n/author.ts';

export interface MenuItem { key: string; pill: string; hint: string; tone: string; run: () => void }
export interface MenuGroup { key: string; title: string; items: MenuItem[] }

export function AddStepMenu({ subtitle, groups, label, onClose, onBack }: {
  subtitle: string;
  groups: MenuGroup[];
  label: string;
  onClose: () => void;
  onBack?: (() => void) | undefined;
}) {
  const t = useT('effects');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = groups
    .map(group => ({ ...group, items: group.items.filter(item => !needle || `${item.pill} ${item.hint}`.toLowerCase().includes(needle)) }))
    .filter(group => group.items.length);
  return (
    <div className="step-menu" role="dialog" aria-label={label} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <div className="step-menu__veil" onClick={onClose} />
      <div className="step-menu__panel">
        <div className="step-menu__sub">{subtitle}</div>
        <Input autoFocus value={query} placeholder={t('addMenu.search')} onChange={setQuery} />
        {onBack ? <button type="button" className="step-menu__back" onClick={onBack}>{t('addMenu.back')}</button> : null}
        <div className="step-menu__list">
          {shown.length ? shown.map(group => (
            <div className="step-menu__group" key={group.key}>
              <div className="step-menu__caps">{group.title}</div>
              {group.items.map(item => (
                <button type="button" className="step-menu__item" data-key={item.key} data-guide={`add-step-${item.key}`} key={item.key} onClick={() => { onClose(); item.run(); }}>
                  <span className={`step-plate step-plate--${item.tone}`}>{item.pill}</span>
                  <span className="step-menu__hint">{item.hint}</span>
                </button>
              ))}
            </div>
          )) : <p className="faint step-menu__none">{t('addMenu.none')}</p>}
        </div>
      </div>
    </div>
  );
}
