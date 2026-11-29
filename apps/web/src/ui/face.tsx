import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { faceOf, initialsOf } from '@vtt/engine';
import type { Sheet } from '@vtt/schema';
import { useT } from '../i18n/index.ts';
import { useRoom } from '../store/room.ts';
import { Button } from './primitives.tsx';

export function usePicture(src: string | null | undefined): { shown: string | null; fail: () => void } {
  const [broken, setBroken] = useState<string | null>(null);
  const shown = src && broken !== src ? src : null;
  return { shown, fail: () => { if (shown) setBroken(shown); } };
}

export function Picture({ src, className, alt = '' }: { src: string; className: string; alt?: string }) {
  const { shown, fail } = usePicture(src);
  if (!shown) return null;
  return <img className={className} src={shown} alt={alt} loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={fail} />;
}

export const useShownLook = (sheetId: string | undefined): string | undefined =>
  useRoom(state => (sheetId ? state.room?.faces?.[sheetId] : undefined));

export function Face({ sheet, name, className = '', children }: {
  sheet: Pick<Sheet, 'looks' | 'look' | 'name'> & { id?: string };
  name?: string;
  className?: string;
  children?: ReactNode;
}) {
  const face = faceOf(sheet, useShownLook(sheet.id));
  const { shown, fail } = usePicture(face.token);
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
          onError={fail}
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
