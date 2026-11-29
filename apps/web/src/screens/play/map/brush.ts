import type { Canvas, CanvasKit, Paint, Surface } from 'canvaskit-wasm';
import { loadSkia } from './skia.ts';

export interface Brush {
  begin(width: number, height: number): void;
  color(value: string): void;
  thickness(value: number): void;
  line(x1: number, y1: number, x2: number, y2: number): void;
  circle(x: number, y: number, radius: number, filled?: boolean): void;
  rect(x: number, y: number, width: number, height: number, filled?: boolean): void;
  end(): void;
  dispose(): void;
}

export type Stroke =
  | { op: 'begin'; width: number; height: number }
  | { op: 'line'; color: string; thickness: number; x1: number; y1: number; x2: number; y2: number }
  | { op: 'circle'; color: string; thickness: number; x: number; y: number; radius: number; filled: boolean }
  | { op: 'rect'; color: string; thickness: number; x: number; y: number; width: number; height: number; filled: boolean }
  | { op: 'end' };

export function recordingBrush(): Brush & { strokes: Stroke[] } {
  const strokes: Stroke[] = [];
  let color = '#000000';
  let thickness = 1;
  return {
    strokes,
    begin: (width, height) => { strokes.length = 0; strokes.push({ op: 'begin', width, height }); },
    color: value => { color = value; },
    thickness: value => { thickness = value; },
    line: (x1, y1, x2, y2) => { strokes.push({ op: 'line', color, thickness, x1, y1, x2, y2 }); },
    circle: (x, y, radius, filled = false) => { strokes.push({ op: 'circle', color, thickness, x, y, radius, filled }); },
    rect: (x, y, width, height, filled = false) => { strokes.push({ op: 'rect', color, thickness, x, y, width, height, filled }); },
    end: () => { strokes.push({ op: 'end' }); },
    dispose: () => undefined,
  };
}

export function flatBrush(canvas: HTMLCanvasElement): Brush | null {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const ratio = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  return {
    begin: (width, height) => {
      const dpr = ratio();
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
    },
    color: value => { context.strokeStyle = value; context.fillStyle = value; },
    thickness: value => { context.lineWidth = value; },
    line: (x1, y1, x2, y2) => { context.beginPath(); context.moveTo(x1, y1); context.lineTo(x2, y2); context.stroke(); },
    circle: (x, y, radius, filled) => {
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      if (filled) context.fill(); else context.stroke();
    },
    rect: (x, y, width, height, filled) => { if (filled) context.fillRect(x, y, width, height); else context.strokeRect(x, y, width, height); },
    end: () => undefined,
    dispose: () => undefined,
  };
}

function skiaBrush(kit: CanvasKit, canvas: HTMLCanvasElement): Brush | null {
  let surface: Surface | null = kit.MakeWebGLCanvasSurface(canvas);
  if (!surface) return null;
  let sk: Canvas | null = null;
  let size = `${canvas.width}x${canvas.height}`;
  const paint: Paint = new kit.Paint();
  paint.setAntiAlias(true);
  const ratio = () => (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1);
  const draw = (use: (on: Canvas) => void) => { if (sk) use(sk); };
  return {
    begin: (width, height) => {
      const dpr = ratio();
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      const key = `${w}x${h}`;
      if (!surface || key !== size) {
        surface?.delete();
        canvas.width = w;
        canvas.height = h;
        surface = kit.MakeWebGLCanvasSurface(canvas);
        size = key;
      }
      sk = surface ? surface.getCanvas() : null;
      draw(on => { on.clear(kit.TRANSPARENT); on.save(); on.scale(dpr, dpr); });
    },
    color: value => { paint.setColor(kit.parseColorString(value)); },
    thickness: value => { paint.setStrokeWidth(value); },
    line: (x1, y1, x2, y2) => {
      paint.setStyle(kit.PaintStyle.Stroke);
      draw(on => on.drawLine(x1, y1, x2, y2, paint));
    },
    circle: (x, y, radius, filled) => {
      paint.setStyle(filled ? kit.PaintStyle.Fill : kit.PaintStyle.Stroke);
      draw(on => on.drawCircle(x, y, radius, paint));
    },
    rect: (x, y, width, height, filled) => {
      paint.setStyle(filled ? kit.PaintStyle.Fill : kit.PaintStyle.Stroke);
      draw(on => on.drawRect(kit.XYWHRect(x, y, width, height), paint));
    },
    end: () => { draw(on => on.restore()); surface?.flush(); },
    dispose: () => { sk = null; surface?.delete(); surface = null; paint.delete(); },
  };
}

export async function makeBrush(canvas: HTMLCanvasElement): Promise<Brush | null> {
  const kit = await loadSkia();
  if (kit) {
    const brush = skiaBrush(kit, canvas);
    if (brush) return brush;
  }
  return flatBrush(canvas);
}
