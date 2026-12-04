# apps/server/src — сервер на NestJS

Правила работы — `.claude/rules/server.md`. Движок не знает ни случайности, ни времени, ни id — их подаёт сервер.

## Что лежит
- `main.ts`, `app.module.ts` — запуск и сборка модулей.
- `auth/` — вход по имени (стенд: имя и есть личность).
- `catalog/`, `worlds/`, `modules/` — каталог, миры, модули.
- `rooms/` — комнаты и ходы (`rooms.service.ts`, `store.ts`, `visibility.ts`); каждый принятый ход пишется в журнал.
- `gateway/table.gateway.ts` — вебсокет стола.
- `db/` — drizzle поверх `node:sqlite`.
- `common/` — слова сервера (`words.ts`, `words.en.ts`), проверка тела (`zod.pipe.ts`, `body-limit.ts`), токены.
- `seed.ts`, `seed-run.ts` — миры-образцы на сервер.

## Входы
HTTP-контроллеры и ws-сообщения; всё проверяется zod-схемами из `@vtt/schema`.

## Чего здесь нельзя
- Движок снаружи пакета — только `import … from '@vtt/engine'`.
- Публиковать систему, в которой линт нашёл ошибку.
- Русский текст без `` say`…` `` или `` sayIn(язык)`…` `` — `apps/server/test/words.test.ts`.
