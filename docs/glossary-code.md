# Глоссарий кода

Слова, которыми код называет вещи. Столбцы: слово автора (как на экране) — что это — имя в данных и коде — где живёт.
Пути от корня репозитория. Источники: `CLAUDE.md`, `.claude/rules/*.md`, `docs/engine-api.md`, сами файлы. Нашли расхождение — верен код.

## Три сущности и их части

| Слово | Что это | Имя в данных и коде | Где |
|---|---|---|---|
| Система | Правила: поля, таблицы, эффекты, роды записей, страницы | `system`, тип `System` | `packages/schema/src/world.ts`, `packages/engine/src/model/types.ts` |
| Лист (чарник) | Чистый DTO: введённые значения и ссылки, ничего вычисленного | `sheet`, `Sheet` | `packages/schema/src/world.ts` |
| Лист-стол | Общий лист стола; id служебный | `desk`, `DESK_ID`, `isDesk` | `packages/engine/src/engine/owners.ts`, `packages/engine/src/events/desk.ts` |
| Компендиум | Предметы и действия — числа и ссылки на эффекты | `compendium`, `Compendium` | `packages/schema/src/world.ts` |
| Запись | Одна строка компендиума | `compendiumRecord` | `packages/schema/src/world.ts` |
| Тип записи | Род записей со своими колонками и кнопкой | `recordKind`, `RECORD_KIND` | `packages/engine/src/words/glossary.ts`, `packages/engine/src/model/owned.ts` |
| Тег поля | Машинное имя поля, на него ссылаются формулы | `tag`, `field.tag` | `packages/schema/src/world.ts` |
| Подпись | Человеческое название, переименовывается свободно | `label` | везде |

## Таблицы

| Слово | Что это | Имя | Где |
|---|---|---|---|
| Таблица | Именованный список строк с колонками | `system.tables` | `packages/schema/src/world.ts`, `packages/engine/src/model/tables.ts` |
| Колонка | Столбец таблицы или поле одиночного листа | `Column`, `columns` | `packages/schema/src/world.ts` |
| Клетка | Значение колонки в строке | `cells` | `packages/engine/src/engine/cells.ts` |
| Строка | Строка таблицы; ключ строки считается из `value` | `TableRow`, `rowKeyOf` | `packages/engine/src/model/sheet-columns.ts` |
| Одиночный лист | Таблица формы «одна строка» — поля листа | `shape: 'single'`, `isSingle` | `packages/engine/src/model/sheet-columns.ts` |
| Набор таблиц | Общие колонки один раз, у таблиц набора только строки | `tableForms`, `TableForm` | `packages/schema/src/world.ts`, `packages/engine/src/model/table-forms.ts` |
| Правило броска | Что значат успех и степени для поля | `system.rolls`, `SystemRoll` | `packages/schema/src/world.ts` |
| Панель под колонкой | Немодальная панель под якорем: закрывается крестиком или Esc, соседний щелчок переносит её | `Dock` | `apps/web/src/ui/primitives.tsx` |
| Значение поля в пробе | Проба броска со своим числом вместо значения пустого листа | `withFieldValue`, `TrialNumber` | `apps/web/src/screens/constructor/rules/trial-value.tsx` |

## Эффекты и ход действия

| Слово | Что это | Имя | Где |
|---|---|---|---|
| Эффект | Функция с входами; кнопка типа — её вызов | `Effect`, `effect` | `packages/schema/src/world.ts` |
| Шаг | Одно действие цепочки эффекта | `Step`, `step` | `packages/schema/src/world.ts` |
| Модуль шага | Тип шага за реестром: `prepare`, `finish` | `StepData`, `stepModule`, `registry` | `packages/engine/src/engine/steps/index.ts`, `packages/engine/src/api/registries.ts` |
| Вход | Названный параметр эффекта: лист, число, выбор, поле | `param`, `params` | `packages/schema/src/world.ts` |
| Итог | Колонки, которые эффект отдаёт после тела | `effect.returns`, `returnsOf` | `packages/schema/src/world.ts`, `packages/engine/src/core/run.ts` |
| Итог шага | Что шаг отдаёт по имени: предлагается то, что шаг даёт при своих настройках, «Проблемы» ругаются на то, чего в итоге нет | `outputs[].onlyWith`, `OutputGate`, `resultsOf`, `resultKeys`, `checksRoll`, `ranked` | `packages/engine/src/words/steps.ts`, `packages/engine/src/model/names-at.ts`, `packages/engine/src/model/references.ts`, `packages/engine/src/engine/steps/check.ts` |
| Подписка | Обработчик на «что случилось» у висящего эффекта | `handler`, `on`, `Sub` | `packages/schema/src/world.ts`, `packages/engine/src/core/subs.ts` |
| Что слышно | События до/после/завершено, кости выпали, моменты хода | `PHASES`, `SEEN`, `ROLLED` | `packages/engine/src/events/happenings.ts` |
| Момент хода | Событие времени: начало и конец хода и т. п. | `MOMENTS`, `MomentKey` | `packages/engine/src/events/moments.ts` |
| Правка | Модификатор поля «пока висит» или правка вызова | `modifiers`, `kind: 'value' / 'edit'` | `packages/engine/src/engine/modifiers.ts`, `packages/engine/src/core/edits.ts` |
| Этап | Порядок сложения величины (задать, прибавить, умножить) | `stages`, `stackStages` | `packages/engine/src/engine/stages.ts` |
| Метка | Название вида действия, на которое подписываются вместо имени эффекта | `tags` у эффекта | `packages/schema/src/world.ts` |
| Договор метки | Входы, выходы и признаки метки; слова — в `said` | `system.tags`, `TagContract` | `packages/schema/src/world.ts` |
| Заявка | Правки «до броска» для бросков самой кнопки, в намерении | `claims` | `packages/engine/src/core/act.ts` |
| Намерение | Что стол просит выполнить: действие, кто, цели, входы, заявки | `ActIntent` | `packages/engine/src/core/act.ts` |
| Операция | Одна чистая функция мира: действие, бросок, вписать, надеть, ход | `perform`, `Op` | `packages/engine/src/core/perform.ts` |
| Действие | Операция «сыграть эффект» | `act`, `runAct` | `packages/engine/src/core/act.ts` |
| Проход | Один расчёт листа с мемоизацией и ловлей циклов | `Pass`, `calc` | `packages/engine/src/engine/calc.ts` |
| Взгляд на лист | Проход, собранный по системе и листам | `Views`, `viewOf` | `packages/engine/src/core/view.ts` |
| Прогон | Исполнитель: доставки, реакции, пересчёт | `Run` | `packages/engine/src/core/run.ts` |
| Доставка | Один вызов эффекта у одного адресата в прогоне | `Delivery` | `packages/engine/src/core/run.ts` |
| Путь | Ключ места в ходе действия (кости и ответы лежат по путям) | `Path` | `packages/engine/src/core/path.ts` |
| Окно вопроса | Место, где ход может остановиться и спросить | `Window` | `packages/engine/src/core/path.ts` |
| Вопрос | Остановка хода до ответа игрока | `Question`, `Pause` | `packages/engine/src/core/external.ts` |
| Журнал внешнего | Кости и ответы, которые подал сервер | `Journal`, `External` | `packages/engine/src/core/external.ts` |
| Разбор броска | Итог хода частями рядом со строками журнала: бросок (кости, взятая, прибавки, итог), «легло бы», текст | `card`, `Card`, `CardRow`; у строки журнала `LogEntry.card`, в исходе операции `cards` | `packages/engine/src/core/log.ts`, `packages/engine/src/events/describe.ts`, `packages/schema/src/api.ts` (`docs/roll-breakdown.md`) |
| Сессия журнала | Подряд идущие строки журнала комнаты без перерыва в шесть часов; не хранится, считается по времени строк | `LogEntry.opens` (строка открывает сессию), `SESSION_GAP_HOURS`, `SESSION_FLOOR` | `packages/schema/src/api.ts`, `apps/server/src/rooms/store.ts` (`docs/journal-sessions.md`) |
| Блок без заголовка | Блок листа рисуется без строки заголовка | `block.bare` | `packages/schema/src/world.ts`, `apps/web/src/sheet/sheet-view.tsx` (`docs/sheet-pages.md`) |
| Просмотр образца | Чужая система открыта в конструкторе без права правки | `viewing` в сторе мира | `apps/web/src/store/world.ts` (`docs/sample-view.md`) |
| Пределы | Глубина обработчиков, бюджет, круги пересчёта | `Limits`, `DEFAULT_LIMITS` | `packages/engine/src/core/limits.ts` |
| Носитель | Лист, у которого висит эффект, «я» подписки | `holder`, `NAMES` | `packages/engine/src/words/names.ts` |
| Служебные имена | `holder`, `row`, `item`, `desk`, `roller`, `against`, `mover`, `sheet` | `NAMES`, `ServiceName` | `packages/engine/src/words/names.ts` |
| Держание | Держатель вешает эффект и держит его; снял — связанное спало | `bond`, `holdsBond`, `sweepBonds` | `packages/engine/src/events/bonds.ts` |
| Срок | Длительность эффекта в ходах листа | `duration.by` | `packages/engine/src/events/durations.ts` |
| Жизненный цикл | Появилось и ушло с листа: зовёт `attach` и `detach` | `lifecycleChanges` | `packages/engine/src/events/lifecycle.ts` |

## Лист на экране

| Слово | Что это | Имя | Где |
|---|---|---|---|
| Страница | Вкладка листа; верхняя без вкладки | `SheetPage`, `pagesOf`, `topPage` | `packages/schema/src/world.ts`, `packages/engine/src/model/pages.ts` |
| Блок | Группа полей листа на странице | `SheetBlock`, `blocks`, `blockLabel` | `packages/schema/src/world.ts`, `packages/engine/src/model/blocks.ts` |
| Часть блока | Элемент блока листа | `SheetPart` | `packages/schema/src/world.ts` |
| Часть (при переносе) | Единица переноса: поле, блок, эффект, таблица и т. д. | `Part`, `PartKind` | `packages/engine/src/model/bring.ts` |
| Кусок | Готовый набор частей из образцов, который берут в систему | `Piece`, `closure` | `packages/engine/src/model/pieces.ts` |

## Облик экрана

| Слово | Что это | Имя в данных и коде | Где |
|---|---|---|---|
| Токены облика | Цвета, шрифты, размеры «Бумаги»; в компонентах только они | `--bg`, `--surface`, `--field`, `--accent`… | `apps/web/src/ui/tokens.css`, свод — `docs/design-system.md` |
| Всплывающее окно у места | Настройка элемента рядом с ним, 2–5 настроек, «Все настройки» ведёт в диалог | `Popover` | `apps/web/src/ui/primitives.tsx` |
| Диалог | Длинные настройки: заголовок, сводка, подвал «Отмена» / «Сохранить», «Удалить» слева | `Dialog` | `apps/web/src/ui/primitives.tsx` |
| Строка настройки | Подпись слева, поле 240, пояснение справа | `SettingRow` | `apps/web/src/ui/primitives.tsx` |
| Плашка-имя | Ссылка на поле, таблицу, колонку, параметр в тексте | `NamePill` | `apps/web/src/ui/primitives.tsx` |
| Тумблер | Да / нет | `Toggle` | `apps/web/src/ui/primitives.tsx` |
| Виды кнопки | Главная, действие на листе, вторичная, тихая, опасная, добавить | `Button variant`: `primary`, `action`, —, `quiet`, `danger`, `add` | `apps/web/src/ui/primitives.tsx` |
| Окно «сохраняется сразу» | Диалог без «Сохранить»: правки пишутся на ходу, в подвале «Удалить», «Сохраняется сразу», «Готово»; занятое удалить нельзя — кнопка выключена с причиной | `Dialog live`, `deleteLocked` | `apps/web/src/ui/primitives.tsx` |
| Строка списка со сводкой | Элемент списка одной кнопкой: имя, сводка фразой, метки, красная пометка «чего не хватает»; щелчок открывает окно | `SummaryRow` | `apps/web/src/ui/primitives.tsx` |
| Шаг окна | Нумерованная часть длинного окна («1 · Какие поля бросают») | `DialogStep` | `apps/web/src/ui/primitives.tsx` |
| Карточки выбора | Выбор из двух-трёх путей карточками с пояснением («Отдаёт число» / «Решает сам», крит, броня) | `ChoiceCards`, `.choice-card` | `apps/web/src/ui/primitives.tsx` |
| Окно колонки | Настройка колонки окном «Колонка таблицы «…»»: название строкой, «Удалить» в подвале; тот же редактор, что карточкой на листе и в книге | `ColumnCard` с `dialog`, `TableColumnCard` с `dialog` | `apps/web/src/screens/constructor/rules/column-card.tsx` |
| Строка таблицы в обзоре | Свёрнутая таблица одной строкой: название, что внутри, кто читает, число строк | `.table-line` | `apps/web/src/screens/constructor/rules/tables-section.tsx` |
| «Так выйдет» | Строка под настройками, которая пересказывает словами, что получится за столом | `SoWill` | `apps/web/src/ui/primitives.tsx` |
| Окно вида у поля | Плитки видов поля группами «Число / Запас / Ступени / Вид», ссылка «Свойства поля →» | `FieldViewPop`, `.view-pop` | `apps/web/src/screens/constructor/field-view-pop.tsx` |
| Плашка блока | Тёмная полоска над выбранным блоком: ширина, «+ поле», «Удалить», «⋯» | `BlockBar`, `.block-bar` | `apps/web/src/screens/constructor/sheet-tab.tsx` |
| Полоса над листом | Закладки страниц, «+ Страница», кто смотрит и на чём | `PageBar`, `SampleSwitches`, `useSampleMode`, `.sheet-sub` | `apps/web/src/screens/constructor/page-panel.tsx`, `sheet-sample.tsx` |
| Окно броска | Строки полей с ручкой и «метки, порог…», «+ поля из таблицы…», «Проверим» с настоящим броском, «Ещё» в подвале | `RollDialog`, `FieldRows`, `RollTrial`, `.roll-field`, `.roll-trial` | `apps/web/src/screens/constructor/rules/roll-dialog.tsx` |
| Окно «Насколько хорошо вышло» | Степени заготовкой (выпало − порог, порог − выпало, разница десятков, своя формула), ступени списком с «N из 7 / не ловит» или из таблицы, справа «Проверим» — семь бросков по всей кости с итогом правила | `GradesDialog`, `MARGIN_PRESETS`, `presetOf`, `.roll-grades`, `.roll-degree__caught`, `CardRoll.judged` (успех, степени, ступень, порог строки броска) | `apps/web/src/screens/constructor/rules/grades-dialog.tsx`, `apps/web/src/screens/constructor/degree-list.tsx`, `packages/engine/src/core/log.ts` |
| Окно правки броска | Восемь карточек действия, строка «Перебросить … и взять», «Как сочетается», «Где действует», «Проверим» без правки и с ней | `RollEditDialog`, `actionOf`, `opsFor`, `EditTrial`, `.edit-actions`, `.edit-how` | `apps/web/src/screens/constructor/rules/roll-edit-dialog.tsx` |
| Строка над заголовком окна | Мелкая строка «Бросок · система» над названием | `Dialog.eyebrow`, `.dialog__eyebrow` | `apps/web/src/ui/primitives.tsx` |
| Escape по слоям | Escape закрывает только верхнее: всплывашку в окне, а не окно | `escapes`, `useEscape` | `apps/web/src/ui/primitives.tsx` |
| Обзор эффектов | Таблица «Эффект / Вид / Что делает / Связи» по группам или по виду, «+ Эффект» с выбором «кнопкой / висит» | `EffectsOverview`, `linksOf`, `.effects-page`, `.effects-table` | `apps/web/src/screens/constructor/effects/effects-overview.tsx` |
| Плашка вида эффекта | Одно из четырёх: действие, висит, по моменту, вызывается — одна функция для обзора и шапки эффекта | `Plate`, `plateOf`, `plateWord`, `.kind-plate` | `apps/web/src/screens/constructor/effects/roles.ts` |
| Строка «← Эффекты» | Возврат из эффекта в обзор и группа эффекта | `.effects-crumbs` | `apps/web/src/screens/constructor/effects/effects-tab.tsx` |
| Входы плитками | Вход эффекта — плитка «название / вид или кого спросит»; щелчок раскрывает форму входа во всю ширину | `ColumnList` с `tiles`, `.param-list--tiles`, `.params-card` | `apps/web/src/screens/constructor/effects/column-list.tsx`, `apps/web/src/screens/constructor/effects/params-editor.tsx` |
| Плашка вида шага | Слово вида шага (Бросок, Вызов, Изменить, Из таблицы, Проверка) цветной плашкой у свёрнутого шага | `stepPlate`, `.step-plate`, `.step-fold__word` | `apps/web/src/screens/constructor/effects/cards/group-card.tsx` |
| «Проверим» у эффекта | Правая колонка редактора: кость, «Прогнать ещё», строки хода, «Что вышло» | `TrialAside`, `.effect-split`, `.trial-aside` | `apps/web/src/screens/constructor/effects/trial-aside.tsx` |
| Спутник шага в «Пузырях» | Малый кружок вокруг шага с подписью снаружи (слева или справа по стороне луча); раскладка отодвигает его по лучу, пока ни кружок, ни подпись ни на что не налезают | `Label`, `DOT_R`, `layoutOf(sun, say)`, `.sun-bubble--dot`, `.sun-bubble__label` | `apps/web/src/screens/constructor/effects/sun/layout.ts` |
| «Как читать» в «Пузырях» | Пояснение на холсте: что значат цвета малых кружков, только виды, которые есть у этого эффекта | `.sun-notes`, `.sun-key` | `apps/web/src/screens/constructor/effects/sun/canvas.tsx` |
| Холст без панели | «Пузыри» без выбранного пузыря — холст во всю ширину; панель правки появляется по щелчку на пузырь или середину | `.sun__body--bare` | `apps/web/src/screens/constructor/effects/sun/sun-screen.tsx` |
| Обзор типов записей | «Вещи и умения» без выбранного типа: таблица «Тип / Чем является / Свойства / На листе / В книге» по блокам, «+ Тип» | `RecordsOverview`, `.records-table` | `apps/web/src/screens/constructor/records-overview.tsx` |
| Шапка типа записи | Название крупно, «Чем является», «На основе», «Блок», «Значок», «Удалить тип»; ниже «Подсказка заполняющему» и сводка «Собрано из настроек» | `.type-head`, `.type-note`, `madeOf` | `apps/web/src/screens/constructor/records-tab.tsx` |
| Свойства типа таблицей | Строки «Свойство / Что хранит / У вещи на листе»; щелчок по названию открывает карточку колонки | `.type-props` | `apps/web/src/screens/constructor/records-tab.tsx` |
| «Записи в книге» у типа | Правая колонка редактора типа: записи этого типа из книги мира | `TypeBook`, `.type-book`, `.type-split` | `apps/web/src/screens/constructor/records-tab.tsx` |
| Полоса боя | Во время боя — тёмная лента: раунд и кто ходит, порядок фишками (чья очередь — жёлтая), время и «Следующий ход» | `.fight--on`, `--turn-now` | `apps/web/src/screens/play/combat.tsx` |
| Фишка-карточка | Фишка в ряду стола (не в тесном ряду) — белая карточка: лицо, имя, «ходит», полоска здоровья, состояния; действующий — синяя рамка, цель — красная | `.cast__row .token--cast` | `apps/web/src/screens/play/table.css` |
| Блок «… действует» | Белая карточка действия: кнопки действий, форма вопросов строками «подпись / поле / подсказка» в светлой рамке | `.dock-card`, `.action-form` | `apps/web/src/screens/play/dock.tsx` |
| «Настройки стола» | Окно с вкладками «Сцена / Фон / Здоровье / Правила / Участники / Модули» вместо левой колонки стола на широком экране; открывается кнопкой над сценой, закрывается «×», Escape или щелчком мимо | `TableSettings`, `.table-settings`, `.table-top` | `apps/web/src/screens/play/table.tsx` |
| Запись книги по макету | Компендиум: слева записи по блокам с краткой строкой «тип · свойства» и «+ Запись» (выбор типа, если их несколько); в середине одна белая карточка записи — шапка с плашкой типа, «Свойства» строками, «Кнопки у владельца», «Что даёт владельцу» и «Что правит» рядом, смена типа под «ещё»; справа «Так увидит игрок» и записка про тип | `briefOf`, `shelvesOf`, `.book-list`, `.book-record`, `.book-split` | `apps/web/src/screens/compendium/compendium.tsx`, `book.css` |
| Вид сцены над столом | Ведущему над сценой, рядом с «Настройки стола»: «вид сцены у всех: фишки / новелла / карта»; видно, когда сцена собрана | `SceneViewTop`, `.table-top__view` | `apps/web/src/screens/play/scene.tsx` |
| Полоса карты | Над полем карты: «клетка = …», «Переставить …», «Убрать с поля», приближение «− 100% +» (щелчок по процентам — вся карта) | `.map__bar`, `.map__zoom`, `ZOOM_STEP` | `apps/web/src/screens/play/map/map.tsx` |
| Новелла по макету | Сцена без картинки фона — тёмный закат, портрет без картинки — арка с крупной буквой, имя тёмной плашкой; «партия слева · враги справа» в углу; под сценой строка последнего хода | `.novel__sides`, `.novel__say`, `--novel-dusk`, `--novel-dawn` | `apps/web/src/screens/play/novel.tsx`, `table.css` |
| Шапка в две строки | Конструктор и книга: название полем без рамки, под ним «черновик · сохранено в …» с «Отменить / Вернуть»; справа «Обучение», «Проблемы», меню «⋯» («сменить систему», язык, имя) и «Опубликовать»; в книге — «для системы «…» · …» и «Сменить систему» | `.appbar--wide`, `.appbar__id`, `.appbar__sub`, `.worldbar--book` | `apps/web/src/screens/constructor/world-bar.tsx`, `apps/web/src/screens/compendium/book-bar.tsx` |
| Правила рядом | «Правила → Бой»: «Порядок ходов» и «Поле боя» двумя карточками рядом, «ещё» под ними | `.rules-pair` | `apps/web/src/screens/constructor/rules/combat-section.tsx` |
| Таблица меток | «Правила → Метки»: строки «Метка / Договор / Где стоит», щелчок открывает договор | `.tags-table` | `apps/web/src/screens/constructor/rules/tags-section.tsx` |
| Лист автора | Лист без шапки и закладок внутри, выбранный блок с рамкой и плашкой | `SheetView` `author` | `apps/web/src/sheet/sheet-view.tsx` |
| Ссылка в шапке всплывашки | Подпись `more` у `Popover`: ссылка справа от заголовка вместо «Все настройки» внизу | `Popover` `more` | `apps/web/src/ui/primitives.tsx` |
| Строка проблемы | Пункт панели «Проблемы»: место жирным, вкладка рядом, текст, «перейти и поправить →» | `.problem-row` | `apps/web/src/ui/layout.css` |
| Строка договора | Вход, итог или признак договора метки в одну строку: имя · вид · таблица · × | `.contract-row` | `apps/web/src/ui/primitives.css` |
| Решает сам | Бросок считает успех, степени или ступени сам: «не больше / не меньше», формула успеха или степеней, ступени; иначе отдаёт число эффекту | `decidesSelf` | `apps/web/src/screens/constructor/rules/rolls-section.tsx` |

## Модули и уроки

| Слово | Что это | Имя | Где |
|---|---|---|---|
| Модуль | Внешний пакет с манифестом и файлами (звуки, кости, фишки) | `module`, `checkManifest` | `packages/schema/src/module.ts`, `packages/engine/src/model/modules.ts` |
| Точка модуля | Место подключения, которое модуль может давать | `POINTS` | `packages/schema/src/module.ts`, `packages/engine/src/model/modules.ts` |
| Урок | Пошаговая подсказка по настоящему экрану | `lessons` | `apps/web/src/guide/lessons/`, `docs/guide-lessons.md` |
| Якорь урока | Видимый элемент экрана, который шаг подсвечивает | `Anchor` | `apps/web/src/guide/anchor.ts`, `apps/web/src/guide/types.ts` |
| Якорь держания | Слово из подписи признака шага «Наложить»: «Когда сняли якорь: остаётся» — признак `unbound`, держание не передаётся | `bond`, `unbound` | `.claude/rules/engine-model.md`, `packages/engine/src/events/bonds.ts` |

## Проверка и фасад

| Слово | Что это | Имя | Где |
|---|---|---|---|
| Фасад | Единственный вход в движок снаружи пакета | `@vtt/engine`, `ENGINE_VERSION` | `packages/engine/src/index.ts`, `packages/engine/src/api/` |
| Проблемы | Находки линта словами экрана с адресом | `lintSystem`, `references` | `packages/engine/src/model/lint.ts`, `packages/engine/src/model/references.ts` |
| Словарь мишеней | Выводится из объявленных тегов, нигде не хранится | `vocabulary` | `packages/engine/src/api/vocabulary.ts` |
| Слова | Подписи шагов и общие слова; русская фраза — шаблон `tr` | `tr`, `live` | `packages/engine/src/words/tongue.ts` |
| Общий «Урон» | Ключ эффекта, который «Быстрые настройки → Урон и броня» заводят сами, если в системе нет эффекта с величиной | `DAMAGE_EFFECT` | `packages/engine/src/model/toggles.ts` |

Для проверки слов: `docs/engine-api.md` (фасад), `docs/latin-keys.md` (ключи и подписи), `docs/guide-lessons.md` (уроки).
