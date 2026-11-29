import type { ModuleAsset } from '@vtt/schema';
import { i18n } from '../../i18n/author.ts';
import { blankManifest } from './manifest.ts';
import type { Manifest, Said } from './manifest.ts';

export interface TemplateFile { path: string; type: ModuleAsset['type']; text: string }

export interface Template {
  key: string;
  point: string;
  build: (id: string) => { manifest: Manifest; files: TemplateFile[] };
}

const said = (key: string): Said => ({
  ru: i18n.getFixedT('ru')(`workshop:template.${key}`) as string,
  en: i18n.getFixedT('en')(`workshop:template.${key}`) as string,
});

const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`;

const SKULL_FULL = svg('<path fill="rgb(221,227,240)" d="M12 2.5c-4.6 0-8 3.2-8 7.5 0 2.6 1.2 4.4 3 5.6V19c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5v-3.4c1.8-1.2 3-3 3-5.6 0-4.3-3.4-7.5-8-7.5z"/><circle cx="8.6" cy="10.4" r="1.7" fill="#0f1117"/><circle cx="15.4" cy="10.4" r="1.7" fill="#0f1117"/>');
const SKULL_EMPTY = svg('<path fill="none" stroke="#5f6a8a" stroke-width="1.5" d="M12 2.5c-4.6 0-8 3.2-8 7.5 0 2.6 1.2 4.4 3 5.6V19c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5v-3.4c1.8-1.2 3-3 3-5.6 0-4.3-3.4-7.5-8-7.5z"/>');
const BURST = svg('<circle cx="12" cy="12" r="9" fill="none" stroke="rgb(251,191,36)" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="rgb(248,113,113)"/>');
const FRAME = svg('<rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke="#818cf8" stroke-width="2"/>');
const FACE = (fill: string): string => svg(`<polygon points="12,2 22,9 18,21 6,21 2,9" fill="${fill}"/>`);
const ART = svg('<rect width="24" height="24" fill="#1a1d2e"/><path d="M0 24 L8 12 L14 20 L19 10 L24 24 Z" fill="#363b5e"/>');

const LOTTIE = JSON.stringify({
  v: '5.7.0', fr: 30, ip: 0, op: 60, w: 100, h: 100, nm: 'value', ddd: 0, assets: [],
  layers: [{
    ddd: 0, ind: 1, ty: 4, nm: 'dot', sr: 1, ip: 0, op: 60, st: 0,
    ks: {
      o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [50, 50, 0] }, a: { a: 0, k: [0, 0, 0] },
      s: { a: 1, k: [{ t: 0, s: [20, 20, 100], i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 60, s: [100, 100, 100] }] },
    },
    shapes: [{ ty: 'gr', it: [{ ty: 'el', p: { a: 0, k: [0, 0] }, s: { a: 0, k: [60, 60] } }, { ty: 'fl', c: { a: 0, k: [0.5, 0.55, 0.97, 1] }, o: { a: 0, k: 100 } }, { ty: 'tr', p: { a: 0, k: [0, 0] }, a: { a: 0, k: [0, 0] }, s: { a: 0, k: [100, 100] }, r: { a: 0, k: 0 }, o: { a: 0, k: 100 } }] }],
  }],
});

const base = (id: string, key: string, levels: Manifest['levels']): Manifest => {
  const name = said(`${key}.name`);
  const text = said(`${key}.text`);
  return { ...blankManifest(id), name, description: text, levels };
};

export const TEMPLATES: Template[] = [
  {
    key: 'counter', point: 'counter-icons',
    build: id => ({
      manifest: {
        ...base(id, 'counter', ['system', 'room']),
        provides: { 'counter-icons': [{ key: 'skulls', full: 'skull-full.svg', empty: 'skull-empty.svg' }] },
        assets: [{ path: 'skull-full.svg', type: 'image/svg+xml' }, { path: 'skull-empty.svg', type: 'image/svg+xml' }],
      },
      files: [{ path: 'skull-full.svg', type: 'image/svg+xml', text: SKULL_FULL }, { path: 'skull-empty.svg', type: 'image/svg+xml', text: SKULL_EMPTY }],
    }),
  },
  {
    key: 'fx', point: 'fx',
    build: id => ({
      manifest: {
        ...base(id, 'fx', ['system', 'room']),
        provides: { fx: [{ key: 'burst', label: said('fx.label'), file: 'burst.svg', kind: 'on-target', ms: 800 }] },
        assets: [{ path: 'burst.svg', type: 'image/svg+xml' }],
      },
      files: [{ path: 'burst.svg', type: 'image/svg+xml', text: BURST }],
    }),
  },
  {
    key: 'widget', point: 'table-widgets',
    build: id => ({
      manifest: {
        ...base(id, 'widget', ['system', 'room']),
        provides: { 'table-widgets': [{ key: 'bar', view: 'bar', field: { setting: 'field' }, place: 'top' }] },
        settings: [{ key: 'field', type: 'system-field', label: said('widget.setting'), level: 'system', lives: ['desk'] }],
      },
      files: [],
    }),
  },
  {
    key: 'backdrop', point: 'backdrops',
    build: id => ({
      manifest: {
        ...base(id, 'backdrop', ['system', 'room']),
        provides: { backdrops: [{ key: 'hills', label: said('backdrop.label'), art: 'hills.svg' }] },
        assets: [{ path: 'hills.svg', type: 'image/svg+xml' }],
      },
      files: [{ path: 'hills.svg', type: 'image/svg+xml', text: ART }],
    }),
  },
  {
    key: 'dice', point: 'dice-skins',
    build: id => ({
      manifest: {
        ...base(id, 'dice', ['personal']),
        provides: { 'dice-skins': [{ key: 'gem', die: 'd20', faces: ['face-a.svg', 'face-b.svg'] }] },
        assets: [{ path: 'face-a.svg', type: 'image/svg+xml' }, { path: 'face-b.svg', type: 'image/svg+xml' }],
      },
      files: [{ path: 'face-a.svg', type: 'image/svg+xml', text: FACE('#818cf8') }, { path: 'face-b.svg', type: 'image/svg+xml', text: FACE('rgb(244,114,182)') }],
    }),
  },
  {
    key: 'token', point: 'token-style',
    build: id => ({
      manifest: {
        ...base(id, 'token', ['system', 'room', 'personal']),
        provides: { 'token-style': [{ key: 'ring', frame: 'frame.svg', bar: { color: '#4ade80', height: 6 } }] },
        assets: [{ path: 'frame.svg', type: 'image/svg+xml' }],
      },
      files: [{ path: 'frame.svg', type: 'image/svg+xml', text: FRAME }],
    }),
  },
  {
    key: 'value', point: 'value-animation',
    build: id => ({
      manifest: {
        ...base(id, 'value', ['system', 'room']),
        provides: { 'value-animation': [{ key: 'pulse', file: 'pulse.json', frames: [0, 30, 60] }] },
        assets: [{ path: 'pulse.json', type: 'lottie' }],
      },
      files: [{ path: 'pulse.json', type: 'lottie', text: LOTTIE }],
    }),
  },
  {
    key: 'content', point: 'content',
    build: id => ({
      manifest: {
        ...base(id, 'content', ['system']),
        provides: { content: [{ key: 'pack', label: said('content.label') }] },
      },
      files: [],
    }),
  },
];

export const toBase64 = (text: string): string => btoa(text);
