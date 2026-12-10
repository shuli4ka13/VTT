import type { CanvasKit } from 'canvaskit-wasm';

let loading: Promise<CanvasKit | null> | null = null;

export function loadSkia(): Promise<CanvasKit | null> {
  loading ??= (async () => {
    try {
      const [{ default: init }, { default: wasm }] = await Promise.all([
        import('canvaskit-wasm'),
        import('canvaskit-wasm/bin/canvaskit.wasm?url'),
      ]);
      return await init({ locateFile: () => wasm });
    } catch {
      return null;
    }
  })();
  return loading;
}
