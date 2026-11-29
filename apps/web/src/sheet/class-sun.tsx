import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Compendium, System } from '@vtt/engine';
import type { Table } from '@vtt/schema';
import { useT } from '../i18n/index.ts';
import { stepWords } from './growth.ts';
import './growth.css';

type Row = NonNullable<Table['rows']>[number];

export const SUN_LEVELS = 20;

const SIZE = 1700;
const MID = SIZE / 2;
const REACH = 640;
const CARD_W = 220;
const CARD_H = 130;

const at = (level: number): { x: number; y: number } => {
  const angle = ((level - 1) / SUN_LEVELS) * Math.PI * 2 - Math.PI / 2;
  return { x: MID + Math.cos(angle) * REACH, y: MID + Math.sin(angle) * REACH };
};

export function ClassSun({ system, compendium, row, reached, onClose }: {
  system: System;
  compendium: Compendium | null | undefined;
  row: Row;
  reached?: number;
  onClose: () => void;
}) {
  const centred = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = centred.current;
    if (!box) return;
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
    box.scrollTop = (box.scrollHeight - box.clientHeight) / 2;
  }, []);
  const t = useT('sheet');
  const name = row.label ?? String(row.value);
  const levels = Array.from({ length: SUN_LEVELS }, (_, index) => index + 1);
  return createPortal(
    <div className="class-sun" role="dialog" aria-modal="true" aria-label={t('grow.sunTitle', { name })}>
      <header className="class-sun__head">
        <span className="class-sun__title">{t('grow.sunTitle', { name })}</span>
        <button type="button" className="drawer__x" aria-label={t('common:close')} onClick={onClose}>×</button>
      </header>
      <div className="class-sun__scroll" ref={centred}>
        <svg className="class-sun__canvas" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
          {levels.map(level => {
            const spot = at(level);
            const on = reached !== undefined && level <= reached;
            return <line key={`line-${level}`} className={`class-sun__line${on ? ' is-on' : ''}`} x1={MID} y1={MID} x2={spot.x} y2={spot.y} />;
          })}
          <foreignObject x={MID - 90} y={MID - 30} width={180} height={60}>
            <div className="class-sun__core">{name}</div>
          </foreignObject>
          {levels.map(level => {
            const spot = at(level);
            const on = reached !== undefined && level <= reached;
            const words = stepWords(system, compendium, row, level);
            return (
              <foreignObject key={level} x={spot.x - CARD_W / 2} y={spot.y - CARD_H / 2} width={CARD_W} height={CARD_H}>
                <div className={`class-sun__ray${on ? ' is-on' : ''}`} data-level={level}>
                  <b className="class-sun__level">{level}</b>
                  {words.gives.map(give => <div key={`${give.kind}:${give.id}`} className="class-sun__give">{give.label}</div>)}
                  {words.picks.map(pick => (
                    <div key={pick.key} className="class-sun__pick">{t(pick.count > 1 ? 'grow.pickMany' : 'grow.pickOne', { label: pick.label, n: pick.count })}</div>
                  ))}
                </div>
              </foreignObject>
            );
          })}
        </svg>
      </div>
    </div>,
    document.body,
  );
}
