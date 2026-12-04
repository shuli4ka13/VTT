import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useWorld, emptySystem } from '../../store/world.ts';
import { markClean } from '../../store/autosave.ts';
import { listSystems } from '../../api/client.ts';
import { loadCarry, makeCopy } from '../author/start.tsx';
import { Button, Verdict } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';

export function ViewingStrip() {
  const t = useT('author');
  const navigate = useNavigate();
  const viewing = useWorld(s => s.viewing);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  if (!viewing) return null;

  const copy = async () => {
    setBusy(true);
    setTrouble(null);
    try {
      const taken = await listSystems().then(list => list.map(item => item.title)).catch(() => []);
      const carry = await loadCarry(viewing.id, taken);
      await makeCopy(carry.title, carry.system, carry);
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const close = () => {
    useWorld.getState().replaceWorld({ system: emptySystem(), compendium: { records: [] }, sheets: [] });
    useWorld.setState({ origin: { mode: 'system' } });
    markClean();
    navigate('/author/start');
  };

  return (
    <Verdict
      tone="warn"
      action={
        <span className="inline inline--tight">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void copy()}>{busy ? t('view.copying') : t('view.copy')}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={close}>{t('view.close')}</Button>
        </span>
      }
    >
      {t('view.strip', { title: viewing.title })}{trouble ? ` — ${trouble}` : ''}
    </Verdict>
  );
}
