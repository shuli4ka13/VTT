import { useEffect } from 'react';
import { undoEdit, redoEdit, useEditHistory } from '../../store/world.ts';
import { Button } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';

const typingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null);

export function useUndoKeys(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z') return;
      if (typingTarget(event.target)) return;
      event.preventDefault();
      if (event.shiftKey) redoEdit(); else undoEdit();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}

export function UndoButtons() {
  const t = useT('constructor');
  const { canUndo, canRedo } = useEditHistory();
  return <span className="worldbar__undo">
    <Button size="sm" variant="ghost" title={t('bar.undoTitle')} disabled={!canUndo} onClick={() => { undoEdit(); }}>{t('bar.undo')}</Button>
    <Button size="sm" variant="ghost" title={t('bar.redoTitle')} disabled={!canRedo} onClick={() => { redoEdit(); }}>{t('bar.redo')}</Button>
  </span>;
}
