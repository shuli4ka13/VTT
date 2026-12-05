// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Dialog, Popover, Toggle } from './primitives.tsx';

afterEach(() => { cleanup(); });

describe('диалог', () => {
  it('подвал словами: «Отмена» закрывает, «Сохранить» сохраняет', () => {
    const onClose = vi.fn();
    const onSave = vi.fn();
    render(<Dialog open title="Бросок" onClose={onClose} onSave={onSave}>тело</Dialog>);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onSave).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Escape закрывает', () => {
    const onClose = vi.fn();
    render(<Dialog open title="Бросок" onClose={onClose}>тело</Dialog>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Escape, который уже забрала строка формулы, окно не закрывает', () => {
    const onClose = vi.fn();
    render(<Dialog open title="Бросок" onClose={onClose}><input aria-label="строка" onKeyDown={e => { if (e.key === 'Escape') e.preventDefault(); }} /></Dialog>);
    fireEvent.keyDown(screen.getByLabelText('строка'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('всплывающее окно у места', () => {
  it('щелчок мимо закрывает, щелчок внутри — нет', () => {
    const anchor = document.createElement('button');
    document.body.append(anchor);
    const onClose = vi.fn();
    render(<Popover anchor={anchor} open onClose={onClose} title="Поле"><input aria-label="внутри" /></Popover>);
    fireEvent.mouseDown(screen.getByLabelText('внутри'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledOnce();
    anchor.remove();
  });

  it('«Все настройки» ведёт дальше', () => {
    const anchor = document.createElement('button');
    document.body.append(anchor);
    const onMore = vi.fn();
    render(<Popover anchor={anchor} open onClose={() => {}} onMore={onMore}>x</Popover>);
    fireEvent.click(screen.getByRole('button', { name: 'Все настройки' }));
    expect(onMore).toHaveBeenCalledOnce();
    anchor.remove();
  });
});

describe('тумблер', () => {
  it('переключает и говорит своё состояние', () => {
    const onChange = vi.fn();
    render(<Toggle on={false} onChange={onChange} label="Взрывная кость" />);
    const box = screen.getByRole('switch', { name: 'Взрывная кость' });
    expect(box.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
