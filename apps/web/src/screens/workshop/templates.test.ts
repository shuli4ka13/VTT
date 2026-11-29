// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { checkManifest, checkAsset, ENGINE_VERSION, POINTS } from '@vtt/engine';
import { TEMPLATES } from './templates.ts';

describe('шаблоны мастерской', () => {
  it('по шаблону на каждую точку', () => {
    expect(TEMPLATES.map(one => one.point).sort()).toEqual(Object.keys(POINTS).sort());
  });

  for (const template of TEMPLATES) {
    it(`«${template.key}»: манифест без проблем, файлы проходят проверку`, () => {
      const { manifest, files } = template.build('mage/sample');
      const checked = checkManifest(manifest, ENGINE_VERSION);
      expect(checked.problems).toEqual([]);
      expect((manifest.assets ?? []).map(one => one.path).sort()).toEqual(files.map(one => one.path).sort());
      for (const file of files) {
        const bytes = new TextEncoder().encode(file.text);
        expect(checkAsset({ path: file.path, type: file.type }, bytes)).toEqual([]);
      }
    });
  }
});
