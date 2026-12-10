import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { SUN_KINDS, SUN_STAGES } from '@vtt/engine';
import type { Sun, SunKind, System } from '@vtt/engine';
import { useT } from '../../../../../i18n/author.ts';
import type { Placed } from '../layout.ts';
import { useMark } from '../numbers.ts';
import { KIND_MARK, kindStyle, nameOf } from './parts.tsx';
import { mergeMeddle } from './meddle.tsx';
import { RayBody } from './ray-body.tsx';
import { GroupBody } from './group-body.tsx';
import './windows.css';

export interface BubbleWindowProps {
  system: System;
  effectId: string;
  sun: Sun;
  placed: Placed;
  onClose: () => void;
  onOpenEffect: (id: string) => void;
  onOpenForm: (step: number | null) => void;
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

const NEAR_W = 380;
const NEAR_GAP = 16;

function nearOf(anchor: string | undefined): { left: number; top: number } | null {
  if (!anchor) return null;
  const bubble = document.querySelector(`[data-bubble="${CSS.escape(anchor)}"]`);
  if (!bubble) return null;
  const rect = bubble.getBoundingClientRect();
  const right = rect.right + NEAR_GAP;
  const left = right + NEAR_W <= window.innerWidth - 8 ? right : Math.max(8, rect.left - NEAR_GAP - NEAR_W);
  const top = Math.max(8, Math.min(rect.top, window.innerHeight - 320));
  return { left, top };
}

function Frame({ kind, mark, title, sub, onClose, footer, children, anchor }: {
  kind: SunKind;
  mark: string;
  title: string;
  sub: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
  anchor?: string;
}) {
  const t = useT('sunWindow');
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => { setNear(nearOf(anchor)); }, [anchor]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); return; }
      if (event.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const at = document.activeElement;
      if (event.shiftKey && (at === first || at === box.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && at === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before && document.contains(before)) before.focus();
    };
  }, []);
  return createPortal(
    <div className={near ? 'sunw sunw--near' : 'sunw'}>
      <div className="sunw__veil" onClick={onClose} />
      <div ref={box} className="sunw__box" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        {...(near ? { style: { left: near.left, top: near.top } } : {})}>
        <header className="sunw__head">
          <span className="sunw__badge" style={kindStyle(kind)} aria-hidden="true">{mark}</span>
          <div className="sunw__titles">
            <h2 className="sunw__title">{title}</h2>
            <span className="faint">{sub}</span>
          </div>
          <button type="button" className="sunw__x" aria-label={t('closeX')} onClick={onClose}>×</button>
        </header>
        <div className="sunw__body">{children}</div>
        <footer className="sunw__foot">
          {footer}
          <button type="button" className="btn" onClick={onClose}>{t('close')}</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export function BubbleWindow(props: BubbleWindowProps): ReactElement | null {
  const { placed } = props;
  if (placed.what === 'ray' && placed.ray) return <RayWindow {...props} />;
  if (placed.what === 'group' && placed.group) return <GroupWindow {...props} />;
  return null;
}

function RayWindow({ system, effectId, sun, placed, onClose, onOpenEffect, onOpenForm }: BubbleWindowProps) {
  const t = useT('sunWindow');
  const ray = placed.ray!;
  const mark = useMark(ray);
  return (
    <Frame
      kind={ray.kind}
      mark={mark.text ?? ''}
      title={mark.text ? t('step.title', { n: mark.text, label: ray.label }) : ray.label}
      sub={`${SUN_STAGES[ray.stage]} · ${SUN_KINDS[ray.kind]}`}
      onClose={onClose}
      footer={<button type="button" className="btn btn--primary" onClick={() => onOpenForm(ray.span?.part === 'steps' ? ray.span.from : null)}>{t('openForm')}</button>}
    >
      <RayBody system={system} effectId={effectId} sun={sun} ray={ray} onOpenEffect={onOpenEffect} />
    </Frame>
  );
}

function GroupWindow({ system, effectId, sun, placed, onClose, onOpenEffect }: BubbleWindowProps) {
  const t = useT('sunWindow');
  const group = placed.group!;
  const names = group.items.map(item => item.label).filter((name, at, all) => all.indexOf(name) === at).join(', ');
  const calledIds = [...new Set(group.items.filter(item => item.role === 'calls').map(item => item.ref?.effect).filter((id): id is string => Boolean(id)))];
  const title = group.role === 'calls'
    ? (calledIds.length === 1 ? t('call.title', { name: nameOf(system, calledIds[0]!) }) : t('call.titleMany', { names }))
    : group.role === 'sets' && group.kind === 'tag' ? t('tag.title', { names })
    : group.role === 'seam' ? t('seam.title', { names })
    : group.role === 'stand' ? t('stand.title')
    : group.role === 'meddle' ? t('meddle.title')
    : group.role === 'gives' ? t('gives.title', { names })
    : group.role === 'sets' ? t('sets.title', { names })
    : t('reads.title', { names });
  const stand = group.role === 'stand' ? group.items.find(item => item.stand)?.stand : undefined;
  const meddle = group.role === 'meddle' ? mergeMeddle(group.items) : null;
  const footer = stand ? (
    <button type="button" className="btn" onClick={() => { onOpenEffect(stand.effect); onClose(); }}>{t('stand.open', { name: nameOf(system, stand.effect) })}</button>
  ) : meddle ? (
    <span className="sunw__tally">
      <span>{t('meddle.edits')} · <b>{meddle.sources.length}</b></span>
      <span>{t('meddle.asks')} · <b>{meddle.asks.length}</b></span>
    </span>
  ) : undefined;
  return (
    <Frame kind={group.kind} mark={KIND_MARK[group.kind]} title={title} sub={SUN_KINDS[group.kind]} onClose={onClose} anchor={placed.id} {...(footer ? { footer } : {})}>
      <GroupBody system={system} effectId={effectId} sun={sun} group={group} {...(placed.ray ? { ray: placed.ray } : {})} onOpenEffect={onOpenEffect} />
    </Frame>
  );
}
