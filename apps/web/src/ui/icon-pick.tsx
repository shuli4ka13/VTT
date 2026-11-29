import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n/index.ts';
import { Input } from './primitives.tsx';
import { StateIcon } from './state-icon.tsx';
import './icon-pick.css';

export const ICONS: readonly string[] = [
  '😵', '💀', '🔥', '❄', '⚡', '☠', '🩸', '💤', '👁', '🙈', '🔇', '⛓',
  '🕸', '🧊', '😱', '😡', '🤢', '💫', '🌀', '🛡', '🩹', '🧠', '💪', '🦶',
  '⚔', '🗡', '🏹', '🪓', '🔫', '🎒', '🧪', '💊', '📜', '🔑', '💣', '🪙',
  '✨', '🔮', '🪄', '📖', '🌟', '☀', '🌙', '💧', '🌿', '🪨', '🌪', '🎲',
];

export function IconPick({ value, onChange, placeholder, label, bare }: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  label?: string;
  bare?: boolean;
}) {
  const t = useT('ui');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const toggle = () => {
    if (open) { setOpen(false); return; }
    const rect = button.current?.getBoundingClientRect();
    const width = Math.min(window.innerWidth - 8, 320);
    setAt(rect ? { top: rect.bottom + 4, left: Math.max(4, Math.min(rect.left, window.innerWidth - width - 4)) } : { top: 0, left: 0 });
    setOpen(true);
  };
  useEffect(() => {
    if (!open) return undefined;
    const away = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && !box.current?.contains(target) && !panel.current?.contains(target)) setOpen(false);
    };
    const drift = (event: Event) => { if (!(event.target instanceof Node && panel.current?.contains(event.target))) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', drift, true);
    window.addEventListener('resize', drift);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', drift, true);
      window.removeEventListener('resize', drift);
    };
  }, [open]);
  const pick = (next: string) => { onChange(next); setOpen(false); };
  return (
    <span ref={box} className="icon-pick">
      {!bare && (value.trim() || label) ? <StateIcon icon={value.trim() || undefined} label={label ?? ''} size="row" /> : null}
      <Input value={value} placeholder={placeholder ?? ''} onChange={onChange} />
      <button ref={button} type="button" className="icon-pick__open" aria-expanded={open} aria-label={t('iconPick.open')} title={t('iconPick.open')} onClick={toggle}>▾</button>
      {open && at ? createPortal(
        <span ref={panel} className="icon-pick__panel" role="group" aria-label={t('iconPick.label')} style={{ top: at.top, left: at.left }}>
          {ICONS.map(icon => (
            <button key={icon} type="button" className={`icon-pick__one${icon === value.trim() ? ' icon-pick__one--on' : ''}`} aria-label={icon} aria-pressed={icon === value.trim()} onClick={() => pick(icon)}>{icon}</button>
          ))}
          <button type="button" className="icon-pick__clear" disabled={!value.trim()} onClick={() => pick('')}>{t('iconPick.clear')}</button>
        </span>,
        document.body,
      ) : null}
    </span>
  );
}
