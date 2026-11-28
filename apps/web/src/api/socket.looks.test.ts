import { describe, it, expect } from 'vitest';
import { TableSocket } from './socket.ts';

describe('сообщение стола «облики»', () => {
  it('sheet:look несёт стол, лист, список и активный облик', () => {
    const socket = new TableSocket();
    const sent: string[] = [];
    (socket as unknown as { socket: unknown }).socket = { readyState: WebSocket.OPEN, send: (m: string) => sent.push(m) };
    socket.setLooks('к', 'а', [{ id: 'bez', label: 'А', token: 'https://img.test/a.png' }], 'bez');
    socket.setLooks('к', 'а', []);
    expect(sent.map(m => JSON.parse(m))).toEqual([
      { event: 'sheet:look', data: { roomId: 'к', sheetId: 'а', looks: [{ id: 'bez', label: 'А', token: 'https://img.test/a.png' }], look: 'bez' } },
      { event: 'sheet:look', data: { roomId: 'к', sheetId: 'а', looks: [] } },
    ]);
  });
});
