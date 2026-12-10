import { useWorld } from '../../../store/world.ts';
import { Columns } from '../../../ui/layout.tsx';
import { useLookupPane } from '../lookup-panel.tsx';
import { useUsage } from '../usage.ts';
import { useProblems, rulesSectionOf } from '../problems.ts';
import { DiceSection } from './dice-section.tsx';
import { RollEditsSection } from './roll-edits-section.tsx';
import { TablesSection } from './tables-section.tsx';
import { RollsSection } from './rolls-section.tsx';
import { TogglesSection } from './toggles-section.tsx';
import { TagsSection } from './tags-section.tsx';
import { CombatSection } from './combat-section.tsx';
import { DeskSection } from './desk-section.tsx';
import { LangsSection } from './langs-section.tsx';
import { rowTables } from '@vtt/engine';
import { t as tg, useT } from '../../../i18n/author.ts'

type SectionKey = 'rolls' | 'tables' | 'tags' | 'combat' | 'desk' | 'toggles' | 'langs';

interface Section {
  key: SectionKey;
  label: string;
  lint?: string;
}

const SECTIONS: Section[] = [
  { key: 'rolls', get label() { return tg('tables:section.rolls'); }, lint: 'roll_edits' },
  { key: 'tables', get label() { return tg('tables:section.tables'); } },
  { key: 'tags', get label() { return tg('tables:section.tags'); } },
  { key: 'combat', get label() { return tg('tables:section.combat'); } },
  { key: 'desk', get label() { return tg('tables:section.desk'); } },
  { key: 'toggles', get label() { return tg('tables:section.toggles'); } },
  { key: 'langs', get label() { return tg('tables:section.langs'); } },
];

export function RulesTab() {
  const system = useWorld(s => s.system);
  const editSystem = useWorld(s => s.editSystem);
  const t = useT('tables');
  const usage = useUsage();
  const problems = useProblems();
  const picked = useWorld(s => s.activeRulesSection);
  const pick = useWorld(s => s.pick);
  const section = (SECTIONS.some(item => item.key === picked) ? picked : 'tables') as SectionKey;
  const setSection = (key: SectionKey) => pick({ activeRulesSection: key });

  const broken = new Set(
    problems.filter(p => p.where.tab === 'rules' && p.where.section).map(p => rulesSectionOf(p.where.section!)),
  );

  const right = useLookupPane();

  return (
    <Columns
      main={{
        body: (
          <div className="rules-tab">
            <div className="sheet-sub">
              <div className="page-tabs" role="tablist" aria-label={t('section.title')}>
                {SECTIONS.map(item => {
                  const bad = (item.lint && broken.has(item.lint)) || broken.has(item.key);
                  const n = item.key === 'tables' ? rowTables(system).length : 0;
                  return (
                    <button key={item.key} type="button" role="tab" aria-selected={item.key === section}
                      className={`page-tabs__tab${item.key === section ? ' page-tabs__tab--on' : ''}`}
                      onClick={() => setSection(item.key)}>
                      {item.label}{n ? <span className="page-tabs__count" aria-hidden="true"> · {n}</span> : null}
                      {bad ? <span className="page-tabs__bad" aria-hidden="true" title={t('section.broken')}>!</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="rules-tab__body">
            {section === 'rolls' ? (
              <div className="rules-cols">
                <DiceSection system={system} editSystem={editSystem} usage={usage} />
                <RollsSection system={system} editSystem={editSystem} />
                <RollEditsSection system={system} editSystem={editSystem} usage={usage} />
              </div>
            ) : null}
            {section === 'tables' ? <TablesSection system={system} editSystem={editSystem} usage={usage} /> : null}
            {section === 'tags' ? <TagsSection system={system} editSystem={editSystem} /> : null}
            {section === 'combat' ? <CombatSection system={system} editSystem={editSystem} /> : null}
            {section === 'desk' ? <DeskSection system={system} editSystem={editSystem} /> : null}
            {section === 'toggles' ? <TogglesSection system={system} editSystem={editSystem} /> : null}
            {section === 'langs' ? <LangsSection system={system} editSystem={editSystem} /> : null}
            </div>
          </div>
        ),
      }}
      {...(right ? { right } : {})}
    />
  );
}
