# engine — расчёт полей, модификаторы, шаги

Считает значения листа и исполняет шаги эффектов. Ход действия ведёт `../core/`.

## Что лежит
- `calc.ts` — `calc(system, sheet, tag, pass)`; проход несёт мемоизацию и ловлю циклов.
- `modifiers.ts`, `stages.ts` — источники модификаторов, стакинг по этапам, помеха гасит преимущество.
- `steps/` — тип шага = модуль за реестром (`prepare`, `finish`); `steps/index.ts` — реестр.
- `refs.ts`, `navigate.ts`, `cells.ts`, `tables.ts`, `place.ts` — чтение имён, адреса клеток, таблицы.
- `effects.ts`, `rule.ts`, `check.ts`, `lead-die.ts`, `roll-edits.ts`, `roll-tags.ts` — эффекты, правило броска, проверка, правки броска.
- `owners.ts`, `targets.ts`, `limits.ts`, `clock.ts`, `errors.ts` — владельцы, цели, границы величин, часы, ошибки.

## Входы снаружи
Только через фасад `@vtt/engine` (`../api/`).

## Чего здесь нельзя
- Имена статов — `tests/engine.stat-names.test.ts`.
- `eval` и `new Function`: формула — строка данных, разбирает её `../formula/`.
- Знать имена типов шагов в ядре: новый шаг — модуль в `steps/` и строка в реестре (`.claude/rules/engine-model.md`).
- Вычисленное в DTO листа: хранится только введённое.
