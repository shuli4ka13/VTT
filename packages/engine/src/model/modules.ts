import { module } from '@vtt/schema';
import type { ModuleProblem, System } from '@vtt/schema';
import { tr } from '../words/tongue.ts';
import { isBlank } from './blank.ts';
import type { Problem } from './lint.ts';
import type { Where } from './references.ts';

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
