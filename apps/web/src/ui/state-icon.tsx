import './state-icon.css';

export type StateIconSize = 'token' | 'grid' | 'row';

export function StateIcon({ icon, label, size, left, decorative }: {
  icon?: string | undefined;
  label: string;
  size: StateIconSize;
  left?: string | null | undefined;
  decorative?: boolean;
}) {
  const glyph = icon?.trim() || Array.from(label.trim())[0]?.toUpperCase() || '·';
  const words = left ? `${label} — ${left}` : label;
  return (
    <span
      className={`state-icon state-icon--${size}${icon?.trim() ? '' : ' state-icon--letter'}`}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', title: words, 'aria-label': words })}
    >
      {glyph}
    </span>
  );
}
