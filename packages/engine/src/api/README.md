# api — фасад движка

Единственный вход в движок снаружи пакета: `import … from '@vtt/engine'`. Полное описание — `docs/engine-api.md`.

## Что лежит
Шесть рубрик, по файлу на каждую:
- `calc.ts` — расчёт;
- `turn.ts` — ход;
- `lint.ts` — проверка;
- `vocabulary.ts` — словарь;
- `registries.ts` — реестры;
- `format.ts` — форматирование;
- `version.ts` — `ENGINE_VERSION`.

Образцы — отдельный вход `@vtt/engine/samples` (`../samples.ts`).

## Как добавить имя
Нужно новое имя снаружи — строка в нужной рубрике здесь, а не глубокий импорт. Тест `tests/api.facade.test.ts` стережёт это.

## Чего здесь нельзя
- Своей логики: файлы только реэкспортируют из `../core`, `../engine`, `../model`, `../words`.
- Имена статов — `tests/engine.stat-names.test.ts`.
