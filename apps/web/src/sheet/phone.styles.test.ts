import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const layout = readFileSync('src/ui/layout.css', 'utf8');
const views = readFileSync('src/sheet/views/views.css', 'utf8');

const blocks = (css: string, query: string): string =>
  css.split(query).slice(1).map(part => part.slice(0, part.indexOf('\n}') + 2)).join('\n');

describe('лист на телефоне (до 700 px)', () => {
  it('блоки листа встают в один столбец, а не делят строку', () => {
    expect(layout).toMatch(/@media \(max-width: 700px\) \{[^}]*\.sheet-cell \{ grid-column: 1 \/ -1; \}/);
  });

  it('закреплённая шапка — одна строка без переноса: имя режется многоточием, поля справа не переносятся', () => {
    const phone = blocks(views, '@media (max-width: 700px) {');
    expect(phone).toMatch(/\.sheet__stick \{[^}]*flex-wrap:\s*nowrap/);
    expect(views).toMatch(/\.sheet__stick \.sheet__name \{[^}]*text-overflow:\s*ellipsis[^}]*white-space:\s*nowrap/);
    expect(views).toMatch(/\.sheet__pins \{[^}]*flex-wrap:\s*nowrap/);
    expect(views).toMatch(/\.sheet__pin \{[^}]*white-space:\s*nowrap/);
  });

  it('простое поле — строка «подпись слева, значение справа», по два в ряд; полоса, набор и текст — во всю ширину', () => {
    const phone = blocks(views, '@media (max-width: 700px) {');
    expect(phone).toMatch(/\.sheet \.row:not\(\.row--per\) \{[^}]*grid-template-columns:\s*repeat\(auto-fit, minmax\(132px, 1fr\)\)/);
    expect(phone).toMatch(/\.field:has\(> \.inline\) \{[^}]*flex-direction:\s*row/);
    expect(phone).toMatch(/\.field:has\(> \.inline\) > \.inline \{[^}]*flex:\s*0 0 auto/);
    expect(phone).toMatch(/\.field:has\(> \.sheet-text\),[^{]*\.field:has\(> \.v-cell--bar\),[^{]*\{ grid-column: 1 \/ -1; \}/);
  });
});
