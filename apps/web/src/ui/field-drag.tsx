import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';

export interface DraggedField {
  table: string;
  column: string;
  label: string;
  origin: 'outline' | 'sheet' | 'donor';
  block?: string;
  from?: string;
}

interface FieldDragState {
  field: DraggedField | null;
  hint: string | null;
  begin: (field: DraggedField) => void;
  say: (hint: string | null) => void;
  end: () => void;
}

export const useFieldDrag = create<FieldDragState>(set => ({
  field: null,
  hint: null,
  begin: field => set({ field, hint: null }),
  say: hint => set(state => (state.hint === hint ? state : { hint })),
  end: () => set(state => (state.field === null && state.hint === null ? state : { field: null, hint: null })),
}));

export function DragHint({ only }: { only?: 'donor' | 'field' }) {
  const hint = useFieldDrag(s => s.hint);
  const carried = useFieldDrag(s => s.field !== null && (only === undefined || (only === 'donor') === (s.field.origin === 'donor')));
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!carried) return undefined;
    const follow = (event: DragEvent) => setAt({ x: event.clientX || 0, y: event.clientY || 0 });
    document.addEventListener('dragover', follow, true);
    return () => document.removeEventListener('dragover', follow, true);
  }, [carried]);
  if (!carried || hint === null || !at) return null;
  return createPortal(<div className="drag-hint" role="status" ref={node => { if (node) { node.style.left = `${at.x + 14}px`; node.style.top = `${at.y + 16}px`; } }}>{hint}</div>, document.body);
}
