import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { faceOf, initialsOf } from '@vtt/engine';
import type { Sheet } from '@vtt/schema';
import { useT } from '../i18n/index.ts';
import { Button } from './primitives.tsx';

export function Face({ sheet, name, className = '', children }: {
  sheet: Pick<Sheet, 'looks' | 'look' | 'name'>;
  name?: string;
  className?: string;
  children?: ReactNode;
}) {
  const face = faceOf(sheet);
  const [broken, setBroken] = useState<string | null>(null);
  const shown = face.token && broken !== face.token ? face.token : null;
  return (
    <span className={`face ${className}`.trim()} aria-hidden={shown ? undefined : true}>
      {shown ? (
        <img
          className="face__img"
          src={shown}
          alt={face.label ?? ''}
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          onError={() => setBroken(shown)}
        />
      ) : initialsOf(name ?? sheet.name ?? '')}
      {children}
    </span>
  );
}

export function ArtView({ src, label, onClose }: { src: string; label?: string; onClose: () => void }) {
  const t = useT('sheet');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="looks-art" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="looks-art__box" onClick={e => e.stopPropagation()}>
        <img className="looks-art__img" src={src} alt={label ?? ''} referrerPolicy="no-referrer" />
        <div className="looks-art__close"><Button onClick={onClose}>{t('looks.close')}</Button></div>
      </div>
    </div>
  );
}
