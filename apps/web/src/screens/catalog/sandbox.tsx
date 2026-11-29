import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { Button, Card, CardHead, Field, Input, NumInput, Segmented, Select, Verdict } from '../../ui/primitives.tsx';
import { Lottie } from '../../ui/lottie.tsx';
import { useT } from '../../i18n/catalog.ts';
import { getModuleManifest, getModulePage, moduleFileUrl } from '../../api/workshop.ts';
import './sandbox.css';

interface Asset { path: string; type: string; hash?: string }
interface Loaded { id: string; manifest: Record<string, unknown> }
type Element = Record<string, unknown>;
type Shape = 'phone' | 'desk';

const piecesOf = (): string[] => {
  const world = SAMPLE_WORLDS.find(one => one.system.name === 'D&D 5e') ?? SAMPLE_WORLDS[0];
  return (world?.sheets ?? []).slice(0, 4).map(sheet => sheet.name);
};

const listOf = (manifest: Record<string, unknown>, point: string): Element[] => {
  const provides = manifest.provides as Record<string, Element[]> | undefined;
  return provides?.[point] ?? [];
};

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

function FxPlay({ element, urlOf, typeOf, onEnd }: { element: Element; urlOf: (path: string) => string | null; typeOf: (path: string) => string; onEnd: () => void }) {
  const file = textOf(element.file);
  const url = urlOf(file);
  const ms = typeof element.ms === 'number' ? element.ms : 800;
  useEffect(() => {
    const timer = setTimeout(onEnd, ms);
    return () => clearTimeout(timer);
  }, [ms]);
  if (!url) return null;
  return typeOf(file) === 'lottie'
    ? <Lottie src={url} className="sandbox__fx" onFail={onEnd} />
    : <img className={`sandbox__fx sandbox__fx--${textOf(element.kind)}`} src={url} alt="" />;
}

export function Sandbox() {
  const t = useT('catalog');
  const [params] = useSearchParams();
  const id = params.get('module') ?? '';
  const version = params.get('version') ?? '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [shape, setShape] = useState<Shape>('desk');
  const [playing, setPlaying] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string | number | boolean>>({});

  useEffect(() => {
    if (!id) { setTrouble(t('sandbox.noModule')); return; }
    (async () => {
      try {
        const manifest = await getModuleManifest(id, version).catch(async () => {
          const page = await getModulePage(id);
          if (!page.draft) throw new Error(t('sandbox.noModule'));
          return page.draft;
        });
        setLoaded({ id, manifest });
      } catch (err) { setTrouble((err as Error).message); }
    })();
  }, [id, version]);

  if (!loaded) return <div className="start__scroll"><div className="start">{trouble ? <Verdict tone="bad">{trouble}</Verdict> : <span className="faint">{t('loading')}</span>}</div></div>;

  const { manifest } = loaded;
  const assets = (manifest.assets as Asset[] | undefined) ?? [];
  const find = (path: string): Asset | undefined => assets.find(one => one.path === path);
  const urlOf = (path: string): string | null => {
    const hash = find(path)?.hash;
    return hash ? moduleFileUrl(hash) : null;
  };
  const typeOf = (path: string): string => find(path)?.type ?? '';
  const fx = listOf(manifest, 'fx');
  const counters = listOf(manifest, 'counter-icons');
  const settings = (manifest.settings as Element[] | undefined) ?? [];
  const pieces = piecesOf();
  const shown = ['fx', 'counter-icons'];
  const others = Object.keys((manifest.provides as Record<string, unknown> | undefined) ?? {}).filter(point => !shown.includes(point));
  const nameOf = (element: Element, at: number): string => {
    const label = element.label as { ru?: string; en?: string } | undefined;
    return label?.ru || label?.en || `${t('sandbox.fx')} ${at + 1}`;
  };

  return (
    <div className="start__scroll"><div className="start sandbox">
      <div className="sandbox__head">
        <h1 className="start__title">{t('sandbox.title')}</h1>
        <Segmented value={shape} onChange={setShape}
          options={[{ key: 'desk', label: t('sandbox.desk') }, { key: 'phone', label: t('sandbox.phone') }]} />
      </div>
      <p className="faint">{loaded.id} · {textOf(manifest.version)}</p>

      <div className={`sandbox__frame sandbox__frame--${shape}`}>
        <div className="sandbox__stage">
          {pieces.map((name, at) => (
            <div key={name} className="sandbox__piece" data-id={`sandbox-${at}`}>
              <span>{name}</span>
              {at === 0 && playing ? (
                <FxPlay key={playing} element={fx.find(one => one.key === playing) ?? {}} urlOf={urlOf} typeOf={typeOf} onEnd={() => setPlaying(null)} />
              ) : null}
            </div>
          ))}
        </div>
        {counters.map((element, at) => {
          const full = urlOf(textOf(element.full));
          const empty = urlOf(textOf(element.empty));
          return (
            <div key={String(element.key ?? at)} className="sandbox__dots" role="group" aria-label={t('sandbox.counter')}>
              {[1, 1, 1, 0, 0].map((on, i) => {
                const src = on ? full : empty;
                return src ? <img key={i} className="sandbox__dot" src={src} alt="" /> : <span key={i} className={`sandbox__dot sandbox__dot--blank${on ? ' sandbox__dot--on' : ''}`} />;
              })}
            </div>
          );
        })}
      </div>

      {fx.length ? (
        <Card>
          <CardHead title={t('sandbox.fxTitle')} />
          <div className="sandbox__stack">
            {fx.map((element, at) => (
              <div key={String(element.key ?? at)} className="inline">
                <strong>{nameOf(element, at)}</strong>
                <Button size="sm" onClick={() => { setPlaying(null); setTimeout(() => setPlaying(String(element.key)), 0); }}>{t('sandbox.play')}</Button>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {others.length ? (
        <Card>
          <CardHead title={t('sandbox.noPreview')} sub={t('sandbox.noPreviewHint')} />
          <p>{others.map(point => t(`pointName.${point}`)).join(', ')}</p>
        </Card>
      ) : null}

      {settings.length ? (
        <Card>
          <CardHead title={t('sandbox.settings')} />
          {settings.map((setting, at) => {
            const key = String(setting.key);
            const label = (setting.label as { ru?: string; en?: string } | undefined)?.ru || (setting.label as { en?: string } | undefined)?.en || `${t('sandbox.setting')} ${at + 1}`;
            const value = values[key] ?? (setting.default as string | number | boolean | undefined);
            const set = (next: string | number | boolean) => setValues(was => ({ ...was, [key]: next }));
            const type = String(setting.type);
            return (
              <Field key={key} label={label}>
                {type === 'toggle' ? <input type="checkbox" checked={value === true} onChange={event => set(event.target.checked)} />
                  : type === 'number' ? <NumInput value={typeof value === 'number' ? value : 0} onCommit={set} />
                    : type === 'choice' ? (
                      <Select value={textOf(value)} onChange={set}
                        options={((setting.options as (string | { value: string; label: { ru: string; en: string } })[] | undefined) ?? [])
                          .map(one => (typeof one === 'string' ? [one, one] as const : [one.value, one.label.ru || one.label.en] as const))} />
                    ) : <Input value={textOf(value)} onChange={set} />}
              </Field>
            );
          })}
        </Card>
      ) : null}
    </div></div>
  );
}
