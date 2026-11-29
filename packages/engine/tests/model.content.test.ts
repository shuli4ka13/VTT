import { describe, it, expect } from 'vitest';
import { contentPiece, knowContent, takePiece, dropPlan, returnPiece, pieceStates } from '../src/model/pieces.ts';
import { lintSystem, errorsOf } from '../src/model/lint.ts';
import type { System } from '../src/model/types.ts';

const pack = contentPiece(
  { id: 'ashwood/burns', version: '1.2.0', description: { ru: 'Ожоги', en: 'Burns' } },
  {
    key: 'burns', label: { ru: 'Ожоги', en: 'Burns' },
    tables: { m_ashwood__burns__heat: { label: 'Жар', key: 'word', rows: [{ value: 'weak', label: 'слабый' }, { value: 'hot', label: 'сильный' }] } },
    effects: {
      m_ashwood__burns__burning: {
        label: 'Горит', activation: 'passive', duration: { kind: 'permanent' },
        params: [{ key: 'heat', label: 'Жар', kind: 'choice', from: 'm_ashwood__burns__heat' }],
      },
    },
  },
);

const base = (): System => ({ id: 'mine', name: 'Моя', effects: {}, tables: {} } as unknown as System);

describe('содержимое модуля встаёт в систему куском набора', () => {
  it('взять: части модуля в системе, система помнит, откуда они; убрать — уходят; вернуть — снова на месте', () => {
    knowContent([pack]);
    const taken = takePiece(base(), pack);
    expect(Object.keys(taken.effects)).toEqual(['m_ashwood__burns__burning']);
    expect(Object.keys(taken.tables ?? {})).toEqual(['m_ashwood__burns__heat']);
    expect(taken.pieces).toEqual([expect.objectContaining({ id: 'ashwood/burns:burns', version: 1_002_001 })]);
    expect(errorsOf(lintSystem(taken))).toEqual([]);
    expect(pieceStates(taken).find(state => state.piece.id === 'ashwood/burns:burns')?.status).toBe('on');

    const plan = dropPlan(taken, 'ashwood/burns:burns');
    expect(plan.removed.map(part => `${part.kind}:${part.key}`).sort()).toEqual(['effect:m_ashwood__burns__burning', 'table:m_ashwood__burns__heat']);
    expect(Object.keys(plan.system.effects)).toEqual([]);
    const back = returnPiece(plan.system, 'ashwood/burns:burns');
    expect(Object.keys(back.effects)).toEqual(['m_ashwood__burns__burning']);
  });

  it('своё одноимённое не перезаписывается', () => {
    knowContent([pack]);
    const mine = base();
    mine.effects.m_ashwood__burns__burning = { label: 'Моё', activation: 'passive', duration: { kind: 'permanent' } } as never;
    expect(takePiece(mine, pack).effects.m_ashwood__burns__burning!.label).toBe('Моё');
  });
});
