import type { Brush } from './brush.ts';
import type { Camera, View } from './camera.ts';
import { toScreen } from './camera.ts';
import type { Frame, FramePiece } from './frame.ts';

export const INK = {
  grid: 'rgba(235, 235, 255, 0.3)',
  gridUnder: 'rgba(10, 10, 25, 0.35)',
  edge: 'rgba(120, 120, 150, 0.7)',
  turn: 'rgb(224, 165, 38)',
  target: 'rgb(26, 166, 166)',
  picked: 'rgb(91, 95, 214)',
  near: 'rgba(91, 95, 214, 0.9)',
  nearFill: 'rgba(91, 95, 214, 0.12)',
  measure: 'rgb(26, 166, 166)',
  barBack: 'rgba(20, 20, 40, 0.55)',
  good: 'rgb(58, 167, 90)',
  warn: 'rgb(224, 165, 38)',
  bad: 'rgb(210, 74, 74)',
  shadow: 'rgba(20, 20, 40, 0.35)',
  landing: 'rgba(91, 95, 214, 0.25)',
} as const;

export interface Carry { id: string; x: number; y: number; cell: { x: number; y: number } | null }

export interface Extras {
  near: boolean;
  carry: Carry | null;
  bars?: Record<string, { color: string | null; height: number | null }>;
}

export const barTone = (share: number): string => (share > 50 ? INK.good : share > 25 ? INK.warn : INK.bad);

const centerOf = (camera: Camera, piece: { x: number; y: number }) => toScreen(camera, piece.x + 0.5, piece.y + 0.5);

function ring(brush: Brush, camera: Camera, piece: FramePiece, color: string, grow: number) {
  const at = centerOf(camera, piece);
  brush.color(color);
  brush.thickness(Math.max(2, camera.zoom / 16));
  brush.circle(at.x, at.y, camera.zoom * (0.48 + grow));
}

export function paintFrame(brush: Brush, frame: Frame, view: View, camera: Camera, extras: Extras): void {
  brush.begin(view.w, view.h);
  const zoom = camera.zoom;
  const left = camera.x;
  const top = camera.y;
  const right = left + frame.cols * zoom;
  const bottom = top + frame.rows * zoom;
  for (const [ink, width] of [[INK.gridUnder, 3], [INK.grid, 1]] as const) {
    brush.color(ink);
    brush.thickness(width);
    for (let col = 1; col < frame.cols; col += 1) brush.line(left + col * zoom, top, left + col * zoom, bottom);
    for (let row = 1; row < frame.rows; row += 1) brush.line(left, top + row * zoom, right, top + row * zoom);
  }
  brush.color(INK.edge);
  brush.thickness(2);
  brush.rect(left, top, frame.cols * zoom, frame.rows * zoom);

  const picked = frame.pieces.find(piece => piece.picked);
  if (picked && extras.near) {
    const corner = toScreen(camera, picked.x - 1, picked.y - 1);
    brush.color(INK.nearFill);
    brush.rect(corner.x, corner.y, zoom * 3, zoom * 3, true);
    brush.color(INK.near);
    brush.thickness(2);
    brush.rect(corner.x, corner.y, zoom * 3, zoom * 3);
  }
  if (picked) {
    for (const target of frame.pieces.filter(piece => piece.target && piece.id !== picked.id)) {
      const a = centerOf(camera, picked);
      const b = centerOf(camera, target);
      brush.color(INK.measure);
      brush.thickness(2);
      brush.line(a.x, a.y, b.x, b.y);
    }
  }
  for (const piece of frame.pieces) {
    if (piece.turn) ring(brush, camera, piece, INK.turn, 0.06);
    if (piece.target) ring(brush, camera, piece, INK.target, 0.02);
    if (piece.picked) ring(brush, camera, piece, INK.picked, 0.1);
  }
  for (const piece of frame.pieces) {
    if (!piece.health) continue;
    const spot = toScreen(camera, piece.x, piece.y + 1);
    const own = extras.bars?.[piece.id];
    const width = zoom * 0.8;
    const high = own?.height ?? Math.max(3, zoom / 12);
    const x = spot.x + zoom * 0.1;
    const y = spot.y - high - 1;
    brush.color(INK.barBack);
    brush.rect(x, y, width, high, true);
    brush.color(own?.color ?? barTone(piece.health.share));
    brush.rect(x, y, (width * piece.health.share) / 100, high, true);
  }
  const { carry } = extras;
  if (carry) {
    if (carry.cell) {
      const spot = toScreen(camera, carry.cell.x, carry.cell.y);
      brush.color(INK.landing);
      brush.rect(spot.x, spot.y, zoom, zoom, true);
    }
    brush.color(INK.shadow);
    brush.circle(carry.x, carry.y, zoom * 0.45, true);
  }
  brush.end();
}
