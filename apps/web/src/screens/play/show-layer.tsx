import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { splitRef } from '@vtt/engine';
import { useRoom } from '../../store/room.ts';
import { useActive, useSound, findRef, pathUrl } from '../../store/modules.ts';
import type { Active } from '../../store/modules.ts';
import { Lottie } from '../../ui/lottie.tsx';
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

export function moduleFx(actives: Active[], play: Play) {
  const ref = play.own ?? (splitRef(play.fx) ? play.fx : undefined);
  const found = findRef(actives, 'fx', ref);
  const src = found ? pathUrl(found, found.element.file) : null;
  if (!found || !src) return null;
  const ms = typeof found.element.ms === 'number' ? found.element.ms : LONG_MS;
  return { src, ms, sound: pathUrl(found, found.element.sound), kind: String(found.element.kind) };
}

function Shown({ play, calm, done, actives }: { play: Play; calm: boolean; done: (id: string) => void; actives: Active[] }) {
  const own = calm ? null : moduleFx(actives, play);
  const [broken, setBroken] = useState(false);
  const sound = useSound(s => s.on);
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
    const timer = setTimeout(() => done(play.id), calm ? CALM_MS : own && !broken ? own.ms : LONG_MS);
    return () => {
      clearTimeout(timer);
      for (const node of shaken) node.classList.remove('show-shake');
    };
  }, [spots]);
  if (!spots) return null;
  const named = splitRef(play.fx) ? 'burst' : play.fx;
  const fx = named === 'bolt' && !spots.from ? 'burst' : named;
  return (
    <>
      {own && !broken && sound && own.sound ? <audio src={own.sound} autoPlay /> : null}
      {spots.to.map(spot => (
        <span
          key={spot.id}
          className={own && !broken ? `show show--module show--${own.kind}` : `show show--${fx}${calm ? ' show--calm' : ''}`}
          data-show={play.fx}
          data-on={spot.id}
          style={{
            left: spot.x, top: spot.y, width: spot.w, height: spot.h,
            ...((fx === 'bolt' || (own && !broken && own.kind === 'projectile')) && spots.from ? { '--show-dx': `${spots.from.x + spots.from.w / 2 - (spot.x + spot.w / 2)}px`, '--show-dy': `${spots.from.y + spots.from.h / 2 - (spot.y + spot.h / 2)}px` } : {}),
          } as React.CSSProperties}
        >
          {own && !broken ? <Lottie src={own.src} className="show__art" onFail={() => setBroken(true)} /> : null}
        </span>
      ))}
    </>
  );
}

export function ShowLayer() {
  const plays = useRoom(s => s.plays);
  const endPlay = useRoom(s => s.endPlay);
  const actives = useActive();
  if (!plays.length) return null;
  const calm = calmMotion();
  return createPortal(
    <div className="show-layer" aria-hidden="true">
      {plays.map(play => <Shown key={play.id} play={play} calm={calm} done={endPlay} actives={actives} />)}
    </div>,
    document.body,
  );
}
