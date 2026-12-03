// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';

const made: { handlers: Record<string, () => void>; calls: unknown[][] }[] = [];

vi.mock('lottie-web/build/player/lottie_light', () => ({
  default: {
    loadAnimation: () => {
      const one = {
        handlers: {} as Record<string, () => void>,
        calls: [] as unknown[][],
        destroy: () => {},
        goToAndStop: (...args: unknown[]) => { one.calls.push(['stop', ...args]); },
        playSegments: (...args: unknown[]) => { one.calls.push(['play', ...args]); },
        addEventListener: (name: string, handler: () => void) => { one.handlers[name] = handler; },
      };
      made.push(one);
      return one;
    },
  },
}));

const { Lottie } = await import('./lottie.tsx');

const calm = (on: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: on && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
};

describe('Lottie', () => {
  afterEach(() => { cleanup(); made.length = 0; });

  it('кадр, сменившийся до загрузки файла, встаёт после загрузки, а не кадр первого рендера', async () => {
    calm(false);
    const view = render(<Lottie src="a.json" frame={1} />);
    view.rerender(<Lottie src="a.json" frame={5} />);
    await waitFor(() => expect(made).toHaveLength(1));
    made[0]!.handlers.DOMLoaded!();
    expect(made[0]!.calls).toEqual([['stop', 5, true]]);
  });

  it('при «меньше движения» кадр встаёт сразу, без проигрывания', async () => {
    calm(true);
    const view = render(<Lottie src="a.json" frame={1} />);
    await waitFor(() => expect(made).toHaveLength(1));
    made[0]!.handlers.DOMLoaded!();
    view.rerender(<Lottie src="a.json" frame={4} />);
    expect(made[0]!.calls).toEqual([['stop', 1, true], ['stop', 4, true]]);
  });

  it('без «меньше движения» смена кадра проигрывается отрезком', async () => {
    calm(false);
    const view = render(<Lottie src="a.json" frame={1} />);
    await waitFor(() => expect(made).toHaveLength(1));
    made[0]!.handlers.DOMLoaded!();
    view.rerender(<Lottie src="a.json" frame={4} />);
    expect(made[0]!.calls).toEqual([['stop', 1, true], ['play', [1, 4], true]]);
  });
});
