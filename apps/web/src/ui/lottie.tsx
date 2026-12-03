import { useEffect, useRef } from 'react';
import { calmMotion } from './motion.ts';

interface Player {
  destroy: () => void;
  goToAndStop: (value: number, isFrame?: boolean) => void;
  playSegments: (segments: [number, number], force?: boolean) => void;
  addEventListener: (name: string, handler: () => void) => void;
}

export const loadPlayer = async () => (await import('lottie-web/build/player/lottie_light')).default;

export function Lottie({ src, frame, loop, className, onFail, onEnd }: {
  src: string;
  frame?: number;
  loop?: boolean;
  className?: string;
  onFail?: () => void;
  onEnd?: () => void;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const player = useRef<Player | null>(null);
  const was = useRef<number | undefined>(undefined);
  const fail = useRef(onFail);
  const end = useRef(onEnd);
  fail.current = onFail;
  end.current = onEnd;
  const start = useRef(frame);
  const latest = useRef(frame);
  latest.current = frame;

  useEffect(() => {
    let dead = false;
    loadPlayer().then(lottie => {
      if (dead || !box.current) return;
      const one = lottie.loadAnimation({
        container: box.current, renderer: 'svg', loop: Boolean(loop), autoplay: start.current === undefined, path: src,
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet' },
      }) as unknown as Player;
      player.current = one;
      one.addEventListener('data_failed', () => fail.current?.());
      one.addEventListener('error', () => fail.current?.());
      one.addEventListener('complete', () => end.current?.());
      if (start.current !== undefined) {
        one.addEventListener('DOMLoaded', () => {
          const now = latest.current ?? start.current!;
          one.goToAndStop(now, true);
          was.current = now;
        });
      }
    }).catch(() => { if (!dead) fail.current?.(); });
    return () => { dead = true; player.current?.destroy(); player.current = null; };
  }, [src, loop]);

  useEffect(() => {
    const one = player.current;
    if (!one || frame === undefined) return;
    if (was.current === undefined || was.current === frame || calmMotion()) one.goToAndStop(frame, true);
    else one.playSegments([was.current, frame], true);
    was.current = frame;
  }, [frame]);

  return <span ref={box} className={className} aria-hidden="true" />;
}
