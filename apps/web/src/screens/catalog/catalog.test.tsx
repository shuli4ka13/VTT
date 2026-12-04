// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { fakeNet } from '../../testing/net.ts';

const joined: string[] = [];

vi.mock('../../store/room.ts', () => ({
  listenToRoom: () => {},
  useRoom: { getState: () => ({ room: null, join: (id: string) => { joined.push(id); } }), subscribe: () => () => {} },
}));

const { default: CatalogApp } = await import('../../apps/catalog.tsx');
const { default: SandboxApp } = await import('../../apps/sandbox.tsx');

const card = {
  id: 'mage/skulls', version: '1.0.0', name: { ru: 'Черепа', en: 'Skulls' }, description: { ru: 'Черепа вместо точек', en: 'Skulls' },
  points: ['counter-icons'], levels: ['room'], author: 'Ann',
};

function Where() {
  const at = useLocation();
  return <div data-testid="where">{at.pathname + at.search}</div>;
}

const shell = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/play/modules/*" element={<CatalogApp />} />
      <Route path="/play/sandbox" element={<SandboxApp />} />
      <Route path="/play/table" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);

describe('каталог модулей', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); joined.length = 0; });

  it('фильтр по точке уходит в запрос', async () => {
    const net = fakeNet(call => (call.path.startsWith('/modules') ? { body: [card] } : undefined));
    shell('/play/modules');
    await screen.findByText('Черепа');
    fireEvent.focus(screen.getAllByRole('combobox')[0]!);
    fireEvent.mouseDown(document.querySelector('[role="option"][data-value="counter-icons"]')!);
    await waitFor(() => expect(net.calls.some(call => call.path === '/modules?point=counter-icons')).toBe(true));
  });

  it('«Включить в комнате» ведёт в стол с ?module=', async () => {
    fakeNet(call => {
      if (call.path === '/modules/mage/skulls') return { body: { id: 'mage/skulls', author: 'Ann', versions: [{ version: '1.0.0', status: 'published', at: '2026-11-30T10:00:00.000Z' }], card } };
      if (call.path === '/rooms') return {
        body: [
          { id: 'r1', title: 'Мой стол', worldId: 'w', memberCount: 1, createdAt: 'x', gmName: 'Я', gm: true },
          { id: 'r2', title: 'Чужой', worldId: 'w', memberCount: 1, createdAt: 'x', gmName: 'Он', gm: false },
        ],
      };
      return undefined;
    });
    shell('/play/modules/mage/skulls');
    await screen.findByText('Включить в комнате');
    await waitFor(() => expect((screen.getByText('Включить') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByText('Включить'));
    expect((await screen.findByTestId('where')).textContent).toBe('/play/table?module=mage%2Fskulls');
    expect(joined).toEqual(['r1']);
  });
});

describe('песочница модуля', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('у каждой анимации модуля есть «Проиграть»', async () => {
    const assets = [{ path: 'a.svg', type: 'image/svg+xml', hash: 'd'.repeat(64) }, { path: 'b.svg', type: 'image/svg+xml', hash: 'e'.repeat(64) }];
    fakeNet(call => (call.path === '/modules/mage/fire/1.0.0'
      ? { body: {
        id: 'mage/fire', version: '1.0.0', assets,
        provides: { fx: [{ key: 'one', file: 'a.svg', kind: 'on-target', ms: 300 }, { key: 'two', label: { ru: 'Вторая', en: 'Second' }, file: 'b.svg', kind: 'area', ms: 300 }] },
      } }
      : undefined));
    shell('/play/sandbox?module=mage/fire&version=1.0.0');
    await waitFor(() => expect(screen.getAllByText('Проиграть')).toHaveLength(2));
    expect(screen.getByText('Вторая')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Проиграть')[0]!);
    await waitFor(() => expect(document.querySelector('.sandbox__fx')).toBeTruthy());
  });
});
