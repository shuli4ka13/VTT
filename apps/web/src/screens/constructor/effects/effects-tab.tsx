import { useWorld } from '../../../store/world.ts';
import { blockOf, blockLabel, NO_BLOCK, launchOf } from '@vtt/engine';
import { Columns } from '../../../ui/layout.tsx';
import { useLookupPane } from '../lookup-panel.tsx';
import { PreviewPanel } from './preview-panel.tsx';
import { EffectEditor } from './effect-editor.tsx';
import { EffectsOverview } from './effects-overview.tsx';
import { TrialAside } from './trial-aside.tsx';
import { useT } from '../../../i18n/author.ts';
import { useEffectView } from '../../../store/effect-view.ts';
import { SunScreen } from './sun/sun-screen.tsx';
import { ViewSwitch } from './sun/view-switch.tsx';
import { MapScreen } from './sun/map/map-screen.tsx';

export function EffectsTab() {
  const t = useT('effects');
  const system = useWorld(s => s.system);
  const activeId = useWorld(s => s.activeEffectId);
  const pick = useWorld(s => s.pick);
  const active = activeId ? system.effects[activeId] : undefined;
  const storedView = useEffectView(s => s.view);
  const lesson = useWorld(s => s.origin.lesson);
  const bubbles = storedView === 'sun' && !lesson;
  const linkMap = storedView === 'map' && !lesson;

  const right = useLookupPane({ head: t('tab.near'), body: <PreviewPanel effectId={activeId} /> });

  if (linkMap) return <Columns main={{ body: <MapScreen /> }} />;
  if (!active || !activeId) return <Columns main={{ body: <EffectsOverview /> }} right={right} />;

  const block = blockOf(system, active);
  const crumbs = (
    <div className="effects-crumbs">
      <button type="button" className="effects-crumbs__back" onClick={() => pick({ activeEffectId: null })}>{t('overview.back')}</button>
      {block && block !== NO_BLOCK ? <><span className="effects-crumbs__sep" aria-hidden>/</span><span className="effects-crumbs__group">{blockLabel(system, block)}</span></> : null}
      <span className="spacer" />
      {lesson || bubbles ? null : <ViewSwitch />}
    </div>
  );

  return (
    <Columns
      main={{
        body: bubbles
          ? <SunScreen key={activeId} id={activeId} />
          : (
            <>
              {crumbs}
              <div className="effect-split">
                <div className="effect-split__main">
                  <EffectEditor key={activeId} id={activeId} effect={active} system={system} />
                </div>
                {launchOf(active).kind === 'manual' ? null : <TrialAside effectId={activeId} />}
              </div>
            </>
          ),
      }}
    />
  );
}
