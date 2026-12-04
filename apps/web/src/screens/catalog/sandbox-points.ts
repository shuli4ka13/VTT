export const PREVIEW_POINTS = {
  fx: 'play',
  'counter-icons': 'play',
  'table-widgets': 'play',
  'token-style': 'files',
  'dice-skins': 'files',
  'value-animation': 'files',
  backdrops: 'files',
} as const;

export const previewedPoints = (): string[] => Object.keys(PREVIEW_POINTS);

export const filesOnlyPoints = (): string[] => Object.entries(PREVIEW_POINTS).filter(([, kind]) => kind === 'files').map(([point]) => point);
