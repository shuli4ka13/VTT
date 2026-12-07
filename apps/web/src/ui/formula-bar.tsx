import { useEffect, useState } from 'react';
import { useFormulaBar } from '../store/formula-bar.ts';
import type { BarApi } from '../store/formula-bar.ts';
import { FormulaChips } from './formula-chips.tsx';
import { useLookup } from '../store/lookup.ts';
import { Button } from './primitives.tsx';
import { useT } from '../i18n/index.ts';
import { choiceMiss } from './formula-values.ts';
import { tablesOf } from './formula-words.ts';

export function FormulaBar() {
  const t = useT('ui');
  const target = useFormulaBar(s => s.target);
  const write = useFormulaBar(s => s.write);
  const commit = useFormulaBar(s => s.commit);
  const cancel = useFormulaBar(s => s.cancel);
  const host = useFormulaBar(s => s.host);
  useEffect(() => host(), [host]);
  const [refused, setRefused] = useState(false);
  const done = () => {
    const now = useFormulaBar.getState().target;
    if (now && choiceMiss(now.system, now.final ?? now.value, tablesOf(now.extraNames))) { setRefused(true); return; }
    setRefused(false);
    commit();
  };
  if (!target) return null;

  const api: BarApi = { write, dismiss: useFormulaBar.getState().dismiss };

  return (
    <div className="formula-bar" role="region" aria-label={t('formulaBar.region')}>
      <span className="formula-bar__fx" aria-hidden>ƒ</span>
      <span className="formula-bar__where" title={target.where}>{target.where}</span>
      <FormulaChips
        key={target.id}
        value={target.value}
        system={target.system}
        {...(target.table ? { table: target.table } : {})}
        {...(target.names ? { names: target.names } : {})}
        {...(target.extraNames ? { extraNames: target.extraNames } : {})}
        {...(target.badges ? { badges: target.badges } : {})}
        {...(target.sheets ? { sheets: target.sheets } : {})}
        {...(target.whole ? { whole: true } : {})}
        placeholder={target.placeholder ?? t('formulaBar.placeholder')}
        calculator
        autoFocus
        strict={refused}
        extraOptions={(target.options ?? []).map(option => ({
          group: option.group,
          label: option.label,
          ...(option.name ? { name: option.name } : {}),
          onPick: (insert: (piece: string) => string) => option.onPick(insert, api),
        }))}
        onChange={text => { setRefused(false); write(text); }}
        onFinal={text => useFormulaBar.getState().settleAs(text)}
        onChipPick={(name, label) => useLookup.getState().show({ name, label, where: target.where, ...(target.table ? { table: target.table } : {}), ...(target.meanings?.has(name) ? { meaning: target.meanings.get(name)! } : {}) })}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); done(); }
          if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        }}
      />
      <span data-guide="formula-done"><Button size="sm" variant="ghost" onClick={done}>{t('formulaBar.done')}</Button></span>
    </div>
  );
}
