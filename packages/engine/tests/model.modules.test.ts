import { describe, it, expect } from 'vitest';
import { moduleProblemText, moduleUseProblems, checkManifest, prefixOf } from '../src/index.ts';
import { lintSystem } from '../src/model/lint.ts';
import type { System } from '../src/model/types.ts';

describe('модули через фасад движка', () => {
  it('находка проверки манифеста — словами, с местом', () => {
    const { problems } = checkManifest({ id: 'a/b', version: '1.0.0', name: { ru: 'М', en: 'M' }, description: { ru: 'М', en: 'M' }, core: '*', levels: ['room'], license: 'MIT', provides: { sparkles: [{ key: 'x' }] } });
    expect(problems.map(moduleProblemText)).toEqual(['точки подключения «sparkles» нет — модуль её не может давать']);
  });

  it('модуль, включённый в системе дважды, — ошибка «Проблем» в разделе «модули»', () => {
    const system = { effects: {}, modules: [{ id: 'a/b', version: '1.0.0' }, { id: 'a/b', version: '1.1.0' }] } as unknown as System;
    expect(moduleUseProblems(system).map(p => p.text)).toEqual(['модуль «a/b» включён в системе дважды']);
    expect(lintSystem(system).some(p => p.text.includes('включён в системе дважды'))).toBe(true);
  });

  it('приставка ключей модуля — латинская и начинается с буквы', () => {
    expect(prefixOf('ashwood/skull-fear')).toBe('m_ashwood__skull_fear__');
  });
});
