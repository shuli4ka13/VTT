// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';
import type { RoomState } from '@vtt/schema';
import { useRoom } from '../../store/room.ts';
import { useModules } from '../../store/modules.ts';
import { loadInto, manifestOf, roomWith } from '../../store/module-fixture.ts';
import { iconOf } from '../../sheet/views/icons.tsx';
import { Animated } from '../../sheet/views/animated.tsx';
import { Pips } from '../../sheet/views/number.tsx';
import { ShowLayer } from './show-layer.tsx';
import { BackdropPanel } from './backdrop.tsx';

const lottie = vi.hoisted(() => ({ breaks: true }));

vi.mock('../../ui/lottie.tsx', () => ({
  Lottie: ({ onFail }: { onFail?: () => void }) => { if (lottie.breaks) queueMicrotask(() => onFail?.()); return <span data-testid="lottie" />; },
}));

const icons = manifestOf('ab/hearts', { 'counter-icons': [{ key: 'heart', full: 'full.png', empty: 'empty.png' }], 'value-animation': [{ key: 'meter', file: 'm.json', frames: [0, 10, 20] }] }, {}, ['full.png', 'empty.png', 'm.json']);
const spent = manifestOf('ab/coins', { 'counter-icons': [{ key: 'coin', full: 'full.png', empty: 'empty.png', spend: 'spend.json' }] }, {}, ['full.png', 'empty.png', 'spend.json']);
const fx = manifestOf('ab/fire', { fx: [{ key: 'boom', file: 'boom.json', kind: 'on-target', ms: 700 }] }, {}, ['boom.json']);
const art = manifestOf('ab/maps', { backdrops: [{ key: 'cave', label: { ru: 'Пещера', en: 'Cave' }, art: 'cave.png' }] }, {}, ['cave.png']);

const enable = (...ids: string[]): RoomState => {
  const room = roomWith({ sheets: [{ id: 'a' }, { id: 'b' }] as never, modules: ids.map(id => ({ id, version: '1.0.0', level: 'room' as const })) });
  useRoom.setState({ room, plays: [] });
  return room;
};

describe('точки модулей за столом', () => {
  beforeEach(() => { lottie.breaks = true; cleanup(); useModules.setState({ loaded: {} }); useRoom.setState({ room: null, plays: [] }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('иконки точек: ссылка на модуль даёт картинки полного и пустого', () => {
    loadInto(icons);
    enable('ab/hearts');
    const draw = iconOf('ab/hearts:heart')!;
    expect(draw).not.toBeNull();
    const { container } = render(<>{draw(true)}{draw(false)}</>);
    const srcs = [...container.querySelectorAll('img')].map(one => one.getAttribute('src'));
    expect(srcs).toHaveLength(2);
    expect(srcs[0]).not.toBe(srcs[1]);
    expect(srcs[0]).toMatch(/^\/api\/m\//u);
    expect(iconOf('ab/none:heart')).toBeNull();
  });

  it('иконки с тратой: погасшие точки проигрывают анимацию траты, рост и иконки без траты — нет', () => {
    lottie.breaks = false;
    loadInto(spent);
    loadInto(icons);
    enable('ab/coins', 'ab/hearts');
    const { container, rerender } = render(<Pips value={3} max={4} label="Монеты" control={{ icons: 'ab/coins:coin' }} />);
    expect(container.querySelectorAll('[data-testid="lottie"]')).toHaveLength(0);
    rerender(<Pips value={1} max={4} label="Монеты" control={{ icons: 'ab/coins:coin' }} />);
    const pips = [...container.querySelectorAll('.v-pip')];
    expect(pips.map(one => one.querySelector('[data-testid="lottie"]') !== null)).toEqual([false, true, true, false]);
    rerender(<Pips value={4} max={4} label="Монеты" control={{ icons: 'ab/coins:coin' }} />);
    expect(container.querySelectorAll('[data-testid="lottie"]')).toHaveLength(0);
    rerender(<Pips value={4} max={4} label="Жизнь" control={{ icons: 'ab/hearts:heart' }} />);
    rerender(<Pips value={2} max={4} label="Жизнь" control={{ icons: 'ab/hearts:heart' }} />);
    expect(container.querySelectorAll('[data-testid="lottie"]')).toHaveLength(0);
  });

  it('«Анимация по значению» без модуля рисуется точками', () => {
    const { container } = render(<Animated value={2} label="сила" min={0} max={3} control={{ anim: 'ab/none:meter' }} />);
    expect(container.querySelectorAll('.v-pip')).toHaveLength(3);
    expect(container.querySelector('.v-animated')).toBeNull();
  });

  it('«Анимация по значению» с модулем показывает плеер', () => {
    loadInto(icons);
    enable('ab/hearts');
    const { container } = render(<Animated value={1} label="сила" min={0} max={2} control={{ anim: 'ab/hearts:meter' }} />);
    expect(container.querySelector('.v-animated')).not.toBeNull();
  });

  it('показ модуля: не загрузилось — рисуется встроенная анимация того же вида', async () => {
    loadInto(fx);
    enable('ab/fire');
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 10, top: 10, width: 40, height: 40, right: 50, bottom: 50, x: 10, y: 10, toJSON: () => ({}) }));
    render(<><button data-id="a" /><button data-id="b" /><ShowLayer /></>);
    useRoom.setState({ plays: [{ id: 'p1', fx: 'hit', own: 'ab/fire:boom', from: 'a', to: ['b'], at: 0 }] });
    await vi.waitFor(() => expect(document.querySelector('.show--hit')).not.toBeNull());
    expect(document.querySelector('.show--module')).toBeNull();
  });

  it('показ модуля: файл на месте — рисуется плеер', async () => {
    lottie.breaks = false;
    loadInto(fx);
    enable('ab/fire');
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 10, top: 10, width: 40, height: 40, right: 50, bottom: 50, x: 10, y: 10, toJSON: () => ({}) }));
    render(<><button data-id="a" /><button data-id="b" /><ShowLayer /></>);
    useRoom.setState({ plays: [{ id: 'p2', fx: 'hit', own: 'ab/fire:boom', from: 'a', to: ['b'], at: 0 }] });
    await vi.waitFor(() => expect(document.querySelector('.show--module')).not.toBeNull());
  });

  it('фоны пака добавляются в библиотеку «Фон» с пометкой модуля', () => {
    loadInto(art);
    const room = enable('ab/maps');
    render(<BackdropPanel room={room} />);
    expect(screen.getByText('Пещера')).toBeTruthy();
    expect(screen.getByText(/из модуля «Pack»/u)).toBeTruthy();
  });
});
