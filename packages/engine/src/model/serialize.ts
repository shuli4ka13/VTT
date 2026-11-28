import type { Sheet } from './types.ts';
import { tr } from '../words/tongue.ts';
import { looksProblem } from './looks.ts';

export class SheetShapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetShapeError';
  }
}

const TOP_KEYS = ['id', 'systemId', 'of', 'group', 'name', 'values', 'has', 'effects', 'quiet', 'looks', 'look', 'archive'];

const OPTIONAL_KEYS = ['of', 'group', 'quiet', 'looks', 'look', 'archive'];

const ARCHIVE_WHY = ['removed', 'retyped', 'computed', 'effect'];

const isScalar = (v: unknown) => v === null || ['number', 'boolean', 'string'].includes(typeof v);

const isStored = (v: unknown): boolean => isScalar(v) || (Array.isArray(v) && v.every(item => item !== null && isScalar(item)));

const isPlainObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export function assertSheetShape(sheet: unknown): Sheet {
  if (!sheet || typeof sheet !== 'object' || Array.isArray(sheet)) {
    throw new SheetShapeError(tr`лист должен быть объектом`);
  }

  const s = sheet as Record<string, any>;

  for (const key of Object.keys(s)) {
    if (!TOP_KEYS.includes(key)) {
      throw new SheetShapeError(
        tr`«${key}» не является полем листа; в DTO допустимы только: ${TOP_KEYS.join(', ')}. ` +
        tr`Вычисленные значения в листе не хранятся — их считает движок.`);
    }
  }
  for (const key of TOP_KEYS) {
    if (!(key in s) && !OPTIONAL_KEYS.includes(key)) throw new SheetShapeError(tr`в листе нет обязательного поля «${key}»`);
  }

  for (const key of ['id', 'systemId', 'name']) {
    if (typeof s[key] !== 'string') throw new SheetShapeError(tr`«${key}» должен быть строкой`);
  }

  if (!s.values || typeof s.values !== 'object' || Array.isArray(s.values)) {
    throw new SheetShapeError(tr`«values» должен быть объектом тег → значение`);
  }
  for (const [tag, value] of Object.entries(s.values)) {
    if (!isStored(value)) {
      throw new SheetShapeError(
        tr`значение «${tag}» имеет тип ${typeof value} — хранимое значение обязано быть скаляром. ` +
        tr`Похоже, в лист попало вычисленное или производное значение.`);
    }
  }

  if (!Array.isArray(s.has)) throw new SheetShapeError(tr`«has» должен быть массивом`);
  for (const entry of s.has) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.of !== 'string') {
      throw new SheetShapeError(tr`запись в «has» обязана ссылаться на запись компендиума через «of» — копий записей в листе не держим`);
    }
    for (const [key, value] of Object.entries(entry.values ?? {})) {
      if (!isStored(value)) throw new SheetShapeError(tr`значение «${key}» у «${entry.of}» обязано быть скаляром`);
    }
  }

  if (!Array.isArray(s.effects)) throw new SheetShapeError(tr`«effects» должен быть массивом`);
  for (const entry of s.effects) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new SheetShapeError(tr`запись в «effects» должна быть объектом`);
    }
    if (typeof entry.effectId !== 'string') {
      throw new SheetShapeError(tr`запись в «effects» обязана ссылаться на эффект через «effectId»`);
    }
    for (const [key, value] of Object.entries(entry)) {
      if (key === 'args' && isPlainObject(value) && Object.values(value).every(isStored)) continue;
      if (key === 'bond' && isPlainObject(value) && Object.values(value).every(item => typeof item === 'string')) continue;
      if (!isScalar(value)) throw new SheetShapeError(tr`поле «${key}» записи эффекта обязано быть скаляром`);
    }
  }

  if (s.looks !== undefined) {
    const why = looksProblem(s.looks);
    if (why) throw new SheetShapeError(why);
    if (!s.looks.length) throw new SheetShapeError(tr`пустой список обликов в листе не хранится`);
  }
  if (s.look !== undefined) {
    const at = Array.isArray(s.looks) ? s.looks.findIndex((look: { id: string }) => look.id === s.look) : -1;
    if (at < 0) throw new SheetShapeError(tr`активного облика нет среди обликов листа`);
    if (at === 0) throw new SheetShapeError(tr`первый облик активен сам — в листе он не записывается`);
  }

  if (s.archive !== undefined) {
    if (!Array.isArray(s.archive) || !s.archive.length) throw new SheetShapeError(tr`архив листа — непустой список`);
    for (const entry of s.archive) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.tag !== 'string' || typeof entry.label !== 'string') {
        throw new SheetShapeError(tr`запись архива — поле, его подпись и прежнее значение`);
      }
      if (!isStored(entry.value)) throw new SheetShapeError(tr`в архиве «${entry.label}» лежит не значение поля`);
      if (!ARCHIVE_WHY.includes(entry.why)) throw new SheetShapeError(tr`у записи архива «${entry.label}» нет причины`);
    }
  }

  return s as Sheet;
}

export function serializeSheet(sheet: unknown): string {
  const ok = assertSheetShape(sheet) as Record<string, unknown>;

  const ordered: Record<string, unknown> = {};
  for (const key of TOP_KEYS) {
    if (!(key in ok)) continue;
    ordered[key] = key === 'values' ? sortKeys(ok.values as Record<string, unknown>) : ok[key];
  }
  return JSON.stringify(ordered, null, 2);
}

export function deserializeSheet(json: string): Sheet {
  let parsed: any;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new SheetShapeError(tr`лист не разбирается как JSON: ${(err as Error).message}`);
  }
  assertSheetShape(parsed);
  return {
    id: parsed.id,
    systemId: parsed.systemId,
    ...(typeof parsed.of === 'string' ? { of: parsed.of } : {}),
    ...(typeof parsed.group === 'string' ? { group: parsed.group } : {}),
    name: parsed.name,
    values: sortKeys(parsed.values) as Sheet['values'],
    has: parsed.has.map((e: { values?: object }) => ({ ...e, ...(e.values ? { values: { ...e.values } } : {}) })),
    effects: parsed.effects.map((e: { args?: object; bond?: object }) => ({ ...e, ...(e.args ? { args: { ...e.args } } : {}), ...(e.bond ? { bond: { ...e.bond } } : {}) })),
    ...(Array.isArray(parsed.quiet) && parsed.quiet.length ? { quiet: [...parsed.quiet] } : {}),
    ...(parsed.looks ? { looks: parsed.looks.map((look: object) => ({ ...look })) } : {}),
    ...(parsed.look ? { look: parsed.look } : {}),
    ...(parsed.archive ? { archive: parsed.archive.map((entry: { value: unknown }) => ({ ...entry, ...(Array.isArray(entry.value) ? { value: [...entry.value] } : {}) })) } : {}),
  };
}

function sortKeys(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) out[key] = obj[key];
  return out;
}
