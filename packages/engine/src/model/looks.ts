import type { Sheet, SheetLook } from '@vtt/schema';
import { tr } from '../words/tongue.ts';

const KEY = /^[a-z][a-z0-9_]*$/u;
const LINK = /^https?:\/\/\S+$/u;

export const LOOKS_MAX = 24;
export const LOOK_LABEL_MAX = 64;
export const LOOK_LINK_MAX = 2048;

const isLink = (value: unknown): boolean => typeof value === 'string' && value.length <= LOOK_LINK_MAX && LINK.test(value);

export function looksProblem(looks: unknown): string | null {
  if (!Array.isArray(looks)) return tr`облики листа — список`;
  if (looks.length > LOOKS_MAX) return tr`обликов у листа не больше ${LOOKS_MAX}`;
  const seen = new Set<string>();
  for (const look of looks) {
    if (!look || typeof look !== 'object' || Array.isArray(look)) return tr`облик — подпись и картинка`;
    const { id, label, token, art, ...rest } = look as Record<string, unknown>;
    if (Object.keys(rest).length) return tr`у облика есть только подпись, токен и арт`;
    if (typeof id !== 'string' || !KEY.test(id) || id.length > LOOK_LABEL_MAX) return tr`у облика нет ключа`;
    if (seen.has(id)) return tr`два облика с одним ключом`;
    seen.add(id);
    if (typeof label !== 'string' || !label.trim() || label.length > LOOK_LABEL_MAX) return tr`у облика нет подписи`;
    if (token === undefined && art === undefined) return tr`облику «${label}» нужна картинка: токен или арт`;
    if (token !== undefined && !isLink(token)) return tr`токен облика «${label}» — не ссылка на картинку`;
    if (art !== undefined && !isLink(art)) return tr`арт облика «${label}» — не ссылка на картинку`;
  }
  return null;
}

export function lookOf(sheet: Pick<Sheet, 'looks' | 'look'>): SheetLook | undefined {
  const looks = sheet.looks ?? [];
  return looks.find(look => look.id === sheet.look) ?? looks[0];
}

export interface Face { label?: string; token?: string; art?: string }

export function faceOf(sheet: Pick<Sheet, 'looks' | 'look'>, shown?: string | null): Face {
  const active = (shown ? sheet.looks?.find(look => look.id === shown) : undefined) ?? lookOf(sheet);
  if (!active) return {};
  const first = sheet.looks![0]!;
  const token = active.token ?? first.token;
  const art = active.art ?? first.art;
  return { label: active.label, ...(token ? { token } : {}), ...(art ? { art } : {}) };
}

export function initialsOf(name: string): string {
  return name.split(/[\s-]+/u).filter(Boolean).slice(0, 2).map(word => word[0]!.toUpperCase()).join('');
}

export function withLooks(sheet: Sheet, looks: SheetLook[], look?: string): Sheet {
  const { looks: _looks, look: _look, ...rest } = sheet;
  void _looks;
  void _look;
  if (!looks.length) return rest;
  const wanted = look ?? lookOf(sheet)?.id;
  const active = looks.some(one => one.id === wanted) ? wanted : undefined;
  const list = looks.map(({ id, label, token, art }) => ({ id, label: label.trim(), ...(token ? { token } : {}), ...(art ? { art } : {}) }));
  return { ...rest, looks: list, ...(active && active !== list[0]!.id ? { look: active } : {}) };
}
