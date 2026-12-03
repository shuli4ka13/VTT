import { useRef, useState } from 'react';
import { Button, Card, CardHead, Verdict } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import { uploadModuleFile } from '../../api/workshop.ts';
import { pathOfFile, sizeWords, typeOfFile } from './manifest.ts';
import type { Manifest } from './manifest.ts';
import type { StoredAsset } from '../../api/workshop.ts';

const readBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/u, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

export function FilesPanel({ manifest, onUploaded, onRemove, ready }: {
  manifest: Manifest;
  onUploaded: (asset: StoredAsset) => void;
  onRemove: (path: string) => void;
  ready: boolean;
}) {
  const t = useT('workshop');
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string[]>([]);

  const take = async (files: File[]) => {
    setBusy(true);
    const found: string[] = [];
    const taken = (manifest.assets ?? []).map(one => one.path);
    for (const file of files) {
      const type = typeOfFile(file.name);
      if (!type) { found.push(t('file.unknownType', { name: file.name })); continue; }
      const path = pathOfFile(file.name, taken);
      try {
        const asset = await uploadModuleFile(manifest.id, { path, type, data: await readBase64(file) });
        taken.push(asset.path);
        onUploaded(asset);
      } catch (err) {
        found.push(`${file.name}: ${(err as Error).message}`);
      }
    }
    setTrouble(found);
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  const assets = manifest.assets ?? [];
  return (
    <Card>
      <CardHead title={t('files.title')} sub={t('files.sub')} />
      {trouble.map((line, at) => <Verdict key={at} tone="bad">{line}</Verdict>)}
      {assets.length === 0 ? <p className="faint">{t('files.empty')}</p> : (
        <div className="rows-table" role="table">
          {assets.map(asset => (
            <div key={asset.path} role="row" className="workshop__file">
              <span className="workshop__file-name">{asset.path}</span>
              <span className="faint">{t(`assetType.${asset.type}`)}</span>
              <span className="faint">{asset.hash ? sizeWords(asset.size) : t('files.notSent')}</span>
              <Button size="sm" variant="ghost" onClick={() => onRemove(asset.path)}>{t('remove')}</Button>
            </div>
          ))}
        </div>
      )}
      <div className="inline">
        <input ref={input} type="file" multiple hidden data-testid="file-input" disabled={!ready || busy}
          onChange={event => void take([...(event.target.files ?? [])])} />
        <Button disabled={!ready || busy} onClick={() => input.current?.click()}>{busy ? t('files.sending') : t('files.add')}</Button>
        {ready ? null : <span className="faint">{t('files.saveFirst')}</span>}
      </div>
    </Card>
  );
}
