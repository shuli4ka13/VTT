import { module as M } from '@vtt/schema';
import { Button, Card, Field, Input, NumInput, Select } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import { nextKey } from './manifest.ts';
import type { Setting } from './manifest.ts';
import { settingName } from './point-forms.tsx';

const LIVES = ['sheet', 'desk', 'group'] as const;

const clean = (setting: Setting): Setting => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(setting)) {
    if (value === undefined || value === '' || value === false || (Array.isArray(value) && !value.length)) continue;
    if (key === 'label' && value && typeof value === 'object' && !(value as { ru: string; en: string }).ru && !(value as { ru: string; en: string }).en) continue;
    out[key] = value;
  }
  return out as unknown as Setting;
};

function One({ setting, at, onChange, onRemove }: { setting: Setting; at: number; onChange: (next: Setting) => void; onRemove: () => void }) {
  const t = useT('workshop');
  const set = (patch: Partial<Setting>) => onChange(clean({ ...setting, ...patch }));
  const label = setting.label ?? { ru: '', en: '' };
  const type = setting.type;
  return (
    <Card>
      <div className="workshop__head">
        <strong>{settingName(label.ru || label.en, at, t('setting.untitled'))}</strong>
        <Button size="sm" variant="ghost" onClick={onRemove}>{t('remove')}</Button>
      </div>
      <div className="workshop__pair">
        <Field label={`${t('field.label')} · ${t('lang.ru')}`}>
          <Input value={label.ru} onChange={text => set({ label: { ru: text, en: label.en } })} />
        </Field>
        <Field label={`${t('field.label')} · ${t('lang.en')}`}>
          <Input value={label.en} onChange={text => set({ label: { ru: label.ru, en: text } })} />
        </Field>
      </div>
      <div className="workshop__pair">
        <Field label={t('setting.type')}>
          <Select value={type} onChange={next => onChange(clean({ key: setting.key, type: next, level: setting.level, ...(setting.label ? { label: setting.label } : {}) }))}
            options={M.SETTING_TYPES.map(one => [one, t(`settingType.${one}`)] as const)} />
        </Field>
        <Field label={t('setting.level')}>
          <Select value={setting.level} onChange={next => set({ level: next })}
            options={[['system', t('level.system')], ['room', t('level.room')]] as const} />
        </Field>
      </div>
      <label className="inline workshop__check">
        <input type="checkbox" checked={setting.personal === true} onChange={event => set({ personal: event.target.checked })} />
        <span>{t('setting.personal')}</span>
      </label>
      {type === 'number' ? (
        <div className="workshop__pair">
          <Field label={t('setting.default')}><NumInput value={typeof setting.default === 'number' ? setting.default : 0} onCommit={n => set({ default: n })} /></Field>
          <Field label={t('setting.min')}><NumInput value={setting.min ?? 0} onCommit={n => set({ min: n })} /></Field>
          <Field label={t('setting.max')}><NumInput value={setting.max ?? 0} onCommit={n => set({ max: n })} /></Field>
        </div>
      ) : null}
      {type === 'toggle' ? (
        <label className="inline workshop__check">
          <input type="checkbox" checked={setting.default === true} onChange={event => set({ default: event.target.checked })} />
          <span>{t('setting.defaultOn')}</span>
        </label>
      ) : null}
      {type === 'choice' ? (
        <>
          <Field label={t('setting.options')} hint={t('setting.optionsHint')}>
            <Input value={(setting.options ?? []).join(', ')} onChange={text => set({ options: text.split(',').map(one => one.trim()).filter(Boolean) })} />
          </Field>
          <Field label={t('setting.default')}>
            <Select value={typeof setting.default === 'string' ? setting.default : ''} onChange={next => set({ default: next })}
              options={[['', t('file.none')] as const, ...(setting.options ?? []).map(one => [one, one] as const)]} />
          </Field>
        </>
      ) : null}
      {type === 'color' || type === 'text' ? (
        <Field label={t('setting.default')}>
          <Input value={typeof setting.default === 'string' ? setting.default : ''} onChange={text => set({ default: text })} />
        </Field>
      ) : null}
      {type === 'system-field' ? (
        <Field label={t('setting.lives')}>
          <div className="inline">
            {LIVES.map(one => (
              <label key={one} className="inline workshop__check">
                <input type="checkbox" checked={setting.lives?.includes(one) === true}
                  onChange={event => set({ lives: event.target.checked ? [...(setting.lives ?? []), one] : (setting.lives ?? []).filter(was => was !== one) })} />
                <span>{t(`lives.${one}`)}</span>
              </label>
            ))}
          </div>
        </Field>
      ) : null}
      {type === 'asset' ? (
        <Field label={t('setting.asset')}>
          <Select value={setting.asset ?? 'image/png'} onChange={next => set({ asset: next })}
            options={M.ASSET_TYPES.map(one => [one, t(`assetType.${one}`)] as const)} />
        </Field>
      ) : null}
    </Card>
  );
}

export function SettingsForm({ settings, onChange }: { settings: Setting[]; onChange: (next: Setting[]) => void }) {
  const t = useT('workshop');
  return (
    <div className="workshop__stack">
      {settings.map((setting, at) => (
        <One key={setting.key} setting={setting} at={at}
          onChange={next => onChange(settings.map((was, i) => (i === at ? next : was)))}
          onRemove={() => onChange(settings.filter((_, i) => i !== at))} />
      ))}
      <div>
        <Button size="sm" onClick={() => onChange([...settings, { key: nextKey('s', settings.map(one => one.key)), type: 'toggle', level: 'room' }])}>
          {t('setting.add')}
        </Button>
      </div>
    </div>
  );
}
