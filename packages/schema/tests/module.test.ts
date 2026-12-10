import { describe, it, expect } from 'vitest';
import {
  checkManifest, checkAsset, prefixOf, satisfies, validRange, splitRef, settingValue, sniff, svgProblems, lottieProblems, POINTS,
} from '../src/module.ts';
import type { ModuleSetting } from '../src/module.ts';
import { world } from '../src/index.ts';

const skulls = () => ({
  id: 'ashwood/skull-fear',
  version: '1.2.0',
  name: { ru: 'Черепа Страха', en: 'Skulls of Fear' },
  description: { ru: 'Страх ведущего черепами', en: 'GM Fear as skulls' },
  core: '>=0.1 <2.0',
  levels: ['system', 'room'],
  license: 'CC-BY-4.0',
  assets: [
    { path: 'skull-full.svg', type: 'image/svg+xml' },
    { path: 'skull-empty.svg', type: 'image/svg+xml' },
    { path: 'skull-break.json', type: 'lottie' },
    { path: 'crack.ogg', type: 'audio/ogg' },
  ],
  provides: {
    'counter-icons': [{ key: 'skull', full: 'skull-full.svg', empty: 'skull-empty.svg', spend: 'skull-break.json' }],
    'table-widgets': [{ key: 'fear', view: 'pips', icons: 'skull', field: { setting: 'field' } }],
  },
  settings: [
    { key: 'field', type: 'system-field', lives: ['desk'], label: { ru: 'Поле Страха', en: 'Fear field' }, level: 'room' },
    { key: 'place', type: 'choice', options: ['top', 'side', 'gm'], default: 'top', level: 'room' },
    { key: 'seen', type: 'choice', options: ['all', 'gm'], default: 'all', level: 'room' },
    { key: 'sound', type: 'toggle', default: true, level: 'room', personal: true },
  ],
});

const bytes = (text: string) => new TextEncoder().encode(text);

describe('манифест модуля', () => {
  it('пример «Черепа Страха» из спецификации проходит проверку', () => {
    const out = checkManifest(skulls(), '0.1.0');
    expect(out.problems).toEqual([]);
    expect(out.manifest?.id).toBe('ashwood/skull-fear');
  });

  it('испорченные варианты отклоняются с путём до места', () => {
    const codes = (patch: (m: ReturnType<typeof skulls>) => unknown) => {
      const m = skulls();
      const raw = patch(m) ?? m;
      return checkManifest(raw, '0.1.0').problems.map(p => `${p.code}@${p.path}`);
    };
    expect(codes(m => { m.id = 'Ashwood skull'; })).toContain('schema@id');
    expect(codes(m => { m.version = '1.2'; })).toContain('schema@version');
    expect(codes(m => { (m.name as { en?: string }).en = undefined; delete (m.name as { en?: string }).en; })).toContain('schema@name.en');
    expect(codes(m => { (m.provides as Record<string, unknown>).sparkles = [{ key: 'a' }]; })).toContain('point@provides.sparkles');
    expect(codes(m => { m.assets = m.assets.filter(a => a.path !== 'skull-empty.svg'); })).toContain('file@provides.counter-icons.0');
    expect(codes(m => { m.provides['table-widgets'][0]!.field = { setting: 'nope' }; })).toContain('setting@provides.table-widgets.0.field');
    expect(codes(m => { m.levels = ['personal']; })).toContain('level@provides.counter-icons');
    expect(codes(m => { m.core = '>=2.0'; })).toContain('range@core');
    expect(codes(m => { m.settings[1]!.default = 'middle'; })).toContain('setting@settings.1.default');
  });

  it('у каждой точки — схема элемента, уровни и признак «только показ»', () => {
    expect(Object.keys(POINTS)).toEqual(['fx', 'dice-skins', 'token-style', 'counter-icons', 'value-animation', 'table-widgets', 'content', 'backdrops']);
    expect(POINTS['dice-skins']!.levels).toEqual(['personal']);
    expect(POINTS.content!.shows).toBe(false);
  });
});

describe('пространства имён', () => {
  it('приставка однозначна: «a/b-c» и «a-b/c» не совпадают, ключ начинается с буквы', () => {
    expect(prefixOf('a/b-c')).toBe('m_a__b_c__');
    expect(prefixOf('a-b/c')).toBe('m_a_b__c__');
    expect(prefixOf('9lives/x')).toMatch(/^[a-z]/u);
  });

  it('имя модуля без дефиса в начале, в конце и двойного — иначе приставки сливаются («a/b» и «a/b-», «a--b/c» и «a/b--c»)', () => {
    const named = (id: string) => checkManifest({ ...skulls(), id }, '0.1.0').problems.map(p => p.path);
    for (const bad of ['a/b-', 'a-/b', 'a--b/c', 'a/b--c', '-a/b']) expect(named(bad), bad).toContain('id');
    expect(named('a-b/c-d')).toEqual([]);
  });

  it('путь файла модуля — без «..», пустых частей и ведущей точки', () => {
    const pathed = (path: string) => checkManifest({ ...skulls(), assets: [...skulls().assets, { path, type: 'image/png' }] }, '0.1.0').problems.map(p => p.path);
    for (const bad of ['a/../x.png', 'a//b.png', '../x.png', '.hidden.png', 'a/.x.png']) expect(pathed(bad), bad).toContain('assets.4.path');
    expect(pathed('icons/skull-2.v1.png')).toEqual([]);
  });

  it('содержимое модуля без своей приставки — ошибка; со своей — нет', () => {
    const m = { ...skulls(), levels: ['system'], provides: { content: [{ key: 'pack', label: { ru: 'Пак', en: 'Pack' }, effects: { m_ashwood__skull_fear__burn: {}, burn: {} } }] } };
    const problems = checkManifest(m, '0.1.0').problems;
    expect(problems.map(p => `${p.code}@${p.path}`)).toEqual(['prefix@provides.content.0.effects.burn']);
  });

  it('ссылка «автор/имя:ключ» разбирается; без двоеточия и с чужими знаками — нет', () => {
    expect(splitRef('ashwood/skull-fear:skull')).toEqual({ id: 'ashwood/skull-fear', key: 'skull' });
    expect(splitRef('skull')).toBeNull();
    expect(splitRef('Ashwood/x:skull')).toBeNull();
  });
});

describe('версии', () => {
  it('диапазоны: сравнения, «^», «~», «*»', () => {
    expect(satisfies('1.2.0', '>=1.0 <2.0')).toBe(true);
    expect(satisfies('2.0.0', '>=1.0 <2.0')).toBe(false);
    expect(satisfies('1.4.2', '^1.2.0')).toBe(true);
    expect(satisfies('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfies('0.1.5', '^0.1.0')).toBe(true);
    expect(satisfies('0.2.0', '^0.1.0')).toBe(false);
    expect(satisfies('1.2.9', '~1.2.0')).toBe(true);
    expect(satisfies('1.3.0', '~1.2.0')).toBe(false);
    expect(satisfies('7.7.7', '*')).toBe(true);
    expect(satisfies('1.9.0', '~1')).toBe(true);
    expect(satisfies('2.0.0', '~1')).toBe(false);
    expect(satisfies('0.0.3', '^0.0.3')).toBe(true);
    expect(satisfies('0.0.4', '^0.0.3')).toBe(false);
    expect(satisfies('0.0.9', '^0.0')).toBe(true);
    expect(satisfies('0.1.0', '^0.0')).toBe(false);
    expect(validRange('>= 1.0')).toBe(false);
  });
});

describe('настройки', () => {
  const sound: ModuleSetting = { key: 'sound', type: 'toggle', default: true, level: 'room', personal: true };
  const place: ModuleSetting = { key: 'place', type: 'choice', options: ['top', 'side'], default: 'top', level: 'room' };

  it('значение: личное (если разрешено) → комната → система → по умолчанию; негодное пропускается', () => {
    expect(settingValue(sound, {})).toBe(true);
    expect(settingValue(sound, { room: { sound: false } })).toBe(false);
    expect(settingValue(sound, { room: { sound: false }, personal: { sound: true } })).toBe(true);
    expect(settingValue(place, { room: { place: 'side' }, personal: { place: 'top' } })).toBe('side');
    expect(settingValue(place, { room: { place: 'nowhere' }, system: { place: 'side' } })).toBe('side');
  });
});

describe('файлы модуля', () => {
  it('тип — по содержимому, а не по имени', () => {
    expect(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(sniff(bytes('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('image/svg+xml');
    expect(sniff(bytes('{"v":"5.7.0","layers":[]}'))).toBe('lottie');
    expect(sniff(bytes('#!/bin/sh'))).toBeNull();
    expect(checkAsset({ path: 'a.png', type: 'image/png' }, bytes('<svg></svg>')).map(p => p.code)).toEqual(['sniff']);
  });

  it('SVG со скриптом, обработчиком, внешней ссылкой или foreignObject отклоняется; ссылка на свой «#» — можно', () => {
    expect(svgProblems('<svg><script>alert(1)</script></svg>')).toEqual(['script']);
    expect(svgProblems('<svg><rect onclick="x()"/></svg>')).toEqual(['on*']);
    expect(svgProblems('<svg><image href="https://evil.test/a.png"/></svg>')).toEqual(['href']);
    expect(svgProblems('<svg><foreignObject></foreignObject></svg>')).toEqual(['foreignObject']);
    expect(svgProblems('<svg><use href="#skull"/><path fill="url(#g)"/></svg>')).toEqual([]);
    expect(svgProblems('<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>x</s:script></svg>')).toContain('script');
    expect(svgProblems('<svg><s:foreignObject/></svg>')).toContain('foreignObject');
    expect(svgProblems('<svg><a><set attributeName="href" to="javascript:alert(1)"/></a></svg>')).toEqual(expect.arrayContaining(['animate href', 'javascript']));
    expect(svgProblems('<svg><rect style="fill:u&#114;l(http://x)"/></svg>')).toContain('escape');
    expect(svgProblems('<svg><style>@import "http://x/a.css";</style></svg>')).toContain('@import');
    expect(svgProblems('<svg><style>rect{fill:\\75rl(http://x)}</style></svg>')).toContain('escape');
    expect(svgProblems('<svg><text>Fish &amp; chips &lt;3</text></svg>')).toEqual([]);
    expect(checkAsset({ path: 'a.svg', type: 'image/svg+xml' }, bytes('<svg><script>1</script></svg>')).map(p => p.code)).toEqual(['svg']);
    expect(svgProblems('<svg><path fill="url( \'http://x/a.png\' )"/></svg>')).toEqual(['url']);
    expect(svgProblems('<svg><path fill="URL(http://x/a.png"/></svg>')).toEqual(['url']);
    expect(svgProblems('<svg><image xlink:href="http://x/a.png"/></svg>')).toEqual(['href']);
    expect(svgProblems('<svg xmlns:ö="http://www.w3.org/1999/xlink"><image ö:href="http://x/a.png"/></svg>')).toEqual(['href']);
    expect(svgProblems('<svg><path fill="url( #g )"/></svg>')).toEqual([]);
  });

  it('большая картинка проверяется быстро: длинный текст, пробелы и повторы «url(» не подвешивают проверку', () => {
    const big = 2_000_000;
    const started = performance.now();
    expect(svgProblems(`<svg><desc>${'a'.repeat(big)}</desc></svg>`)).toEqual([]);
    expect(svgProblems(`<svg><path fill="url(${' '.repeat(big)}#g)"/></svg>`)).toEqual([]);
    expect(svgProblems(`<svg><desc>${'url('.repeat(big / 4)}</desc></svg>`)).toEqual(['url']);
    expect(svgProblems(`<svg><desc>${' on'.repeat(big / 3)}${'a'.repeat(1000)}</desc></svg>`)).toEqual([]);
    expect(svgProblems(`<svg><desc>${'a:'.repeat(big / 2)}</desc></svg>`)).toEqual([]);
    expect(checkAsset({ path: 'a.svg', type: 'image/svg+xml' }, bytes(`<svg><desc>${'a'.repeat(big)}</desc></svg>`))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('Lottie с выражением или с картинкой по внешней ссылке отклоняется', () => {
    expect(lottieProblems({ layers: [{ ks: { o: { a: 0, k: 100, x: 'var $bm_rt = 1;' } } }] })).toEqual(['expression']);
    expect(lottieProblems({ layers: [], assets: [{ id: 'i', u: 'https://evil.test/', p: 'a.png' }] })).toEqual(['link']);
    expect(lottieProblems({ layers: [], assets: [{ id: 'i', u: '', p: 'data:image/png;base64,AAAA' }] })).toEqual([]);
    expect(lottieProblems({ nope: 1 })).toEqual(['shape']);
    expect(lottieProblems({ layers: [], fonts: { list: [{ fFamily: 'X', fPath: 'https://evil.test/x.woff' }] } })).toEqual(['link']);
    let deep: unknown = 1;
    for (let i = 0; i < 20_000; i += 1) deep = [deep];
    expect(lottieProblems({ layers: [deep] })).toEqual(['depth']);
  });

  it('предел размера ассета', () => {
    expect(checkAsset({ path: 'big.png', type: 'image/png' }, new Uint8Array(2 * 1024 * 1024 + 1)).map(p => p.code)).toEqual(['size']);
  });
});

describe('система помнит включённые модули', () => {
  it('system.modules принимает id, версию и значения настроек; чужие поля — нет', () => {
    const base = { effects: {} };
    expect(world.system.safeParse({ ...base, modules: [{ id: 'ashwood/skull-fear', version: '1.2.0', values: { place: 'top' } }] }).success).toBe(true);
    expect(world.system.safeParse({ ...base, modules: [{ id: 'ashwood/skull-fear', version: '1.2' }] }).success).toBe(false);
    expect(world.system.safeParse({ ...base, modules: [{ id: 'ashwood/skull-fear', version: '1.2.0', extra: 1 }] }).success).toBe(false);
  });
});
