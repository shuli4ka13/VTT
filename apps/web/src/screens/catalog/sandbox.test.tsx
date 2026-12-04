// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { POINTS } from '@vtt/engine';
import { fakeNet } from '../../testing/net.ts';
import ru from '../../i18n/ru/catalog.json';
import { Sandbox, PREVIEW_POINTS, previewedPoints } from './sandbox.tsx';

const hash = (ch: string) => ch.repeat(64);

const shell = () => render(
  <MemoryRouter initialEntries={['/play/sandbox?module=mage/skulls&version=1.0.0']}>
    <Routes><Route path="/play/sandbox" element={<Sandbox />} /></Routes>
  </MemoryRouter>,
);

const serve = (manifest: Record<string, unknown>) => fakeNet(call => (call.path === '/modules/mage/skulls/1.0.0' ? { body: { id: 'mage/skulls', version: '1.0.0', ...manifest } } : undefined));

describe('песочница: образцовые поля стола', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('виджет модуля рисуется тем же виджетом стола, а переключатель настройки двигает его на бок', async () => {
    serve({
      provides: { 'table-widgets': [{ key: 'w', view: 'pips', field: 'fear', place: { setting: 'place' } }] },
      settings: [{ key: 'place', type: 'choice', level: 'room', default: 'top', options: ['top', 'side'], label: { ru: 'Где', en: 'Where' } }],
    });
    shell();
    await waitFor(() => expect(document.querySelector('.widgets--top [data-widget="fear"]')).toBeTruthy());
    expect(document.querySelectorAll('.widgets--top .v-pip').length).toBeGreaterThan(0);
    expect(document.querySelector('.widgets--side')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'side' }));
    await waitFor(() => expect(document.querySelector('.widgets--side [data-widget="fear"]')).toBeTruthy());
    expect(document.querySelector('.widgets--top')).toBeNull();
  });

  it('картинки частей, у которых есть файлы, видны не только у иконок счётчиков', async () => {
    serve({
      assets: [{ path: 'frame.png', type: 'image/png', hash: hash('a') }, { path: 'bg.webp', type: 'image/webp', hash: hash('b') }],
      provides: { 'token-style': [{ key: 't', frame: 'frame.png' }], backdrops: [{ key: 'b', label: { ru: 'Фон', en: 'Bg' }, art: 'bg.webp' }] },
    });
    shell();
    await waitFor(() => expect(document.querySelectorAll('[data-id="sandbox-files-token-style"] img')).toHaveLength(1));
    expect(document.querySelectorAll('[data-id="sandbox-files-backdrops"] img')).toHaveLength(1);
    expect(screen.queryByText('Без образца')).toBeNull();
  });
});

describe('песочница: настройки и пометки', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('настройка «только ведущему» даёт пометку в предпросмотре виджета', async () => {
    serve({
      provides: { 'table-widgets': [{ key: 'w', view: 'pips', field: 'fear', seen: { setting: 'seen' } }] },
      settings: [{ key: 'seen', type: 'choice', level: 'room', default: 'all', options: ['all', 'gm'], label: { ru: 'Кто видит', en: 'Who sees' } }],
    });
    shell();
    await waitFor(() => expect(document.querySelector('[data-widget="fear"]')).toBeTruthy());
    expect(document.querySelector('[data-id="sandbox-gm-only"]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'gm' }));
    await waitFor(() => expect(document.querySelector('[data-id="sandbox-gm-only"]')).toBeTruthy());
    expect(document.querySelector('[data-id="sandbox-gm-only"]')!.textContent).toBe(ru.sandbox.gmOnly);
    expect(document.querySelector('[data-widget="fear"]')).toBeTruthy();
  });

  it('настройка-поле системы выбирает, какое образцовое поле показывает виджет', async () => {
    serve({
      provides: { 'table-widgets': [{ key: 'w', view: 'pips', field: { setting: 'which' } }] },
      settings: [{ key: 'which', type: 'system-field', level: 'room', lives: ['desk'], label: { ru: 'Поле', en: 'Field' } }],
    });
    shell();
    const select = await screen.findByRole('combobox', { name: 'Поле' });
    expect(document.querySelector('[data-widget]')).toBeNull();
    fireEvent.change(select, { target: { value: 'fear' } });
    await waitFor(() => expect(document.querySelector('[data-widget="fear"]')).toBeTruthy());
    fireEvent.change(select, { target: { value: '' } });
    await waitFor(() => expect(document.querySelector('[data-widget]')).toBeNull());
  });

  it('подпись «смотреть за столом» у кубов, анимации по значению и фишек с lottie, но не у фонов-картинок', async () => {
    serve({
      assets: [
        { path: 'd.png', type: 'image/png', hash: hash('a') }, { path: 'v.json', type: 'lottie', hash: hash('b') },
        { path: 'f.json', type: 'lottie', hash: hash('c') }, { path: 'bg.webp', type: 'image/webp', hash: hash('d') },
      ],
      provides: {
        'dice-skins': [{ key: 'd', die: 'd20', faces: ['d.png', 'd.png'] }],
        'value-animation': [{ key: 'v', file: 'v.json', frames: [0, 10] }],
        'token-style': [{ key: 't', frame: 'f.json' }],
        backdrops: [{ key: 'b', label: { ru: 'Фон', en: 'Bg' }, art: 'bg.webp' }],
      },
    });
    shell();
    await waitFor(() => expect(document.querySelector('[data-id="sandbox-files-backdrops"]')).toBeTruthy());
    const cardOf = (point: string) => document.querySelector(`[data-id="sandbox-files-${point}"]`)!.closest('.card') as HTMLElement;
    for (const point of ['dice-skins', 'value-animation', 'token-style']) expect(cardOf(point).textContent).toContain(ru.sandbox.atTable);
    expect(cardOf('backdrops').textContent).not.toContain(ru.sandbox.atTable);
  });

  it('фишки с обычной картинкой подписи «смотреть за столом» не получают', async () => {
    serve({
      assets: [{ path: 'f.png', type: 'image/png', hash: hash('a') }],
      provides: { 'token-style': [{ key: 't', frame: 'f.png' }] },
    });
    shell();
    await waitFor(() => expect(document.querySelector('[data-id="sandbox-files-token-style"]')).toBeTruthy());
    expect(screen.queryByText(ru.sandbox.atTable)).toBeNull();
  });
});

describe('список частей с предпросмотром', () => {
  it('состоит только из известных точек, и без предпросмотра остаётся лишь содержимое', () => {
    const known = Object.keys(POINTS);
    expect(previewedPoints().every(point => known.includes(point))).toBe(true);
    expect(known.filter(point => !(point in PREVIEW_POINTS))).toEqual(['content']);
  });
});
