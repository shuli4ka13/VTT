import './state-icon.css';

export type StateIconSize = 'token' | 'grid' | 'row';

export function StateIcon({ icon, label, size, left, decorative, art }: {
  icon?: string | undefined;
  art?: string | undefined;
  label: string;
  size: StateIconSize;
  left?: string | null | undefined;
  decorative?: boolean;
}) {
  const glyph = icon?.trim() || Array.from(label.trim())[0]?.toUpperCase() || '·';
  const words = left ? `${label} — ${left}` : label;
  return (
    <span
      className={`state-icon state-icon--${size}${icon?.trim() || art ? '' : ' state-icon--letter'}`}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', title: words, 'aria-label': words })}
    >
      {art ? <img className="state-icon__art" src={art} alt="" draggable={false} /> : glyph}
    </span>
  );
}
