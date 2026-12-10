// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { pickCombo, comboOptions } from '../../testing/cards.ts';
import { renderOpen } from '../../testing/render-open.tsx';
import { CompendiumScreen } from './compendium.tsx';
import { useWorld } from '../../store/world.ts';

describe('CompendiumScreen: запись говорит, что даст владельцу', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        effects: {
          hit: { label: 'Удар', activation: 'manual', params: [], steps: [] },
        },
        tables: {
          weapon: {
            shape: 'book', use: 'item', label: 'Оружие', block: 'Снаряжение',
            columns: [],
            bindings: [{ label: 'Удар', effect: 'hit', args: {} }],
          },
          trinket: {
            shape: 'book', use: 'item', label: 'Безделушка', block: 'Прочее',
            columns: [],
          },
        },
      },
      compendium: {
        records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: {} }, { id: 'bauble', table: 'trinket', label: 'Побрякушка', cells: {} }],
      },
      activeRecordId: 'sword',
    }));
  });

  it('кнопку типа показывает плашкой «от типа»', () => {
    renderOpen(<CompendiumScreen />);
    expect(screen.getByText('от типа')).toBeTruthy();
    expect(screen.getAllByText('Удар').length).toBeGreaterThan(0);
  });

  it('свою кнопку записи можно завести и назвать тем же редактором, что у типа', () => {
    renderOpen(<CompendiumScreen />);
    fireEvent.click(screen.getByText('+ кнопка'));
    const record = useWorld.getState().compendium.records!.find(r => r.id === 'sword')!;
    expect(record.bindings).toHaveLength(1);
    expect(screen.getByText('Кнопки у владельца')).toBeTruthy();
    expect(screen.getAllByPlaceholderText('как назвать кнопку').length).toBeGreaterThan(0);
  });

  it('ничего не показывает у рода без привязок', () => {
    useWorld.setState({ activeRecordId: 'bauble' });
    renderOpen(<CompendiumScreen />);
    expect(screen.queryByText('от типа')).toBeNull();
  });
});

describe('CompendiumScreen: кость записи — формочкой, а не нотацией', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        effects: {
          hit: {
            label: 'Удар', activation: 'manual',
            params: [{ key: 'кость', label: 'Кость урона', kind: 'dice' }], steps: [],
          },
        },
        tables: {
          weapon: {
            shape: 'book', use: 'item', label: 'Оружие', block: 'Снаряжение',
            columns: [{ key: 'damage_dice', label: 'Кость урона', kind: 'dice' }],
            bindings: [{ label: 'Удар', effect: 'hit', args: { кость: { expr: '@damage_dice' } } }],
          },
        },
      },
      compendium: {
        records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: { damage_dice: '1d8' } }],
      },
      activeRecordId: 'sword',
    }));
  });

  it('хранимое «1d8» разложено на счёт и грани', () => {
    const { container } = renderOpen(<CompendiumScreen />);
    const term = container.querySelector('.dice-term')!;
    const [count, sides] = [...term.querySelectorAll('input')] as HTMLInputElement[];
    expect(count!.value).toBe('1');
    expect(sides!.value).toBe('8');
  });

  it('правка граней пишет обратно нотацию для движка', () => {
    const { container } = renderOpen(<CompendiumScreen />);
    const term = container.querySelector('.dice-term')!;
    const [, sides] = [...term.querySelectorAll('input')] as HTMLInputElement[];
    fireEvent.change(sides!, { target: { value: '12' } });

    const sword = useWorld.getState().compendium.records!.find(i => i.id === 'sword')!;
    expect(sword.cells!.damage_dice).toBe('1d12', 'у этого меча — своя кость');
  });

  it('недописанные грани не портят сохранённое', () => {
    const { container } = renderOpen(<CompendiumScreen />);
    const term = container.querySelector('.dice-term')!;
    const [, sides] = [...term.querySelectorAll('input')] as HTMLInputElement[];
    fireEvent.change(sides!, { target: { value: '' } });

    const sword = useWorld.getState().compendium.records!.find(i => i.id === 'sword')!;
    expect(sword.cells!.damage_dice).toBe('1d8');
  });

  it('стёр грани, набрал «12» — кость стала 1d12', () => {
    const { container } = renderOpen(<CompendiumScreen />);
    const term = container.querySelector('.dice-term')!;
    const [, sides] = [...term.querySelectorAll('input')] as HTMLInputElement[];

    fireEvent.change(sides!, { target: { value: '' } });
    expect(sides!.value).toBe('', 'пустота живёт, пока набирают');

    fireEvent.change(sides!, { target: { value: '1' } });
    fireEvent.change(sides!, { target: { value: '12' } });
    fireEvent.blur(sides!);

    const sword = useWorld.getState().compendium.records!.find(i => i.id === 'sword')!;
    expect(sword.cells!.damage_dice).toBe('1d12');
    expect(sides!.value).toBe('12', 'после ухода фокуса — из данных');
  });
});

describe('CompendiumScreen: id новой записи не завязан только на род', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        tables: {
          weapon: { shape: 'book', use: 'item', label: 'Оружие', block: 'Снаряжение', columns: [] },
        },
      },
      compendium: { records: [] },
      activeRecordId: null,
    }));
  });

  it('первая запись рода в двух разных компендиумах получает разные id', () => {
    renderOpen(<CompendiumScreen />);
    const pick = () => {
      fireEvent.click(screen.getByRole('button', { name: '+ Запись' }));
      const kinds = screen.queryAllByRole('group', { name: 'Завести запись' });
      if (kinds.length) fireEvent.click(kinds[0]!.querySelector('button')!);
    };

    pick();
    const first = useWorld.getState().compendium.records![0]!.id;

    useWorld.setState({ compendium: { records: [] }, activeRecordId: null });
    pick();
    const second = useWorld.getState().compendium.records![0]!.id;

    expect(second).not.toBe(first);
  });
});

describe('CompendiumScreen: превью «как увидит игрок»', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        effects: { hit: { label: 'Удар', activation: 'manual', params: [], steps: [] } },
        tables: {
          weapon: {
            shape: 'book', use: 'item', label: 'Оружие', block: 'Снаряжение',
            columns: [
              { key: 'dmg', label: 'Кость урона', kind: 'dice' },
              { key: 'cost', label: 'Цена', kind: 'number', onSheet: false },
              { key: 'ammo', label: 'Патроны', kind: 'record' },
            ],
            bindings: [{ label: 'Выстрел', effect: 'hit', args: {} }],
          },
          ammo: { shape: 'book', use: 'item', label: 'Боеприпасы', columns: [] },
        },
      },
      compendium: {
        records: [{ id: 'gun', table: 'weapon', label: 'Пистолет', description: 'Тяжёлый.', cells: { dmg: '3d6', cost: 500, ammo: 'nine' } }, { id: 'nine', table: 'ammo', label: 'Патроны 9 мм', cells: {} }],
      },
      activeRecordId: 'gun',
    }));
  });

  it('показывает подпись, описание, циферки «на лист» и кнопки; служебное скрыто, ссылка на запись подписана', () => {
    renderOpen(<CompendiumScreen />);
    expect(screen.getByText('Так увидит игрок')).toBeTruthy();
    const view = document.querySelector('.record-view')!;
    expect(view.textContent).toContain('Пистолет');
    expect(view.textContent).toContain('Тяжёлый.');
    expect(view.textContent).toContain('3к6');
    expect(view.textContent).toContain('Патроны 9 мм');
    expect(view.textContent).toContain('Выстрел');
    expect(view.textContent).not.toContain('Цена');
  });

  it('свойство «ссылка на запись» выбирается из записей компендиума, без самой себя', () => {
    renderOpen(<CompendiumScreen />);
    const select = [...document.querySelectorAll<HTMLElement>('[role="combobox"]')].find(el => comboOptions(el).some(o => o.value === 'nine'))!;
    expect(comboOptions(select).map(o => o.value)).toEqual(['', 'nine']);
  });
});

describe('свойство из словаря — выбор, а не ввод', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        tables: {
          damage_types: {
            label: 'Типы урона', key: 'word',
            rows: [{ value: 'рубящий', label: 'рубящий' }, { value: 'огонь', label: 'огонь' }],
          },
         weapon: {
            shape: 'book', use: 'item', label: 'Оружие',
            columns: [
              { key: 'damage_type', label: 'Тип урона', kind: 'choice', from: 'damage_types' },
              { key: 'ничей', label: 'Без словаря', kind: 'choice' },
            ],
            bindings: [],
          } },
        effects: {},
        
      },
      compendium: {
        records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: { damage_type: 'рубящий' } }],
      },
      activeRecordId: 'sword',
    }));
  });

  const полеУ = (подпись: string) =>
    [...document.querySelectorAll('label')].find(l => l.textContent?.includes(подпись))!;

  it('вместо строки ввода — список значений словаря', () => {
    renderOpen(<CompendiumScreen />);
    const select = полеУ('Тип урона').querySelector<HTMLInputElement>('[role="combobox"]')!;

    expect(select, 'это список, а не ввод').toBeTruthy();
    expect(select.dataset.value).toBe('рубящий');
    expect(comboOptions(select).map(o => o.value)).toEqual(['', 'рубящий', 'огонь']);
  });

  it('выбранное уходит в запись', () => {
    renderOpen(<CompendiumScreen />);
    pickCombo(полеУ('Тип урона').querySelector<HTMLElement>('[role="combobox"]')!, 'огонь');
    expect(useWorld.getState().compendium.records[0]!.cells!.damage_type).toBe('огонь');
  });

  it('словарь не выбран — так и сказано, а не пустой список', () => {
    renderOpen(<CompendiumScreen />);
    const select = полеУ('Без словаря').querySelector<HTMLInputElement>('[role="combobox"]')!;
    expect(comboOptions(select)[0]!.label).toBe('— таблица не выбрана —');
  });
});

describe('свойство «несколько значений» — фишки, а не одно поле', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        tables: {
          props: { label: 'Свойства оружия', key: 'word', rows: [{ value: 'лёгкое', label: 'лёгкое' }, { value: 'тяжёлое', label: 'тяжёлое' }] },
         weapon: {
            shape: 'book', use: 'item', label: 'Оружие',
            columns: [{ key: 'properties', label: 'Свойства', kind: 'choice', from: 'props', many: true }],
            bindings: [],
          } },
        effects: {},
        
      },
      compendium: { records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: { properties: ['лёгкое'] } }] },
      activeRecordId: 'sword',
    }));
  });

  it('выбранное стоит фишкой, добавление дописывает в список', () => {
    renderOpen(<CompendiumScreen />);
    const поле = [...document.querySelectorAll('label')].find(l => l.textContent?.includes('Свойства'))!;
    const combo = поле.querySelector<HTMLInputElement>('[role="combobox"]')!;
    expect(combo.value).toContain('лёгкое');
    expect(combo.dataset.value).toBe('лёгкое');
    pickCombo(combo, 'тяжёлое');
    expect(useWorld.getState().compendium.records[0]!.cells!.properties).toEqual(['лёгкое', 'тяжёлое']);
  });
});

describe('свойство основы — у записи-наследника', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        tables: {
          gear: { shape: 'book', use: 'item', label: 'Снаряжение', columns: [{ key: 'weight', label: 'Вес, фунтов', kind: 'number' }] },
          weapon: {
            shape: 'book', use: 'item', label: 'Оружие', extends: 'gear',
            columns: [{ key: 'damage_dice', label: 'Кость урона', kind: 'dice' }],
          },
        },
        effects: {},
      },
      compendium: { records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: { damage_dice: '1d8', weight: 3 } }] },
      activeRecordId: 'sword',
    }));
  });

  it('вес из «Снаряжения» виден и правится у меча, а тип «Оружие» не меняется', () => {
    renderOpen(<CompendiumScreen />);
    const поле = [...document.querySelectorAll('label')].find(l => l.textContent?.includes('Вес, фунтов'))!;
    expect(поле, 'колонка основы стоит среди циферок записи').toBeTruthy();
    expect(document.querySelector('.record-view')!.textContent).toContain('Вес, фунтов');
    expect(useWorld.getState().system.tables!.weapon!.columns!.map(c => c.key)).toEqual(['damage_dice']);
  });
});

describe('CompendiumScreen: свои эффекты записи', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        effects: {},
        tables: {
          weapon: { shape: 'book', use: 'item', label: 'Оружие', block: 'Снаряжение', columns: [] },
        },
      },
      compendium: {
        records: [
          { id: 'sword', table: 'weapon', label: 'Меч', cells: {} },
          { id: 'axe', table: 'weapon', label: 'Топор', cells: {}, effects: { axe_fury: { label: 'Ярость топора', activation: 'passive', duration: { kind: 'permanent' } } } },
        ],
      },
      activeRecordId: 'sword',
      origin: { mode: 'compendium' },
    }));
  });

  it('«Что даёт владельцу» → «+ новый — только у этой записи» кладёт висящий эффект в запись и выдаёт его, а не в систему', () => {
    renderOpen(<CompendiumScreen />);
    expect(screen.queryByText('Свои эффекты')).toBeNull();
    fireEvent.click(screen.getByText('+ новый — только у этой записи'));
    const state = useWorld.getState();
    const record = state.compendium.records!.find(r => r.id === 'sword')!;
    const keys = Object.keys(record.effects ?? {});
    expect(keys).toHaveLength(1);
    expect(record.effects![keys[0]!]!.activation).toBe('passive');
    expect(record.grants).toEqual(keys);
    expect(Object.keys(state.system.effects)).toHaveLength(0);
    expect(screen.getByText('Свои эффекты')).toBeTruthy();
  });

  it('«+ кнопка» → «новый — только у этой записи» заводит свой эффект кнопкой и привязывает к нему кнопку', () => {
    renderOpen(<CompendiumScreen />);
    fireEvent.click(screen.getByText('+ кнопка'));
    const combo = [...document.querySelectorAll<HTMLElement>('.combo input')]
      .find(box => comboOptions(box).some(item => item.label === 'новый — только у этой записи'))!;
    pickCombo(combo, 'новый — только у этой записи');
    const state = useWorld.getState();
    const record = state.compendium.records!.find(r => r.id === 'sword')!;
    const keys = Object.keys(record.effects ?? {});
    expect(keys).toHaveLength(1);
    expect(record.effects![keys[0]!]!.activation ?? 'manual').toBe('manual');
    expect(record.bindings?.[0]?.effect).toBe(keys[0]);
    expect(Object.keys(state.system.effects)).toHaveLength(0);
  });

  it('свой эффект виден в выборе у своей кнопки, чужой записи — нет', () => {
    useWorld.setState(state => ({
      compendium: {
        ...state.compendium,
        records: state.compendium.records!.map(r => r.id === 'sword'
          ? { ...r, effects: { sword_glow: { label: 'Свет меча', activation: 'manual', params: [], steps: [] } }, bindings: [{ label: 'Блеск', args: {} }] }
          : r),
      },
    }));
    renderOpen(<CompendiumScreen />);
    const labels = [...document.querySelectorAll<HTMLElement>('.combo input')].flatMap(box => comboOptions(box).map(item => item.label));
    expect(labels).toContain('Свет меча');
    expect(labels).not.toContain('Ярость топора');
  });

  it('переименование эффекта внутри записи правит запись, а не систему', () => {
    renderOpen(<CompendiumScreen />);
    fireEvent.click(screen.getByText('+ новый — только у этой записи'));
    const before = useWorld.getState().compendium.records!.find(r => r.id === 'sword')!;
    expect(Object.keys(before.effects ?? {})).toHaveLength(1);
    const input = screen.getAllByPlaceholderText('как зовётся эффект')[0]!;
    fireEvent.change(input, { target: { value: 'Сияние' } });
    fireEvent.blur(input);
    const state = useWorld.getState();
    const labels = Object.values(state.compendium.records!.find(r => r.id === 'sword')!.effects ?? {}).map(e => e.label);
    expect(labels).toContain('Сияние');
    expect(Object.keys(state.system.effects)).toHaveLength(0);
  });
  it('редактор своего эффекта не заводит новую плату в правилах — автор книги систему не правит', () => {
    renderOpen(<CompendiumScreen />);
    fireEvent.click(screen.getByText('+ кнопка'));
    const combo = [...document.querySelectorAll<HTMLElement>('.combo input')]
      .find(box => comboOptions(box).some(item => item.label === 'новый — только у этой записи'))!;
    pickCombo(combo, 'новый — только у этой записи');
    fireEvent.click(document.querySelector<HTMLElement>('.step-add-end__button')!);
    const pay = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].find(item => item.querySelector('.step-plate')!.textContent === 'Плата');
    expect(pay).toBeTruthy();
    fireEvent.click(pay!);
    const keys = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].map(item => item.dataset.key);
    expect(keys).not.toContain(':new');
  });
  it('«Общие эффекты книги»: новый эффект ложится в книгу, а не в запись и не в правила', () => {
    renderOpen(<CompendiumScreen />);
    fireEvent.click(screen.getAllByText('Общие эффекты книги')[0]!);
    expect(screen.getByText('общих эффектов нет')).toBeTruthy();
    fireEvent.click(screen.getByText('+ эффект висит'));
    const state = useWorld.getState();
    expect(Object.keys(state.compendium.effects ?? {})).toHaveLength(1);
    expect(state.compendium.records!.find(r => r.id === 'sword')!.effects).toBeUndefined();
    expect(Object.keys(state.system.effects)).toHaveLength(0);
  });

  it('при открытой панели эффекта в книге левая панель записей скрыта, по «←» возвращается', () => {
    renderOpen(<CompendiumScreen />);
    expect(document.querySelector('.book-list')).toBeTruthy();
    fireEvent.click(screen.getByText('+ новый — только у этой записи'));
    expect(document.querySelector('.book-list')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /←/ }));
    expect(document.querySelector('.book-list')).toBeTruthy();
  });
});
