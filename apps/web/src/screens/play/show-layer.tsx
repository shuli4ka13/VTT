import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRoom } from '../../store/room.ts';
import type { Play } from '../../store/room.ts';
import './show-layer.css';

const LONG_MS = 1000;
const CALM_MS = 450;
const SHAKE_FX: readonly string[] = ['hit', 'crit'];

interface Spot { id: string; x: number; y: number; w: number; h: number; node: HTMLElement }

const calmMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function pieceNode(id: string): HTMLElement | null {
  for (const node of document.querySelectorAll<HTMLElement>('[data-id]')) {
    if (node.dataset.id !== id) continue;
    const box = node.getBoundingClientRect();
    if (box.width > 0 && box.height > 0) return node;
  }
  return null;
}

const spotOf = (id: string): Spot | null => {
  const node = pieceNode(id);
  if (!node) return null;
  const box = node.getBoundingClientRect();
  return { id, x: box.left, y: box.top, w: box.width, h: box.height, node };
};

function Shown({ play, calm, done }: { play: Play; calm: boolean; done: (id: string) => void }) {
  const [spots, setSpots] = useState<{ from: Spot | null; to: Spot[] } | null>(null);
  useLayoutEffect(() => {
    const from = play.from ? spotOf(play.from) : null;
    const to = play.to.map(spotOf).filter((one): one is Spot => one !== null);
    if (!to.length && !from) { done(play.id); return; }
    setSpots({ from, to: to.length ? to : from ? [from] : [] });
  }, [play.id]);
  useEffect(() => {
    if (!spots) return;
    const shaken = !calm && SHAKE_FX.includes(play.fx) ? spots.to.map(one => one.node) : [];
    for (const node of shaken) node.classList.add('show-shake');
    const timer = setTimeout(() => done(play.id), calm ? CALM_MS : LONG_MS);
    return () => {
      clearTimeout(timer);
      for (const node of shaken) node.classList.remove('show-shake');
    };
  }, [spots]);
  if (!spots) return null;
  const fx = play.fx === 'bolt' && !spots.from ? 'burst' : play.fx;
  return (
    <>
      {spots.to.map(spot => (
        <span
          key={spot.id}
          className={`show show--${fx}${calm ? ' show--calm' : ''}`}
          data-show={play.fx}
          data-on={spot.id}
          style={{
            left: spot.x, top: spot.y, width: spot.w, height: spot.h,
            ...(fx === 'bolt' && spots.from ? { '--show-dx': `${spots.from.x + spots.from.w / 2 - (spot.x + spot.w / 2)}px`, '--show-dy': `${spots.from.y + spots.from.h / 2 - (spot.y + spot.h / 2)}px` } : {}),
          } as React.CSSProperties}
        />
      ))}
    </>
  );
}

export function ShowLayer() {
  const plays = useRoom(s => s.plays);
  const endPlay = useRoom(s => s.endPlay);
  if (!plays.length) return null;
  const calm = calmMotion();
  return createPortal(
    <div className="show-layer" aria-hidden="true">
      {plays.map(play => <Shown key={play.id} play={play} calm={calm} done={endPlay} />)}
    </div>,
    document.body,
  );
}
