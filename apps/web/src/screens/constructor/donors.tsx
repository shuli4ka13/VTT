import { useMemo, useState } from 'react';
import { useWorld } from '../../store/world.ts';
import { bring, undoFresh, useCurrentFresh } from '../../store/fresh.ts';
import { Select, Empty, Fold, Button, SettingRow } from '../../ui/primitives.tsx';
import type { System, Effect } from '@vtt/schema';
import { SAMPLE_SYSTEMS, PIECES, bringPiece, donorOf, takePiece } from '@vtt/engine/samples';
import { bringIn, blockParts, closure, blockLine, launchOf, LAUNCHES, fieldsOf, fieldOf, NO_BLOCK, blockLabel } from '@vtt/engine';
import type { Part } from '@vtt/engine';
import { useT, t as tr, Trans } from '../../i18n/author.ts';
import { partLabel, partWord, PART_ORDER } from './part-label.ts';
import { CoreSetButton } from './core-set.tsx';
import { putBlock } from './block-place.ts';
import { freshKey } from '../play/fresh-key.ts';
import type { Place } from './block-place.ts';
import { defaultDonor, effectStanding, fieldsStanding, ownWords, piecesStanding } from './donor-compare.ts';
import type { Standing } from './donor-compare.ts';

export const DONORS = SAMPLE_SYSTEMS as System[];

export function DonorPalette({ kind }: { kind: 'blocks' | 'effects' }) {
  const t = useT('records');
  const [donorId, setDonorId] = useState<string>(() => {
    const now = useWorld.getState();
    return defaultDonor(now.system, DONORS, now.origin.systemId);
  });
  const donors = donorId === '*' ? DONORS : DONORS.filter(d => d.id === donorId);

  return (
    <div className="stack">
      <FreshNote />
      <div className="donor-from">
        <SettingRow label={t('donors.from')}>
          <Select
            value={donorId}
            options={[['*', t('donors.all')], ...DONORS.map(d => [d.id ?? '', d.name ?? ''] as const)] as never}
            onChange={setDonorId}
          />
        </SettingRow>
        <CoreSetButton />
      </div>
      {donors.map(donor => (
        <div key={donor.id} className="stack stack--tight">
          {donorId === '*' ? <span className="field__label">{donor.name}</span> : null}
          <Pieces donor={donor} />
          <Fold title={kind === 'blocks' ? t('donors.blocks') : t('donors.effects')}>
            {kind === 'blocks' ? <Blocks donor={donor} /> : <Effects donor={donor} />}
          </Fold>
        </div>
      ))}
      {kind === 'blocks' ? <p className="faint">{t('donors.blocksNote')}</p> : null}
    </div>
  );
}

export function findDonorBlock(tag: string): { donor: System; group: string } | null {
  for (const donor of DONORS) {
    const field = fieldOf(donor, tag);
    if (field) return { donor, group: field.group ?? NO_BLOCK };
  }
  return null;
}

function apart(system: System, donor: System, group: string): { donor: System; group: string } {
  const taken = new Set((system.blocks ?? []).map(block => block.key));
  const line = (donor.blocks ?? []).filter(block => blockLine(donor, block.key).includes(group) && taken.has(block.key));
  if (!line.length) return { donor, group };
  const all = new Set([...taken, ...(donor.blocks ?? []).map(block => block.key)]);
  const renamed = new Map<string, string>();
  for (const block of line) {
    const key = freshKey(block.key, all, 'blok');
    all.add(key);
    renamed.set(block.key, key);
  }
  const blocks = (donor.blocks ?? []).map(block => {
    const key = renamed.get(block.key);
    const parent = block.parent !== undefined ? renamed.get(block.parent) : undefined;
    return key || parent ? { ...block, ...(key ? { key } : {}), ...(parent ? { parent } : {}) } : block;
  });
  return { donor: { ...donor, tables: { ...donor.tables }, blocks }, group: renamed.get(group) ?? group };
}

export function copyDonorBlock(from: System, taken: string, place?: Place): void {
  bring(tr('records:donors.blockBrought', { name: blockLabel(from, taken) }), system => {
    const { donor, group } = apart(system, from, taken);
    const out = bringIn(system, donor, blockParts(donor, group));
    if (place) {
      const had = new Set((system.blocks ?? []).map(block => block.key));
      const made = (out.system.blocks ?? []).filter(block => !had.has(block.key));
      const key = made.find(block => block.key === group)?.key ?? made.find(block => !block.parent)?.key;
      if (key) putBlock(out.system, key, place);
    }
    return out;
  });
}

export function blockTake(system: System, donor: System, group: string): { standing: Standing; count: number; brings: string[]; parts: Part[] } {
  const fields = fieldsOf(donor).filter(f => (f.placements ?? []).some(place => blockLine(donor, place.group).includes(group)));
  const parts = closure(donor, blockParts(donor, group));
  const brings = [...new Set(
    parts.filter(part => part.kind === 'field')
      .flatMap(part => (fieldOf(donor, part.key)?.placements ?? []).map(place => blockLine(donor, place.group).at(-1)!)),
  )];
  return { standing: fieldsStanding(system, donor, fields), count: fields.length, brings, parts };
}

export function FreshNote() {
  const t = useT('records');
  const fresh = useCurrentFresh();
  const pick = useWorld(s => s.pick);
  if (!fresh) return null;

  const open = (part: Part) => {
    if (part.kind === 'field') pick({ activeTab: 'sheet', activeFieldTag: part.key, activeGroupName: null });
    if (part.kind === 'effect') pick({ activeTab: 'effects', activeEffectId: part.key });
  };

  return (
    <div className="fresh">
      <div className="fresh__head">
        <span><Trans i18nKey="records:donors.added" values={{ label: fresh.label }} components={{ b: <b /> }} /></span>
        <Button size="sm" variant="ghost" onClick={undoFresh}>{t('donors.undo')}</Button>
      </div>
      <Fold title={t('donors.came')} count={fresh.added.length}>
        <div className="stack stack--tight">
          {PART_ORDER.map(kind => {
            const parts = fresh.added.filter(part => part.kind === kind);
            if (!parts.length) return null;
            return (
              <div key={kind} className="fresh__row">
                <span className="faint">{partWord(kind)}:</span>{' '}
                {parts.map((part, at) => (
                  <span key={part.key}>
                    {part.kind === 'field' || part.kind === 'effect'
                      ? <button type="button" className="linkish" onClick={() => open(part)}>{partLabel(fresh.after, part)}</button>
                      : partLabel(fresh.after, part)}
                    {at < parts.length - 1 ? ', ' : ''}
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </Fold>
    </div>
  );
}

export function Pieces({ donor }: { donor: System }) {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const pieces = useMemo(
    () => PIECES.filter(piece => piece.donor === donor.id && donorOf(piece))
      .map(piece => {
        const brought = bringPiece(system, piece);
        return { piece, added: brought.added, ...piecesStanding(system, donor, brought.added, brought.kept) };
      }),
    [system, donor],
  );
  if (!pieces.length) return null;

  return (
    <div className="stack stack--tight">
    <span className="field__label">{t('donors.sets')}</span>
    <div className="palette palette--rows">
      {pieces.map(({ piece, added, standing, own }) => (
        <button
          key={piece.id}
          type="button"
          className="card card--pick"
          title={piece.hint}
          disabled={!added.length}
          onClick={() => bring(`«${piece.label}»`, current => ({ ...bringPiece(current, piece), system: takePiece(current, piece) }))}
          style={added.length ? undefined : { opacity: 0.5, cursor: 'default' }}
        >
          <span className="card__title">{piece.label}</span>
          <span className="card__sub card__sub--clamp">
            {standing === 'new' ? piece.hint : standing === 'own' && own ? ownWords(partLabel(system, own)) : t('donors.already')}
          </span>
          {added.length ? <span className="donor-take">{t('donors.take')}</span> : null}
        </button>
      ))}
    </div>
    </div>
  );
}

function Blocks({ donor }: { donor: System }) {
  const t = useT('records');
  const system = useWorld(s => s.system);

  const blocks = useMemo(() => {
    const names = new Map<string, number>();
    for (const field of fieldsOf(donor)) {
      const roots = new Set((field.placements ?? []).map(place => blockLine(donor, place.group).at(-1)!));
      for (const key of roots.size ? roots : [NO_BLOCK]) names.set(key, (names.get(key) ?? 0) + 1);
    }
    return [...names];
  }, [donor]);

  return (
    <div className="palette palette--rows">
      {blocks.map(([group, count]) => {
        const { standing, brings } = blockTake(system, donor, group);
        const already = standing !== 'new';

        return (
          <button
            key={group}
            type="button"
            className="card card--pick"
            disabled={already}
            onClick={() => copyDonorBlock(donor, group)}
            style={already ? { opacity: 0.5, cursor: 'default' } : undefined}
          >
            <span className="card__title">{blockLabel(donor, group)}</span>
            <span className="card__sub">
              {standing === 'same' ? t('donors.already') : standing === 'own' ? ownWords(blockLabel(donor, group)) : t('donors.fields', { n: count })}
              {!already && brings.length > 1 ? ` · ${t('donors.moreBlocks', { count: brings.length - 1 })}` : ''}
            </span>
            {already ? null : <span className="donor-take">{t('donors.take')}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Effects({ donor }: { donor: System }) {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const pick = useWorld(s => s.pick);

  const list = Object.entries(donor.effects);
  if (!list.length) return <Empty title={t('donors.noEffects')} />;

  const copy = (id: string, effect: Effect) => {
    bring(`«${effect.label ?? id}»`, current => bringIn(current, donor, [{ kind: 'effect', key: id }]));
    pick({ activeEffectId: id });
  };

  return (
    <div className="palette palette--rows">
      {list.map(([id, effect]) => {
        const standing = effectStanding(system, donor, id);
        const already = standing !== 'new';
        return (
          <button
            key={id}
            type="button"
            className="card card--pick"
            disabled={already}
            onClick={() => copy(id, effect)}
            style={already ? { opacity: 0.5, cursor: 'default' } : undefined}
          >
            <span className="card__title">{effect.label ?? id}</span>
            <span className="card__sub">
              {standing === 'same' ? t('donors.already') : standing === 'own' ? ownWords(effect.label ?? id) : `${effect.group ? blockLabel(donor, effect.group) : t('donors.mechanics')} · ${activationWord(effect)}`}
            </span>
            {already ? null : <span className="donor-take">{t('donors.take')}</span>}
          </button>
        );
      })}
    </div>
  );
}

const activationWord = (effect: Effect) => LAUNCHES[launchOf(effect).kind].label.toLowerCase();
