// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { fakeNet } from '../../testing/net.ts';
import type { Call } from '../../testing/net.ts';
import WorkshopApp from '../../apps/workshop.tsx';

const page = (draft: Record<string, unknown>) => ({
  id: 'mage/skulls', author: 'Ann', versions: [{ version: '0.1.0', status: 'published', at: '2026-11-30T10:00:00.000Z' }],
  draft, problems: [], updatedAt: 'x',
});

const draftOf = (extra: Record<string, unknown> = {}) => ({
  id: 'mage/skulls', version: '0.1.0', name: { ru: 'Черепа', en: 'Skulls' }, description: { ru: 'о', en: 'about' },
  core: '>=0.1 <2.0', levels: ['room'], provides: {}, license: 'CC-BY-4.0', ...extra,
});

const view = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/author/modules/*" element={<WorkshopApp />} /></Routes>
  </MemoryRouter>,
);

const bodyOf = (call: Call) => call.body as Record<string, unknown>;

describe('мастерская модулей', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('новый модуль из шаблона: черновик собран по шаблону, файлы уходят по одному base64', async () => {
    const net = fakeNet(call => {
      if (call.method === 'GET' && call.path === '/modules/mine') return { body: [] };
      if (call.method === 'PUT') return { body: { id: 'mage/skulls', updatedAt: 'x', problems: [] } };
      if (call.method === 'POST') return { body: { path: (call.body as { path: string }).path, type: 'image/svg+xml', size: 10, hash: 'a'.repeat(64) } };
      if (call.path === '/modules/mage/skulls') return { body: page(draftOf()) };
      if (call.path === '/systems') return { body: [] };
      return undefined;
    });
    view('/author/modules');
    await screen.findByText('Пока нет модулей');
    fireEvent.change(document.querySelector('input')!, { target: { value: 'mage/skulls' } });
    const pick = screen.getAllByRole('combobox')[0]!;
    fireEvent.focus(pick);
    fireEvent.mouseDown(document.querySelector('[role="option"][data-value="counter"]')!);
    fireEvent.click(screen.getByText('Создать'));
    await waitFor(() => expect(net.calls.filter(one => one.method === 'POST')).toHaveLength(2));

    const put = net.calls.find(one => one.method === 'PUT')!;
    const manifest = bodyOf(put).manifest as Record<string, unknown>;
    expect(put.path).toBe('/modules');
    expect(manifest.id).toBe('mage/skulls');
    expect(manifest.provides).toEqual({ 'counter-icons': [{ key: 'skulls', full: 'skull-full.svg', empty: 'skull-empty.svg' }] });
    expect(manifest.levels).toEqual(['system', 'room']);
    const posts = net.calls.filter(one => one.method === 'POST');
    expect(posts.map(one => one.path)).toEqual(['/modules/mage/skulls/assets', '/modules/mage/skulls/assets']);
    expect(posts.map(one => bodyOf(one).path)).toEqual(['skull-full.svg', 'skull-empty.svg']);
    expect(atob(bodyOf(posts[0]!).data as string)).toContain('<svg');
    await screen.findByText('О модуле');
  });

  it('загрузка файла: имя приводится к латинице, по одному, ошибка сервера — словами', async () => {
    const net = fakeNet(call => {
      if (call.method === 'POST') {
        const path = (call.body as { path: string }).path;
        return path === 'bad.svg'
          ? { status: 400, body: { message: 'в картинке есть скрипт' } }
          : { body: { path, type: 'image/svg+xml', size: 2048, hash: 'b'.repeat(64) } };
      }
      if (call.path === '/modules/mage/skulls') return { body: page(draftOf()) };
      return { body: [] };
    });
    view('/author/modules/mage/skulls');
    await screen.findByText('Файлы');
    const input = screen.getByTestId('file-input');
    const one = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'Skull One.SVG');
    const two = new File(['<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'], 'bad.svg');
    fireEvent.change(input, { target: { files: [one, two] } });
    await screen.findByText(/в картинке есть скрипт/);
    const posts = net.calls.filter(call => call.method === 'POST');
    expect(posts.map(call => bodyOf(call).path)).toEqual(['skull-one.svg', 'bad.svg']);
    expect(atob(bodyOf(posts[0]!).data as string)).toBe('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(screen.getAllByText('skull-one.svg').length).toBeGreaterThan(0);
  });

  it('одноимённые файлы не затирают друг друга: занятый путь получает суффикс', async () => {
    const net = fakeNet(call => {
      if (call.method === 'POST') {
        const path = (call.body as { path: string }).path;
        return { body: { path, type: 'image/svg+xml', size: 2048, hash: 'b'.repeat(64) } };
      }
      if (call.path === '/modules/mage/skulls') return { body: page(draftOf()) };
      return { body: [] };
    });
    view('/author/modules/mage/skulls');
    await screen.findByText('Файлы');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
    fireEvent.change(screen.getByTestId('file-input'), {
      target: { files: [new File([svg], 'Heart.svg'), new File([svg], 'heart.svg'), new File([svg], 'сердце.svg'), new File([svg], 'череп.svg')] },
    });
    await waitFor(() => expect(net.calls.filter(call => call.method === 'POST')).toHaveLength(4));
    const posts = net.calls.filter(call => call.method === 'POST');
    expect(posts.map(call => bodyOf(call).path)).toEqual(['heart.svg', 'heart-2.svg', 'file.svg', 'file-2.svg']);
  });

  it('«Опубликовать» с проблемами показывает их словами', async () => {
    const net = fakeNet(call => {
      if (call.method === 'PUT') return { body: { id: 'mage/skulls', updatedAt: 'x', problems: [] } };
      if (call.method === 'POST' && call.path.endsWith('/publish')) {
        return { status: 400, body: { message: 'модуль не готов к публикации', issues: ['у файла «a.svg» нет загрузки'] } };
      }
      if (call.path === '/modules/mage/skulls') return { body: page(draftOf()) };
      return { body: [] };
    });
    view('/author/modules/mage/skulls');
    await screen.findByText('Файлы');
    fireEvent.click(screen.getByText('Опубликовать'));
    await screen.findByText('модуль не готов к публикации');
    expect(screen.getByText('у файла «a.svg» нет загрузки')).toBeTruthy();
    expect(net.calls.some(call => call.method === 'PUT')).toBe(true);
  });

  it('новая точка добавляется элементом, а пустое поле ключ не оставляет', async () => {
    const net = fakeNet(call => {
      if (call.method === 'PUT') return { body: { id: 'mage/skulls', updatedAt: 'x', problems: ['нет файла'] } };
      if (call.path === '/modules/mage/skulls') return { body: page(draftOf({ assets: [{ path: 'a.svg', type: 'image/svg+xml', hash: 'c'.repeat(64), size: 5 }] })) };
      return { body: [] };
    });
    view('/author/modules/mage/skulls');
    await screen.findByText('Файлы');
    const fold = [...document.querySelectorAll('details.fold')].find(one => one.textContent?.includes('Иконки счётчиков'))!;
    fireEvent.click(fold.querySelector('.btn')!);
    fireEvent.click(screen.getByText('Сохранить черновик'));
    await screen.findByText('нет файла');
    const put = net.calls.find(call => call.method === 'PUT')!;
    const manifest = bodyOf(put).manifest as Record<string, unknown>;
    expect(manifest.provides).toEqual({ 'counter-icons': [{ key: 'e1' }] });
    expect(manifest.system).toBeUndefined();
    expect((manifest.assets as unknown[])).toHaveLength(1);
  });

  it('пустой список «моих модулей» ведёт кнопкой «Создать модуль» к полю названия', async () => {
    fakeNet(call => (call.path === '/modules/mine' ? { body: [] } : undefined));
    view('/author/modules');
    fireEvent.click(await screen.findByText('Создать модуль'));
    expect(document.activeElement).toBe(document.querySelector('input'));
  });

  it('части без предпросмотра названы словами, а анимации и иконки — нет', async () => {
    fakeNet(call => {
      if (call.path === '/modules/mage/skulls') return { body: page(draftOf({ provides: { fx: [{ key: 'a' }], content: [{ key: 'b' }] } })) };
      if (call.path === '/systems') return { body: [] };
      return undefined;
    });
    view('/author/modules/mage/skulls');
    const note = await screen.findByText(/предпросмотра нет/u);
    expect(note.textContent).toContain('Содержимое');
    expect(note.textContent).not.toContain('Анимации эффектов');
    expect(note.textContent).not.toContain('Фоны');
  });
});
