import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useWorld } from '../store/world.ts';
import { SamplePreview } from '../screens/constructor/sheet-sample.tsx';

const WORLD_KEY = 'vtt.world';

export default function PreviewApp() {
  const [params] = useSearchParams();
  const system = useWorld(s => s.system);
  const who = params.get('as') === 'gm' ? 'gm' : 'player';
  const of = params.get('of') ?? '';
  useEffect(() => {
    const on = (event: StorageEvent): void => {
      if (event.key === null || event.key === WORLD_KEY) void useWorld.persist.rehydrate();
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  return (
    <div className="columns columns--one">
      <div className="column column--main">
        <div className="column__inner">
          <SamplePreview system={system} who={who} of={of} />
        </div>
      </div>
    </div>
  );
}
