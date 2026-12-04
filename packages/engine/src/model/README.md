# model — типы, проверка системы, правка данных

Форма данных системы и листа, сериализация, линт «Проблем», помощники редакторов конструктора.

## Что лежит
- `types.ts`, `serialize.ts` — типы и сторож DTO (круг JSON обязан быть идентичным).
- `references.ts`, `integrity.ts`, `lint.ts` — имена в формулах и проверка системы: находки словами экрана с адресом.
  Вход проверки — `lint.ts` (`lintSystem`); части по смыслу лежат в `lint/`: `rolls.ts` — броски, кости и правки
  бросков; `sheet.ts` — лист и таблицы (поля, строки, виды, «За ход», здоровье, бросок по полю); `shared.ts` — общие
  помощники (цепочки шагов эффекта, имя словами); `types.ts` — находка. Снаружи папки берут только `lint.ts`.
- `tables.ts`, `table-forms.ts`, `sheet-columns.ts`, `owned.ts` — таблицы, наборы, колонки листа, вещи-экземпляры.
- `pages.ts`, `blocks.ts`, `layout.ts`, `looks.ts` — страницы, блоки, раскладка листа.
- `buttons.ts`, `toggles.ts`, `implicit.ts`, `asks.ts`, `flow.ts`, `names-at.ts` — вход кнопки, переключатели, имена в месте.
- `bring.ts`, `pieces.ts`, `modules.ts`, `rename.ts`, `grow.ts` — перенос частей, куски, модули, переименование.
- `latin-keys.ts`, `localize.ts`, `naming.ts` — ключи-латиница и подписи.
- `systems.ts` — образцы (`SAMPLE_WORLDS`); отдельный вход `@vtt/engine/samples`.

## Входы снаружи
Только через фасад `@vtt/engine` (`../api/`).

## Чего здесь нельзя
- Имена статов — `tests/engine.stat-names.test.ts`.
- Хранить вычисленное в DTO листа (`CLAUDE.md`, «Инварианты»).
- Показывать ключи: экран и «Проблемы» называют вещь подписью — `docs/latin-keys.md`, тесты `samples.latin-keys`, `samples.problem-words`.
