export interface Camera { x: number; y: number; zoom: number }
export interface View { w: number; h: number }
export interface Size { cols: number; rows: number }

export const ZOOM_MIN = 16;
export const ZOOM_MAX = 96;
export const SLACK_CELLS = 2;

const within = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export const clampZoom = (zoom: number): number => within(zoom, ZOOM_MIN, ZOOM_MAX);

export const toCell = (camera: Camera, sx: number, sy: number): { x: number; y: number } =>
  ({ x: (sx - camera.x) / camera.zoom, y: (sy - camera.y) / camera.zoom });

export const toScreen = (camera: Camera, cx: number, cy: number): { x: number; y: number } =>
  ({ x: camera.x + cx * camera.zoom, y: camera.y + cy * camera.zoom });

export function cellAt(camera: Camera, size: Size, sx: number, sy: number): { x: number; y: number } | null {
  const at = toCell(camera, sx, sy);
  const x = Math.floor(at.x);
  const y = Math.floor(at.y);
  return x < 0 || y < 0 || x >= size.cols || y >= size.rows ? null : { x, y };
}

function axis(offset: number, zoom: number, count: number, room: number): number {
  const span = count * zoom;
  const slack = SLACK_CELLS * zoom;
  if (span + 2 * slack <= room) return (room - span) / 2;
  return within(offset, room - span - slack, slack);
}

export function clamp(camera: Camera, view: View, size: Size): Camera {
  const zoom = clampZoom(camera.zoom);
  return { zoom, x: axis(camera.x, zoom, size.cols, view.w), y: axis(camera.y, zoom, size.rows, view.h) };
}

export const READABLE = 40;

export function fit(view: View, size: Size, focus?: { x: number; y: number } | null): Camera {
  const whole = clampZoom(Math.min(view.w / size.cols, view.h / size.rows));
  if (whole >= READABLE) return clamp({ x: 0, y: 0, zoom: whole }, view, size);
  const zoom = clampZoom(READABLE);
  const at = focus ?? { x: size.cols / 2 - 0.5, y: size.rows / 2 - 0.5 };
  return clamp({ zoom, x: view.w / 2 - (at.x + 0.5) * zoom, y: view.h / 2 - (at.y + 0.5) * zoom }, view, size);
}

export const panBy = (camera: Camera, dx: number, dy: number, view: View, size: Size): Camera =>
  clamp({ ...camera, x: camera.x + dx, y: camera.y + dy }, view, size);

export function zoomAt(camera: Camera, sx: number, sy: number, factor: number, view: View, size: Size): Camera {
  const zoom = clampZoom(camera.zoom * factor);
  const at = toCell(camera, sx, sy);
  return clamp({ zoom, x: sx - at.x * zoom, y: sy - at.y * zoom }, view, size);
}
