import { NAMES } from '../words/names.ts';
import { diceExample } from './glossary.ts';
import { tr, live } from './tongue.ts';

export interface StepWords {
  label: string;
  hint: string;
  slots: readonly Record<string, unknown>[];
  outputs: readonly { path: string; label: string; kind?: string; onlyWith?: OutputGate }[];
  reasons: Readonly<Record<string, string>>;
  breakLines: Readonly<Record<string, string>>;
}

export type OutputGate = 'field' | 'dice' | 'thrower' | 'ranked' | 'rolled' | 'amount';

export interface SlotGate { key: string; is: string }

export function slotShown(slot: { onlyIf?: SlotGate }, step: Readonly<Record<string, unknown>>, slots: readonly Record<string, unknown>[]): boolean {
  const gate = slot.onlyIf;
  if (!gate) return true;
  const ruler = slots.find(one => one.key === gate.key) as { fallback?: unknown } | undefined;
  const value = step[gate.key] ?? ruler?.fallback ?? '';
  return String(value) === gate.is;
}

export const STEP_WORDS = live({
  roll: {
    label: 'Бросок',
    hint: `Бросить кости или посчитать число. Если указано, кто бросает, — это чей-то бросок: на него действуют правки и «увидев кости»; против кого — решает сравнение, лист на другой его стороне. Без бросающего — просто расчёт. Кость пишется как ${diceExample()}. Или бросить поле листа — как щелчком по нему: кость, успех и степени берутся из «Правил → Броски», бросает тот, чьё поле.`,
    slots: [
      { key: 'die', label: 'Кость', kind: 'ref', main: true, allow: ['name', 'expr', 'empty'], refersTo: 'constant' },
      { key: 'count', label: 'Сколько костей', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'times', label: 'Сколько раз', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'keep', label: 'Сколько оставить', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'keepWorst', label: 'Оставить худшие', kind: 'flag' },
      { key: 'fixed', label: 'Формула', kind: 'ref', main: true, allow: ['expr', 'empty'] },
      { key: 'field', label: 'Поле листа', kind: 'field', main: true, allow: ['expr', 'empty'] },
      { key: 'shift', label: 'Поправка к числу поля', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'second', label: 'Второе поле', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'bonus', label: 'Прибавка', kind: 'ref', main: true, allow: ['expr', 'empty'] },
      { key: 'by', label: 'Кто бросает', kind: 'sheet', allow: ['expr', 'empty'] },
      { key: 'tags', label: 'Метки броска', kind: 'roll', allow: [] },
    ],
    outputs: [
      { path: '', label: 'бросок целиком', kind: 'roll' },
      { path: '.total', label: 'сколько вышло всего, с прибавками', kind: 'number' },
      { path: '.natural', label: 'что выпало на костях, без прибавок', kind: 'number', onlyWith: 'dice' },
      { path: '.rolled', label: 'сколько костей бросили', kind: 'number', onlyWith: 'dice' },
      { path: '.atMax', label: 'сколько костей легло максимумом', kind: 'number', onlyWith: 'dice' },
      { path: '.atMin', label: 'сколько костей легло единицей', kind: 'number', onlyWith: 'dice' },
      { path: '.dice.rolls', label: 'что выпало на каждой кости', kind: 'list', onlyWith: 'dice' },
      { path: '.edited', label: 'да или нет: правили', kind: 'boolean', onlyWith: 'thrower' },
      { path: '.words', label: 'какие слова правок сработали', kind: 'list', onlyWith: 'thrower' },
      { path: '.success', label: 'да или нет: пройден', kind: 'boolean', onlyWith: 'field' },
      { path: '.margin', label: 'степени успеха числом', kind: 'number', onlyWith: 'field' },
      { path: '.degree', label: 'какая ступень успеха', kind: 'text', onlyWith: 'field' },
    ],
    reasons: {},
    breakLines: {},
  },
  check: {
    label: 'Проверка',
    hint: 'Сравнить число или бросок с порогом. Итог — да или нет (или ступень): его читают условия «Если» ниже.',
    slots: [
      { key: 'value', label: 'Что проверяем', kind: 'ref', main: true, required: true, allow: ['expr'] },
      { key: 'versus', label: 'С чем', kind: 'ref', main: true, required: true, allow: ['expr'] },
      {
        key: 'successWhen', label: 'Успех, если', kind: 'choice', fallback: 'atLeast',
        options: ['atLeast', 'notOver', 'over', 'under', 'equals'],
        choice: [['atLeast', 'не меньше порога'], ['notOver', 'не больше порога'],
          ['over', 'строго больше'], ['under', 'строго меньше'], ['equals', 'ровно порог']],
      },
      { key: 'succeedOn', label: 'Всегда успех, если на кости не меньше', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'failOn', label: 'Всегда провал, если на кости не больше', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'failIf', label: 'Всегда провал, если', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'passWith', label: 'Всегда успех с запасом', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'degrees', label: 'Степени успеха', kind: 'degrees' },
    ],
    outputs: [
      { path: '.success', label: 'да или нет: пройдена', kind: 'boolean' },
      { path: '.margin', label: 'на сколько перебил порог', kind: 'number' },
      { path: '.total', label: 'сколько вышло всего', kind: 'number' },
      { path: '.versus', label: 'порог', kind: 'number' },
      { path: '.degree', label: 'какая ступень успеха', kind: 'text', onlyWith: 'ranked' },
      { path: '.natural', label: 'что выпало на костях, без прибавок', kind: 'number', onlyWith: 'rolled' },
      { path: '.atMax', label: 'сколько костей легло максимумом', kind: 'number', onlyWith: 'rolled' },
      { path: '.atMin', label: 'сколько костей легло единицей', kind: 'number', onlyWith: 'rolled' },
      { path: '.dice.rolls', label: 'что выпало на каждой кости', kind: 'list', onlyWith: 'rolled' },
    ],
    reasons: {},
    breakLines: {},
  },
  apply: {
    label: 'Изменение',
    hint: 'Изменить поле листа: например «Цель · Хиты» или «Носитель · Ки». Единственный шаг, который меняет значения.',
    slots: [
      { key: 'target', label: 'Какое поле меняем', kind: 'field', main: true, required: true, allow: ['expr'] },
      {
        key: 'direction', label: 'Как', kind: 'choice', main: true, fallback: 'subtract',
        options: ['add', 'subtract', 'set'],
        choice: [['subtract', 'вычесть'], ['add', 'прибавить'], ['set', 'задать']],
      },
      { key: 'value', label: 'Сколько', kind: 'ref', main: true, required: true, allow: ['expr'] },
    ],
    outputs: [
      { path: '.amount', label: 'сколько применилось', kind: 'number' },
      { path: '.overkill', label: 'сколько не влезло', kind: 'number' },
    ],
    reasons: {},
    breakLines: {},
  },
  each: {
    label: 'Для каждого из списка',
    hint: 'Шаги выше выполняются один раз, шаги ниже — для каждого из списка по очереди: для каждой цели из входа-списка (только у действия кнопкой) или для каждой строки таблицы. Вызовы внутри цикла в подписке тратят её запас ответов — больше 32 подряд не пройдут.',
    slots: [
      { key: 'of', label: 'Из какого списка', kind: 'input', main: true, allow: [] },
      { key: 'rows', label: 'Строки таблицы', kind: 'ref', refersTo: 'table', allow: ['name'] },
      { key: 'as', label: 'Как зовётся строка', kind: 'name', allow: [] },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  branch: {
    label: 'Если',
    hint: 'Шаги внутри выполняются, только если условие верно. Ниже — «иначе, если» и «иначе».',
    slots: [
      { key: 'if', label: 'Условие', kind: 'ref', main: true, required: true, allow: ['expr'] },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  orElse: {
    label: 'Иначе',
    hint: 'Ветка выполняется, если ни одна ветка выше не подошла; с условием — «иначе, если».',
    slots: [
      { key: 'if', label: 'Условие', kind: 'ref', main: true, allow: ['expr', 'empty'] },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  end: {
    label: 'Конец «Если»',
    hint: 'Закрывает блок «Если».',
    slots: [],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  show: {
    label: 'Показать',
    hint: 'Проиграть анимацию у всех за столом: попадание, промах, лечение, снаряд. Листы не меняет. Анимация модуля, если модуль включён, — иначе встроенная.',
    slots: [
      {
        key: 'fx', label: 'Анимация', kind: 'choice', main: true, required: true,
        options: ['hit', 'miss', 'crit', 'heal', 'bolt', 'burst', 'aura', 'spell'],
        choice: [['hit', 'попадание'], ['miss', 'промах'], ['crit', 'крит'], ['heal', 'лечение'], ['bolt', 'снаряд'], ['burst', 'взрыв'], ['aura', 'сияние'], ['spell', 'чары']],
      },
      { key: 'from', label: 'Откуда', kind: 'sheet', allow: ['expr', 'empty'] },
      { key: 'to', label: 'Куда', kind: 'sheet', allow: ['expr', 'empty'] },
      { key: 'own', label: 'Анимация модуля', kind: 'text', allow: ['empty'] },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  stop: {
    label: 'Стоп',
    hint: 'Дальше не идём. В цене и до «Для каждого из» — действие не состоялось, ничего не изменилось; в теле по цели — стоп для этой цели.',
    slots: [
      { key: 'note', label: 'Что сказать в журнал', kind: 'ref', allow: ['expr', 'empty'] },
      {
        key: 'refusal', label: 'Отказ', kind: 'choice', options: ['', 'soft', 'hard'], fallback: '',
        choice: [['', 'по месту: в плате мягкий, в шагах жёсткий'], ['soft', 'мягкий — можно спросить стол'], ['hard', 'жёсткий — без вопросов']],
      },
    ],
    outputs: [],
    reasons: { stop: 'стоп' },
    breakLines: {},
  },
  'roll-add': {
    label: 'Докинуть',
    hint: 'Увидев кости: докинуть ещё к выпавшему и, если нужно, оставить лучшую или худшую. Выпавшее остаётся.',
    slots: [
      { key: 'count', label: 'Сколько костей', kind: 'ref', main: true, required: true, allow: ['expr'] },
      { key: 'sides', label: 'Сколько граней', kind: 'ref', allow: ['expr', 'empty'] },
      {
        key: 'keep', label: 'Оставить', kind: 'choice', options: ['', 'best', 'worst'], fallback: '',
        choice: [['', 'все'], ['best', 'лучшую'], ['worst', 'худшую']],
      },
      {
        key: 'explode', label: 'Максимум', kind: 'flag', fallback: 'false',
        choice: [['false', 'как обычно'], ['true', 'взрывается — во всём наборе']],
      },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  'roll-reroll': {
    label: 'Перебросить',
    hint: 'Увидев кости: перебросить кости, на которых выпало не больше числа, — или одну меньшую кость (с преимуществом это та, что не взята в расчёт), — или весь набор: остаётся тот, где на костях больше. Засчитывается новая грань, остальные кости остаются.',
    slots: [
      {
        key: 'which', label: 'Что перебросить', kind: 'choice', options: ['', 'lowest', 'all'], fallback: '',
        choice: [['', 'кости не выше числа'], ['lowest', 'одну меньшую кость'], ['all', 'весь набор — остаётся больший']],
      },
      { key: 'upTo', label: 'Перебросить, где выпало не больше', kind: 'ref', main: true, required: true, allow: ['expr'], onlyIf: { key: 'which', is: '' }, seed: { expr: '1' } },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  'roll-bump': {
    label: 'Поднять кость',
    hint: 'Увидев кости: прибавить к одной кости — к той, что от прибавки станет успехом (в наборе), иначе к самой низкой. Не выше граней кости.',
    slots: [
      { key: 'value', label: 'На сколько', kind: 'ref', main: true, required: true, allow: ['expr'], seed: { expr: '1' } },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  'roll-plus': {
    label: 'Прибавить',
    hint: 'Увидев кости: прибавить к итогу число или кость. Натуральная кость не меняется, кость видна в журнале.',
    slots: [
      { key: 'value', label: 'Сколько', kind: 'ref', main: true, allow: ['expr', 'empty'], placeholder: 'число' },
      { key: 'die', label: 'Кость', kind: 'ref', allow: ['name', 'expr', 'empty'], refersTo: 'constant' },
      { key: 'count', label: 'Сколько костей', kind: 'ref', allow: ['expr', 'empty'] },
      { key: 'minus', label: 'Вычесть', kind: 'flag' },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  status: {
    label: 'Состояние',
    hint: 'Повесить эффект на лист или снять его.',
    slots: [
      {
        key: 'mode', label: 'Что делаем', kind: 'choice', options: ['apply', 'remove'], main: true, fallback: 'apply',
        choice: [['apply', 'наложить'], ['remove', 'снять']],
      },
      {
        key: 'effect', label: 'Какой эффект', kind: 'ref', main: true, required: true,
        allow: ['name', 'expr', 'empty'], refersTo: 'effect',
      },
      { key: 'to', label: 'На кого', kind: 'sheet', main: true, required: true, allow: ['expr'] },
      { key: 'args', label: 'Что наложенное запомнит', kind: 'args', allow: [] },
      {
        key: 'unbound', label: 'Когда сняли якорь', kind: 'flag', fallback: 'false', onlyIf: { key: 'mode', is: 'apply' },
        choice: [['false', 'спадает вместе с ним'], ['true', 'остаётся']],
      },
      {
        key: 'by', label: 'Снять', kind: 'choice', options: ['effect', 'tag'], fallback: 'effect', onlyIf: { key: 'mode', is: 'remove' },
        choice: [['effect', 'этот эффект'], ['tag', 'все эффекты с меткой']],
      },
      { key: 'where', label: 'Какие снять', kind: 'ref', allow: ['expr', 'empty'], onlyIf: { key: 'mode', is: 'remove' } },
      {
        key: 'one', label: 'Сколько снять', kind: 'flag', fallback: 'false', onlyIf: { key: 'mode', is: 'remove' },
        choice: [['false', 'все'], ['true', 'одно, самое раннее']],
      },
    ],
    outputs: [],
    reasons: {},
    breakLines: {},
  },
  table: {
    label: 'Таблица',
    hint: 'Прочитать строку таблицы по числу или броску: травма, исход, сложность по дистанции.',
    slots: [
      { key: 'table', label: 'Какая таблица', kind: 'ref', main: true, required: true, allow: ['name', 'expr'], refersTo: 'table' },
      { key: 'dice', label: 'Бросить', kind: 'ref', main: true, allow: ['name', 'expr', 'empty'], refersTo: 'constant' },
      { key: 'value', label: 'Или взять число', kind: 'ref', main: true, allow: ['expr', 'empty'] },
      { key: 'column', label: 'Какая колонка', kind: 'ref', allow: ['name', 'empty'] },
    ],
    outputs: [{ path: '', label: 'строка таблицы', kind: 'text' }],
    reasons: {},
    breakLines: {},
  },
  ask: {
    label: 'Спросить',
    hint: 'Остановиться и спросить ведущего или игрока: да или нет. Ответ читают следующие шаги.',
    slots: [
      { key: 'question', label: 'Вопрос', kind: 'text', main: true, required: true, allow: [] },
      { key: 'to', label: 'Кого', kind: 'sheet', main: true, allow: ['expr', 'empty'] },
      { key: 'yes', label: 'Ответ «да» словами', kind: 'text', allow: [] },
      { key: 'no', label: 'Ответ «нет» словами', kind: 'text', allow: [] },
    ],
    outputs: [{ path: '', label: 'да или нет: что ответили', kind: 'boolean' }],
    reasons: {},
    breakLines: {},
  },
  emit: {
    label: 'Вызов',
    hint: 'Вызвать общий эффект из словаря: урон, лечение. Что с ним делать — знает правило приёма.',
    slots: [
      { key: 'effect', label: 'Кого зовём', kind: 'event', main: true, required: true, allow: [] },
      { key: 'args', label: 'Что передаётся', kind: 'args', main: true, allow: [] },
      { key: 'tags', label: 'Метки вызова', kind: 'tags', allow: [] },
    ],
    outputs: [
      { path: '.incoming', label: 'сколько передали', kind: 'number', onlyWith: 'amount' },
      { path: '.amount', label: 'сколько после правок вызова', kind: 'number', onlyWith: 'amount' },
    ],
    reasons: { 'emit-stopped': 'общий эффект оборвался' },
    breakLines: {},
  },
} as const satisfies Record<string, StepWords>);

export type StepType = keyof typeof STEP_WORDS;

export const askOneWords = (): string => tr`на вопрос нужен один ответ`;
export const askRolled = (): string => tr`выпало`;
export const softWords = (): string => tr`цепочка оборвана`;
export const nobodyWords = (): string => tr`цель без листа`;
export const sayYes = (): string => tr`да`;
export const sayNo = (): string => tr`нет`;
export const outcomeYes = (): string => tr`успех`;
export const outcomeNo = (): string => tr`провал`;
export const ASK_YES = NAMES.yes;
export const ASK_NO = NAMES.no;
export const askDesk = (): string => tr`ведущий`;
export const askDeskTitle = (): string => tr`Ведущий`;
export const askWhom = (): string => tr`ведущего`;

export const yesNoPrefix = (): string => tr`да или нет: `;

export const withoutYesNo = (label: string): string => {
  const prefix = yesNoPrefix();
  return label.startsWith(prefix) ? label.slice(prefix.length) : label;
};

export const stepLabel = (type: string): string => (STEP_WORDS as Record<string, StepWords>)[type]?.label ?? type;

export const reasonWordOf = (type: string, reason: string): string | null =>
  (STEP_WORDS as Record<string, StepWords>)[type]?.reasons[reason] ?? null;

export const forcedWords = (die: number, success: boolean): string => tr`на кости ${die} — всегда ${success ? tr`успех` : tr`провал`}`;
