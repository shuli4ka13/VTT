import { module } from '@vtt/schema';
import type { ModuleProblem, System } from '@vtt/schema';
import { tr } from '../words/tongue.ts';
import { isBlank } from './blank.ts';
import { columnFamily, TAKES_BOUNDS, viewsFor } from './views.ts';
import type { Problem } from './lint.ts';
import type { Where } from './references.ts';
import { columnsOf } from './tables.ts';

export const { POINTS, prefixOf, splitRef, moduleRef, satisfies, validRange, checkManifest, checkAsset, settingValue, fitsSetting, LIMITS, LEVELS } = module;

export function moduleProblemText(problem: ModuleProblem): string {
  const at = problem.path;
  const detail = problem.detail ?? '';
  switch (problem.code) {
    case 'schema': return tr`манифест: «${at}» заполнено неверно`;
    case 'point': return tr`точки подключения «${detail}» нет — модуль её не может давать`;
    case 'level': return tr`«${at}»: эту точку включают только на уровнях ${detail}, а у модуля их нет`;
    case 'element': return tr`«${at}»: элемент точки заполнен неверно`;
    case 'file': return tr`«${at}»: файла «${detail}» нет в списке файлов модуля`;
    case 'setting': return tr`«${at}»: настройка описана неверно или её нет`;
    case 'prefix': return tr`«${at}»: ключ, который модуль приносит в систему, должен начинаться с «${detail}»`;
    case 'duplicate': return tr`«${at}»: «${detail}» встречается дважды`;
    case 'range': return tr`«${at}»: версия «${detail}» не подходит`;
    case 'size': return tr`файл «${at}» больше предела`;
    case 'sniff': return tr`файл «${at}» по содержимому не того вида, что указан`;
    case 'svg': return tr`картинка «${at}» отклонена: внутри ${detail}`;
    case 'lottie': return tr`анимация «${at}» отклонена: ${detail}`;
    case 'limit': return tr`модуль больше предела`;
  }
}

export function moduleUseProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const seen = new Set<string>();
  for (const use of system.modules ?? []) {
    if (seen.has(use.id)) out.push({ where: { tab: 'rules', section: 'modules' }, level: 'error', text: tr`модуль «${use.id}» включён в системе дважды` });
    seen.add(use.id);
  }
  return out;
}

export function showProblems(system: System, step: { own?: unknown }, where: Where): Problem[] {
  if (isBlank(step.own)) return [];
  const ref = typeof step.own === 'string' ? splitRef(step.own) : null;
  if (!ref) return [{ where, level: 'error', text: tr`анимация модуля «${String(step.own)}»: пишется как «автор/имя:ключ»` }];
  if (!(system.modules ?? []).some(use => use.id === ref.id)) return [{ where, level: 'warn', text: tr`анимация модуля «${step.own as string}»: модуль «${ref.id}» в системе не включён — за столом, где его не включил ведущий, будет встроенная` }];
  return [];
}

export function widgetProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [key, table] of Object.entries(system.tables ?? {})) {
    for (const column of columnsOf(system, table)) {
      if (!column.widget) continue;
      const where = { tab: 'rules' as const, section: 'tables', key };
      const name = column.label || column.key;
      if (table.owner !== 'desk' && table.owner !== 'group') out.push({ where, level: 'error', text: tr`поле «${name}»: над сценой стоят только поля стола или группы` });
      const view = column.widget.view?.kind;
      if (view && !viewsFor(columnFamily(column), column.expr !== undefined).includes(view)) out.push({ where, level: 'error', text: tr`поле «${name}»: вид над сценой не подходит полю` });
      if (view && TAKES_BOUNDS.includes(view) && view !== 'stepper' && column.max === undefined) out.push({ where, level: 'error', text: tr`поле «${name}»: виду над сценой нужен максимум` });
      const icon = iconsProblem(system, column.widget.view, name);
      if (icon) out.push({ where, ...icon });
    }
  }
  return out;
}

export const BUILT_ICONS = ['heart', 'skull', 'star', 'shield', 'drop', 'flame'] as const;

export function iconsProblem(system: System, control: { kind?: string; icons?: string; anim?: string } | undefined, name: string): { level: 'error' | 'warn'; text: string } | null {
  if (control?.kind === 'animated' && !control.anim) return { level: 'error', text: tr`поле «${name}»: «Анимации по значению» нужна анимация модуля «автор/имя:ключ»` };
  if (control?.anim) {
    if (control.kind !== 'animated') return { level: 'error', text: tr`поле «${name}»: анимация модуля бывает только у вида «Анимация по значению»` };
    const ref = splitRef(control.anim);
    if (!ref) return { level: 'error', text: tr`поле «${name}»: анимация «${control.anim}» пишется как «автор/имя:ключ»` };
    if (!(system.modules ?? []).some(use => use.id === ref.id)) return { level: 'warn', text: tr`поле «${name}»: анимация модуля «${ref.id}», а модуль в системе не включён — без него будут точки` };
  }
  const icons = control?.icons;
  if (!icons) return null;
  if (control.kind !== 'pips' && control.kind !== 'charges') return { level: 'error', text: tr`поле «${name}»: иконки бывают только у «Точек» и «Круга зарядов»` };
  if ((BUILT_ICONS as readonly string[]).includes(icons)) return null;
  const ref = splitRef(icons);
  if (!ref) return { level: 'error', text: tr`поле «${name}»: иконок «${icons}» нет — встроенные или «автор/имя:ключ» модуля` };
  if (!(system.modules ?? []).some(use => use.id === ref.id)) return { level: 'warn', text: tr`поле «${name}»: иконки модуля «${ref.id}», а модуль в системе не включён — без него будут кружки` };
  return null;
}
