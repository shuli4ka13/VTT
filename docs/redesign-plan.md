# Редизайн «Бумага»: порядок переделки

Облик — `docs/design-system.md`. Образец каждого экрана — макет на холсте «VTT — варианты цветов конструктора»
(имя макета в скобках). Ветка `dev`. Один шаг — один заход: правка, уроки этой темы (`apps/web/src/guide/lessons/`),
скилл `checks`, коммит `style(vtt): …`. В итоге каждого шага — что проверить глазами и на каком экране.

Модель данных, движок и сервер не меняются. Если макет требует того, чего движок не умеет, — не подгонять, вынести
вопрос в итог.

## 0. Основа

1. `apps/web/src/ui/tokens.css`: светлые значения по таблице из `docs/design-system.md`. Имена переменных сохранить
   (`--bg`, `--surface`, `--text`, `--accent`…), новые добавить (`--field`, `--field-line`, `--hairline`, `--text-2`,
   `--accent-strong`, `--accent-line`, `--ok-strong`, `--warn-strong`, `--surface-sunken`, `--control-h`, `--field-w`).
   Палитру `--sun-*` и `--kind-*` перевести в мягкий фон + тёмный текст той же краски (макеты Effects, EffectSun).
   Шрифты Inter и Source Serif 4 — подключить файлами, не с внешнего сервера.
2. Найти и заменить оставшиеся hex в компонентах на переменные (`grep -rE "#[0-9a-fA-F]{3,6}" apps/web/src`).
   Добавить тест-сторож: hex разрешён только в `tokens.css`.
3. `apps/web/src/ui/primitives.css` и `primitives.tsx`: кнопки (главная, вторичная, действие на листе, тихая, опасная,
   добавить), поле и выпадающий список одного вида, высота 36, строка настройки (подпись · поле 240 · пояснение),
   плашка-имя, сегменты, тумблер, карточка. Чёрных и жёлтых кнопок не остаётся.
4. Всплывающее окно у места и диалог — по одному общему компоненту (Popover, Dialog). Дальше экраны берут только их.

Проверить глазами: любой экран конструктора стал светлым, поля отличимы от карточек, кнопки одной высоты.

## 1. Лист (FieldView, Popover, SheetProto)

`screens/constructor/sheet-tab.tsx`, `block-panel.*`, `block-tree.tsx`, `ui/sheet-grid.tsx`.
- Правая и левая боковые панели убираются: настройка поля и блока — всплывающим окном по клику, длинное — диалогом.
- Блоки разного размера, перестановка перетаскиванием на месте; «+» — «Пустой / Из образцов», образец тащится на лист.
- У поля сводка одним предложением.

## 2. Правила: броски (Rolls, RollCyberpunk, RollDnd, RollWarhammer, RollDegrees, RollEditWord)

`screens/constructor/rules/rolls-section.tsx`, `dice-section.tsx`, `roll-edits-section.tsx`, `degrees-editor.tsx`.
- Список бросков строками со сводкой; бросок открывается диалогом.
- В диалоге главное — «Какие поля бросают», затем кость и режим числа, затем успех / разница / степени.
- Поля и колонки внутри — плашками-именами.

## 3. Правила: остальное (RulesBattle, RulesQuick, RulesTags, Problems)

`rules/combat-section.tsx`, `toggles-section.tsx`, `tags-section.tsx`, `langs-section.tsx`, `problems-panel.tsx`.
- Строки настроек с полями 240; переключатели — тумблеры; пояснение говорит, что будет.
- «Проблемы» — список со ссылкой «открыть →» на место.

## 4. Таблицы (Tables, TableSet, TableColumn, TableColumnMany)

`rules/tables-section.tsx`, `column-card.tsx`, `table-field.tsx`, `column-list.tsx`.
- Общий вид — один выровненный список, не сетка.
- Настройки колонки — всплывающим окном у колонки; сложная колонка (формула, «много», по наборам) — диалогом.

## 5. Эффекты (Effects, EffectEdit, EffectEditV2, EffectSun, StepForm, StepSun)

`screens/constructor/effects/` (`effects-tab.tsx`, `effect-editor.tsx`, `chain.tsx`, `params-editor.tsx`,
`returns-editor.tsx`, `sun/`).
- Классическая форма — как EffectEdit (первая версия). Свёрнутые шаги — со сводкой и плашками-именами.
- Входы различаются видом по типу; что шаг отдаёт — видно у шага.
- «Пузыри» — без наложения подписей (раскладка с проверкой пересечений, как в EffectSun).

## 6. Вещи и умения, компендиум (Items, ItemType, BookEdit)

`screens/constructor/records-tab.tsx`, `button-editor.tsx`, `screens/compendium/`.
- Тип вещи: свойства строками настроек, кнопки у владельца, сводка: подсказка автора + строка без склонений.
- Запись книги: свойства, которые спрашивает тип, полями 240; кнопки типа и своя кнопка записи.

## 7. Стол (TablePlay, TableMap, TableNovel, TableSettings)

`screens/play/` (`combat.tsx`, `bar.tsx`, `scene.*`, `novel.tsx`, `map/`, `backdrop.tsx`, `dock.tsx`, `journal.tsx`).
- Полоса боя — `--accent-soft`, ходящий — плашка `--accent`, «Следующий ход» справа.
- Переключатель вида сцены «фишки / новелла / карта» видят все.
- Настройки стола — диалогом с разделами.

## 8. Телефон (TablePhone)

До 700px: одна колонка, нижняя навигация, вкладки листа пилюлями, цели нажатия 44px.

## 9. Главное меню и списки (MainMenu, ListSystems, ListBooks, ListLobby, WorldBuild, Persona, Modules)

`screens/catalog/`, `screens/author/start.tsx`, `screens/play/lobby.tsx`, `build-world.tsx`, `modules.tsx`.
- Списки строками со сводкой; поиск — поле `--field`; фильтры — сегменты или пилюли, активная синяя.

## 10. Уборка

- Удалить стили и переменные, которыми больше никто не пользуется.
- Пройти все уроки (`npx vitest run src/guide` в `apps/web`) и английский обход (`english.test.tsx`).
- Обновить `docs/README.md` и отметить в `docs/production-differences.md`, что из макетов отложено.
