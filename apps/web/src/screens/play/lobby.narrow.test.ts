import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/ui/layout.css', 'utf8');
const narrow = css.slice(css.indexOf('@media (max-width: 700px)'));

describe('лобби на узком экране', () => {
  it('название — своей строкой целиком, кнопки под ним', () => {
    expect(narrow).toMatch(/\.lobby-list \.rows-table\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(narrow).toMatch(/\.lobby-list \.rows-table__open\s*\{[^}]*white-space:\s*normal/);
    expect(narrow).toMatch(/\.lobby-list \.rows-table__acts\s*\{[^}]*flex-wrap:\s*wrap/);
  });
});
