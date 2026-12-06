import { useState } from 'react';
import { NavLink } from 'react-router';
import { useWorld } from '../../store/world.ts';
import { useSession } from '../../store/session.ts';
import { useAutosave, rememberVersion, settle, saveLabel, knownVersion } from '../../store/autosave.ts';
import { Button, Input } from '../../ui/primitives.tsx';
import { ApiError, publishCompendium } from '../../api/client.ts';
import { useT } from '../../i18n/author.ts';
import { UndoButtons, useUndoKeys } from '../constructor/undo-buttons.tsx';
import { GuideButton } from '../../guide/guide-card.tsx';

export function BookBar() {
  const t = useT('book');
  const origin = useWorld(s => s.origin);
  const setOrigin = useWorld(s => s.setOrigin);
  const name = useSession(s => s.name);
  const saving = useAutosave(s => s.state);
  useUndoKeys();

  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  const publish = async () => {
    if (!origin.compendiumId) return;
    if (!await settle()) {
      setNote({ text: t('bar.notPublished'), bad: true });
      return;
    }
    try {
      const saved = await publishCompendium(origin.compendiumId, knownVersion().compendium);
      rememberVersion({ compendium: saved.updatedAt });
      setNote({ text: t('bar.published'), bad: false });
    } catch (err) {
      const issues = err instanceof ApiError && err.issues.length ? ` (${err.issues[0]})` : '';
      setNote({ text: (err as Error).message + issues, bad: true });
    }
  };

  const saved = saveLabel(saving, origin.compendiumId ? t('bar.idle') : t('bar.notCreated'));
  const details = saving.kind === 'failed' && saving.issues.length ? saving.issues.join('\n') : undefined;

  return <div className="worldbar worldbar--book">
    <div className="appbar__id">
      <div className="worldbar__name worldbar__name--quiet" aria-label={t('bar.title')}>
        <Input value={origin.compendiumTitle ?? ''}
          onChange={next => setOrigin({ compendiumTitle: next })} />
      </div>
      <div className="appbar__sub">
        <span className="worldbar__state">{t('bar.forSystem', { name: origin.systemTitle ?? '—' })}</span>
        <span className={`worldbar__state${saving.kind === 'failed' ? ' field__error' : ''}`} title={details}>{saved}</span>
        <UndoButtons />
      </div>
    </div>

    <span className="spacer" />

    {note ? <span className={`worldbar__note ${note.bad ? 'field__error' : 'muted'}`}>{note.text}</span> : null}
    <span className="muted">{name}</span>
    <GuideButton mode="compendium" />
    <NavLink className="btn btn--sm" to="/book/start">{t('bar.change')}</NavLink>
    <Button size="sm" variant="primary" onClick={() => void publish()}
      disabled={!origin.compendiumId}>{t('bar.publish')}</Button>
  </div>;
}
