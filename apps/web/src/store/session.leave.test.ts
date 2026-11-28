// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useSession } from './session.ts';

describe('выход из учётной записи', () => {
  beforeEach(() => { localStorage.clear(); });

  it('стирает сохранённые листы без стола и последнюю комнату, чужого после выхода не видно', () => {
    localStorage.setItem('vtt.solo.a', '{"solo":true}');
    localStorage.setItem('vtt.solo.b', '{"solo":true}');
    localStorage.setItem('vtt.room', 'a');
    localStorage.setItem('vtt.lang', 'ru');
    useSession.getState().leave();
    expect(Object.keys(localStorage).filter(key => key.startsWith('vtt.solo.') || key === 'vtt.room')).toEqual([]);
    expect(localStorage.getItem('vtt.lang')).toBe('ru');
    expect(useSession.getState().signed).toBe(false);
  });
});
