import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MineGroups, kinOf } from './mine-groups.tsx';
import { useSession } from '../store/session.ts';
import { SAMPLES_AUTHOR } from '../i18n/samples.ts';

afterEach(cleanup);

const items = [
  { id: 'a', by: 'Ann' },
  { id: 'b', by: SAMPLES_AUTHOR },
  { id: 'c', by: 'Bob' },
  { id: 'd', by: SAMPLES_AUTHOR },
];

describe('группы «Мои / Образцы / Других авторов»', () => {
  it('своё — по имени или по признаку, образцы — по автору «Образцы», остальное — чужое', () => {
    expect(kinOf('Ann', true)).toBe('mine');
    expect(kinOf(SAMPLES_AUTHOR, false)).toBe('samples');
    expect(kinOf('Bob', false)).toBe('others');
  });

  it('группы идут по порядку, мои раскрыты, остальные свёрнуты, в шапке число строк, пустая не показывается', () => {
    useSession.setState({ name: 'Ann' });
    const { container } = render(
      <MineGroups items={items} author={item => item.by}>
        {part => <ul>{part.map(item => <li key={item.id}>{item.id}</li>)}</ul>}
      </MineGroups>,
    );
    const folds = [...container.querySelectorAll('details')];
    expect(folds.map(fold => fold.querySelector('.fold__title')?.textContent)).toEqual(['Мои', 'Образцы', 'Других авторов']);
    expect(folds.map(fold => fold.open)).toEqual([true, false, false]);
    expect(folds.map(fold => fold.querySelector('.fold__count')?.textContent)).toEqual(['1', '2', '1']);
    cleanup();
    useSession.setState({ name: 'Zed' });
    render(<MineGroups items={items.slice(1, 2)} author={item => item.by}>{part => <i>{part.length}</i>}</MineGroups>);
    expect(screen.queryByText('Мои')).toBeNull();
    expect(screen.getByText('Образцы')).toBeTruthy();
  });

  it('своих нет — раскрыта первая непустая группа, остальные свёрнуты', () => {
    useSession.setState({ name: 'Zed' });
    const { container } = render(
      <MineGroups items={items} author={item => item.by}>
        {part => <ul>{part.map(item => <li key={item.id}>{item.id}</li>)}</ul>}
      </MineGroups>,
    );
    const folds = [...container.querySelectorAll('details')];
    expect(folds.map(fold => fold.querySelector('.fold__title')?.textContent)).toEqual(['Образцы', 'Других авторов']);
    expect(folds.map(fold => fold.open)).toEqual([true, false]);
  });
});
