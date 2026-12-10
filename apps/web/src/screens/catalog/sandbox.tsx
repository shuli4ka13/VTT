import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { POINTS, fieldsFor, isDesk, settingValue } from '@vtt/engine';
import type { RoomState, Sheet, System } from '@vtt/schema';
import { Button, Card, CardHead, Chip, Segmented, Verdict } from '../../ui/primitives.tsx';
import { Lottie } from '../../ui/lottie.tsx';
import { useT } from '../../i18n/catalog.ts';
import { getModuleManifest, getModulePage, moduleFileUrl } from '../../api/workshop.ts';
import { SettingRow } from '../play/modules.tsx';
import type { Manifest } from '../../api/modules.ts';
import type { module as schemaModule } from '@vtt/schema';
import { WidgetStrip, moduleWidgets } from '../play/widgets.tsx';
import type { Widget } from '../play/widgets.tsx';
import { findRef, pathUrl } from '../../store/modules.ts';
import type { Active } from '../../store/modules.ts';
import { moduleArtNow, provideModuleArt } from '../../sheet/views/module-art.ts';
import { PREVIEW_POINTS, filesOnlyPoints } from './sandbox-points.ts';
import './sandbox.css';

export { PREVIEW_POINTS, previewedPoints } from './sandbox-points.ts';

interface Asset { path: string; type: string; hash?: string }
interface Loaded { id: string; manifest: Record<string, unknown> }
type Element = Record<string, unknown>;
type Shape = 'phone' | 'desk';

const SAMPLES = [['luck', 4, 6], ['action', 1, 1], ['charges', 2, 5], ['empty', 0, 3]] as const;

const piecesOf = (): string[] => {
  const world = SAMPLE_WORLDS.find(one => one.system.name === 'D&D 5e') ?? SAMPLE_WORLDS[0];
  return (world?.sheets ?? []).slice(0, 4).map(sheet => sheet.name);
};

type Setting = Record<string, unknown>;
type ModuleSetting = schemaModule.ModuleSetting;
type Values = Record<string, string | number | boolean>;

const SAMPLE_FEAR = 5;

const sampleDesk = (): { system: System; desk: Sheet; compendium: RoomState['compendium'] } | null => {
  const world = SAMPLE_WORLDS.find(one => one.system.name === 'Daggerheart') ?? SAMPLE_WORLDS[0];
  if (!world) return null;
  const sheets = world.sheets as unknown as Sheet[];
  const desk = sheets.find(isDesk);
  if (!desk) return null;
  return { system: structuredClone(world.system) as unknown as System, desk: structuredClone(desk), compendium: structuredClone(world.compendium) as unknown as RoomState['compendium'] };
};

const effectiveValues = (settings: Setting[], values: Values): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const setting of settings) {
    const key = String(setting.key);
    const one = settingValue(setting as never, { system: values });
    if (one !== undefined) out[key] = one;
  }
  return out;
};

const sampleWidgets = (actives: Active[]): { room: RoomState; list: Widget[]; gm: string[] } | null => {
  const sample = sampleDesk();
  if (!sample) return null;
  const fields = fieldsFor(sample.system, 'desk');
  const fallback = fields.find(one => one.widget) ?? fields[0];
  if (!fallback) return null;
  const list: Widget[] = [];
  const gm: string[] = [];
  const values: Record<string, unknown> = { ...sample.desk.values };
  for (const [tag, placed] of moduleWidgets(actives)) {
    const base = fields.find(one => one.tag === tag) ?? fallback;
    if (typeof values[base.tag] !== 'number' || values[base.tag] === 0) values[base.tag] = SAMPLE_FEAR;
    const key = `sandbox:${tag}`;
    list.push({ key, sheet: sample.desk, field: { ...base, widget: { at: placed.at, ...(placed.view ? { view: placed.view } : {}) } }, desk: true, at: placed.at });
    if (placed.seen === 'gm') gm.push(key);
  }
  const desk = { ...sample.desk, values } as Sheet;
  const room = { id: 'sandbox', title: '', members: [], system: sample.system, compendium: sample.compendium, sheets: [desk], log: [] } as unknown as RoomState;
  return { room, list: list.map(one => ({ ...one, sheet: desk })), gm };
};

const listOf = (manifest: Record<string, unknown>, point: string): Element[] => {
  const provides = manifest.provides as Record<string, Element[]> | undefined;
  return provides?.[point] ?? [];
};

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

function Picture({ path, url, type }: { path: string; url: string | null; type: string }) {
  if (!url) return <span className="faint sandbox__file">{path}</span>;
  if (type === 'lottie') return <Lottie src={url} loop className="sandbox__file" />;
  if (type.startsWith('audio/')) return <audio className="sandbox__audio" src={url} controls aria-label={path} />;
  return <img className="sandbox__file" src={url} alt="" />;
}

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
  const [values, setValues] = useState<Values>({});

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

  const manifestNow = loaded?.manifest;
  const actives = useMemo((): Active[] => {
    if (!loaded || !manifestNow) return [];
    const settings = (manifestNow.settings as Setting[] | undefined) ?? [];
    return [{ id: loaded.id, version: textOf(manifestNow.version), level: 'room', manifest: manifestNow as unknown as Active['manifest'], values: effectiveValues(settings, values) }];
  }, [loaded, manifestNow, values]);
  const widgets = useMemo(() => sampleWidgets(actives), [actives]);

  useEffect(() => {
    const was = moduleArtNow();
    provideModuleArt({
      icons: ref => {
        const found = findRef(actives, 'counter-icons', ref);
        const full = found ? pathUrl(found, found.element.full) : null;
        const empty = found ? pathUrl(found, found.element.empty) : null;
        const spend = found ? pathUrl(found, found.element.spend) : null;
        return full && empty ? { full, empty, ...(spend ? { spend } : {}) } : null;
      },
      anim: ref => {
        const found = findRef(actives, 'value-animation', ref);
        const src = found ? pathUrl(found, found.element.file) : null;
        const frames = found && Array.isArray(found.element.frames) ? found.element.frames as number[] : null;
        return src && frames ? { src, frames } : null;
      },
    });
    return () => provideModuleArt(was);
  }, [actives]);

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
  const moves = (point: string, list: Element[]): boolean => point === 'dice-skins' || point === 'value-animation'
    || (point === 'token-style' && list.some(element => (POINTS[point]?.files(element) ?? []).some(path => typeOf(path) === 'lottie')));
  const pieces = piecesOf();
  const provided = Object.keys((manifest.provides as Record<string, unknown> | undefined) ?? {});
  const others = provided.filter(point => !(point in PREVIEW_POINTS));
  const filesOf = filesOnlyPoints().filter(point => listOf(manifest, point).length > 0);
  const gmSeen = (widgets?.gm ?? []).length > 0;
  const stripOf = (at: 'top' | 'side') => (widgets && widgets.list.some(one => one.at === at)
    ? <WidgetStrip room={widgets.room} list={widgets.list.filter(one => one.at === at)} at={at} />
    : null);
  const sideStrip = stripOf('side');
  const nameOf = (element: Element, at: number): string => {
    const label = element.label as { ru?: string; en?: string } | undefined;
    return label?.ru || label?.en || `${t('sandbox.fx')} ${at + 1}`;
  };

  return (
    <div className="start__scroll"><div className="start sandbox">
      <div className="sandbox__cols">
        {settings.length || others.length ? (
          <aside className="sandbox__side">
            {settings.length ? (
              <Card>
                <CardHead title={t('sandbox.settings')} />
                <div className="stack stack--tight">
                  {settings.map(setting => {
                    const key = String(setting.key);
                    return (
                      <SettingRow key={key} setting={setting as unknown as ModuleSetting} manifest={manifest as unknown as Manifest}
                        room={widgets?.room} value={values[key]}
                        onChange={next => setValues(was => {
                          const rest = { ...was };
                          delete rest[key];
                          return next === undefined ? rest : { ...rest, [key]: next };
                        })} />
                    );
                  })}
                </div>
                <p className="sandbox__note">{t('sandbox.testOnly')}</p>
              </Card>
            ) : null}
            {others.length ? (
              <div className="sandbox__nopreview">
                <strong>{t('sandbox.noPreview')}</strong>
                <span>{t('sandbox.noPreviewHint')}</span>
                <span>{others.map(point => t(`pointName.${point}`)).join(', ')}</span>
              </div>
            ) : null}
          </aside>
        ) : null}
        <div className="sandbox__main">
          <div className="sandbox__head">
            <h1 className="sandbox__title">{t('sandbox.title')}</h1>
            <Chip>{loaded.id} {textOf(manifest.version)}</Chip>
            <span className="sandbox__shape">
              <Segmented value={shape} onChange={setShape}
                options={[{ key: 'desk', label: t('sandbox.desk') }, { key: 'phone', label: t('sandbox.phone') }]} />
            </span>
          </div>

          <div className={`sandbox__frame sandbox__frame--${shape}`}>
            {stripOf('top')}
            <div className={sideStrip ? 'sandbox__body sandbox__body--side' : 'sandbox__body'}>
              {sideStrip}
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
            </div>
            {gmSeen ? <p className="faint" data-id="sandbox-gm-only">{t('sandbox.gmOnly')}</p> : null}
          </div>

          {counters.map((element, at) => {
            const full = urlOf(textOf(element.full));
            const empty = urlOf(textOf(element.empty));
            return (
              <Card key={String(element.key ?? at)}>
                <CardHead title={t('sandbox.counter')} />
                <div className="sandbox__samples">
                  {SAMPLES.map(([name, on, total]) => (
                    <div key={name} className="sandbox__sample" role="group" aria-label={t('sandbox.counter')}>
                      <div className="sandbox__sample-head"><span>{t(`sandbox.sample.${name}`)}</span><strong>{on}/{total}</strong></div>
                      <div className="sandbox__dots">
                        {Array.from({ length: total }, (_, i) => {
                          const filled = i < on;
                          const src = filled ? full : empty;
                          return src ? <img key={i} className="sandbox__dot" src={src} alt="" /> : <span key={i} className={`sandbox__dot sandbox__dot--blank${filled ? ' sandbox__dot--on' : ''}`} />;
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}

          <Card>
            <div className="sandbox__fxhead">
              <h3 className="sandbox__fxtitle">{t('sandbox.fxTitle')}</h3>
              {fx.length === 0 ? <span className="sandbox__note">{t('sandbox.noFx')}</span> : null}
              {fx.length === 0 ? <span className="sandbox__fxplay"><Button size="sm" disabled>{t('sandbox.play')}</Button></span> : null}
            </div>
            {fx.length ? (
              <div className="sandbox__stack">
                {fx.map((element, at) => (
                  <div key={String(element.key ?? at)} className="inline">
                    <strong>{nameOf(element, at)}</strong>
                    <Button size="sm" onClick={() => { setPlaying(null); setTimeout(() => setPlaying(String(element.key)), 0); }}>{t('sandbox.play')}</Button>
                  </div>
                ))}
              </div>
            ) : null}
          </Card>

          {filesOf.map(point => (
            <Card key={point}>
              <CardHead title={t(`pointName.${point}`)} sub={moves(point, listOf(manifest, point)) ? t('sandbox.atTable') : undefined} />
              {listOf(manifest, point).map((element, at) => (
                <div key={String(element.key ?? at)} className="sandbox__files" data-id={`sandbox-files-${point}`}>
                  {(POINTS[point]?.files(element) ?? []).map(path => <Picture key={path} path={path} url={urlOf(path)} type={typeOf(path)} />)}
                </div>
              ))}
            </Card>
          ))}

          <p className="sandbox__note">{t('sandbox.atTableNote')}</p>
        </div>
      </div>
    </div></div>
  );
}
