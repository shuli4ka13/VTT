import { useEffect } from 'react';
import { initialsOf } from '@vtt/engine';
import { useT } from '../i18n/index.ts';
import { usePicture } from '../ui/face.tsx';
import './art-view.css';

export function ArtView({ src, name, label, at, count, onClose }: {
  src: string;
  name: string;
  label?: string;
  at: number;
  count: number;
  onClose: () => void;
}) {
  const t = useT('sheet');
  const { shown, fail } = usePicture(src);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="art-view" role="dialog" aria-modal="true" aria-label={name} onClick={onClose}>
      <div className="art-view__box" onClick={e => e.stopPropagation()}>
        {shown
          ? <img className="art-view__img" src={shown} alt={label ?? ''} referrerPolicy="no-referrer" onError={fail} />
          : <span className="art-view__initials" aria-hidden="true">{initialsOf(name)}</span>}
        <div className="art-view__caption">
          <div className="art-view__name">{name}</div>
          <div className="art-view__look">{label ? t('looks.shown', { label, n: at, count }) : t('looks.shownBare', { n: at, count })}</div>
        </div>
        <button type="button" className="art-view__close" onClick={onClose}>{t('looks.close')}</button>
      </div>
    </div>
  );
}
