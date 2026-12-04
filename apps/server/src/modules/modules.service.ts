import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  BadRequestException, ConflictException, ForbiddenException, GoneException, Inject, Injectable, NotFoundException,
} from '@nestjs/common';
import { module as M } from '@vtt/schema';
import type { ModuleAsset, ModuleAssetRequest, ModuleManifest, ModuleUse } from '@vtt/schema';
import { ENGINE_VERSION, moduleProblemText, inTongue } from '@vtt/engine';
import { CLOCK, RAW } from '../common/tokens.ts';
import { say, langNow } from '../common/words.ts';

export interface ModuleCard {
  id: string;
  version: string;
  name: { ru: string; en: string };
  description: { ru: string; en: string };
  points: string[];
  levels: string[];
  system?: { id: string; range: string };
  author: string;
}

interface Row { id: string; owner_id: string; draft: string; updated_at: string }
interface VersionRow { module_id: string; version: string; manifest: string; status: string; at: string }

const order = (a: string, b: string): number => {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i]! < pb[i]! ? -1 : 1;
  return 0;
};

const LIMIT_MODULES = 50;
const LIMIT_FILES = 200;

const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const cardOf = (manifest: ModuleManifest, author: string): ModuleCard => ({
  id: manifest.id, version: manifest.version, name: manifest.name, description: manifest.description,
  points: Object.keys(manifest.provides), levels: manifest.levels, ...(manifest.system ? { system: manifest.system } : {}), author,
});

@Injectable()
export class ModulesService {
  constructor(
    @Inject(RAW) private readonly raw: DatabaseSync,
    @Inject(CLOCK) private readonly now: () => string,
  ) {}

  private row(id: string): Row | null {
    return (this.raw.prepare('SELECT id, owner_id, draft, updated_at FROM modules WHERE id = ?').get(id) as Row | undefined) ?? null;
  }

  private owned(ownerId: string, id: string): Row {
    const row = this.row(id);
    if (!row) throw new NotFoundException(say`модуля «${id}» нет`);
    if (row.owner_id !== ownerId) throw new ForbiddenException(say`модуль «${id}» принадлежит другому автору`);
    return row;
  }

  private authorName(userId: string): string {
    const found = this.raw.prepare('SELECT name FROM users WHERE id = ?').get(userId) as { name: string } | undefined;
    return found?.name ?? '';
  }

  private problems(manifest: unknown): string[] {
    const { problems } = M.checkManifest(manifest, ENGINE_VERSION);
    return inTongue(langNow(), () => problems.map(moduleProblemText));
  }

  saveDraft(ownerId: string, manifest: Record<string, unknown>): { id: string; updatedAt: string; problems: string[] } {
    const id = typeof manifest.id === 'string' ? manifest.id : '';
    if (!M.MODULE_ID.test(id)) throw new BadRequestException(say`у модуля нет имени вида «автор/имя» — латиница, цифры и дефис`);
    const text = JSON.stringify(manifest);
    if (text.length > 1_000_000) throw new BadRequestException(say`манифест модуля слишком большой`);
    const row = this.row(id);
    if (row && row.owner_id !== ownerId) throw new ConflictException(say`имя «${id}» уже занято другим автором`);
    const kept = row ? JSON.parse(row.draft) as { assets?: ModuleAsset[] } : null;
    if (Array.isArray(manifest.assets) && manifest.assets.some(asset => typeof asset !== 'object' || asset === null || Array.isArray(asset))) {
      throw new BadRequestException(say`файлы манифеста записаны неверно`);
    }
    if (!row) {
      const own = this.raw.prepare('SELECT COUNT(*) AS n FROM modules WHERE owner_id = ?').get(ownerId) as { n: number };
      if (own.n >= LIMIT_MODULES) throw new BadRequestException(say`у автора уже ${LIMIT_MODULES} модулей — больше не завести`);
    }
    const assets = (Array.isArray(manifest.assets) ? manifest.assets as ModuleAsset[] : []).map(asset => {
      const { hash: _hash, size: _size, ...declared } = asset;
      const known = kept?.assets?.find(one => one.path === declared.path && one.type === declared.type);
      return known?.hash ? { ...declared, hash: known.hash, size: known.size } : declared;
    });
    const draft = JSON.stringify({ ...manifest, ...(assets.length ? { assets } : {}) });
    const updatedAt = this.now();
    if (row) this.raw.prepare('UPDATE modules SET draft = ?, updated_at = ? WHERE id = ?').run(draft, updatedAt, id);
    else this.raw.prepare('INSERT INTO modules (id, owner_id, draft, updated_at) VALUES (?, ?, ?, ?)').run(id, ownerId, draft, updatedAt);
    return { id, updatedAt, problems: this.problems(JSON.parse(draft)) };
  }

  putAsset(ownerId: string, id: string, asset: ModuleAssetRequest): ModuleAsset {
    const row = this.owned(ownerId, id);
    const bytes = new Uint8Array(Buffer.from(asset.data, 'base64'));
    const entry: ModuleAsset = { path: asset.path, type: asset.type };
    const shape = M.moduleAsset.safeParse(entry);
    if (!shape.success) throw new BadRequestException(say`путь файла «${asset.path}» не годится`);
    const found = M.checkAsset(entry, bytes);
    if (found.length) throw new BadRequestException(inTongue(langNow(), () => found.map(moduleProblemText).join('; ')));
    const draft = JSON.parse(row.draft) as { assets?: ModuleAsset[] };
    const rest = (draft.assets ?? []).filter(one => one.path !== asset.path);
    if (rest.length + 1 > LIMIT_FILES) throw new BadRequestException(say`в модуле уже ${LIMIT_FILES} файлов — больше не загрузить`);
    if (rest.reduce((sum, one) => sum + (one.size ?? 0), 0) + bytes.byteLength > M.LIMITS.module) throw new BadRequestException(say`модуль больше предела`);
    const hash = sha(bytes);
    this.raw.prepare('INSERT OR IGNORE INTO module_assets (hash, type, size, bytes) VALUES (?, ?, ?, ?)').run(hash, asset.type, bytes.byteLength, bytes);
    const kept = { path: asset.path, type: asset.type, size: bytes.byteLength, hash };
    draft.assets = [...rest, kept];
    this.raw.prepare('UPDATE modules SET draft = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(draft), this.now(), id);
    return kept;
  }

  publish(ownerId: string, id: string): ModuleCard {
    const row = this.owned(ownerId, id);
    const draft = JSON.parse(row.draft) as unknown;
    const problems = this.problems(draft);
    if (problems.length) throw new BadRequestException({ message: say`модуль не готов к публикации`, issues: problems.slice(0, 10) });
    const manifest = M.moduleManifest.parse(draft);
    let total = 0;
    for (const asset of manifest.assets ?? []) {
      if (!asset.hash) throw new BadRequestException(say`файл «${asset.path}» не загружен`);
      const stored = this.raw.prepare('SELECT size, type FROM module_assets WHERE hash = ?').get(asset.hash) as { size: number; type: string } | undefined;
      if (!stored || stored.type !== asset.type) throw new BadRequestException(say`файл «${asset.path}» не загружен`);
      total += stored.size;
    }
    if (total > M.LIMITS.module) throw new BadRequestException(say`модуль больше предела`);
    const last = this.versions(id).find(one => one.status === 'published' || one.status === 'withdrawn');
    if (last && order(manifest.version, last.version) <= 0) throw new ConflictException(say`версия «${manifest.version}» не новее опубликованной «${last.version}» — опубликованное не меняют, выпускают новую`);
    this.raw.prepare('INSERT INTO module_versions (module_id, version, manifest, status, at) VALUES (?, ?, ?, ?, ?)')
      .run(id, manifest.version, JSON.stringify(manifest), 'published', this.now());
    return cardOf(manifest, this.authorName(ownerId));
  }

  withdraw(ownerId: string, id: string, version: string): void {
    this.owned(ownerId, id);
    const found = this.raw.prepare('UPDATE module_versions SET status = ? WHERE module_id = ? AND version = ?').run('withdrawn', id, version);
    if (!found.changes) throw new NotFoundException(say`версии «${version}» у модуля «${id}» нет`);
  }

  private versions(id: string): VersionRow[] {
    return (this.raw.prepare('SELECT module_id, version, manifest, status, at FROM module_versions WHERE module_id = ?').all(id) as unknown as VersionRow[])
      .sort((a, b) => order(b.version, a.version));
  }

  catalog(point?: string, system?: string, systemN?: number): ModuleCard[] {
    const rows = this.raw.prepare('SELECT id, owner_id FROM modules ORDER BY id').all() as { id: string; owner_id: string }[];
    const out: ModuleCard[] = [];
    for (const row of rows) {
      const latest = this.versions(row.id).find(one => one.status === 'published');
      if (!latest) continue;
      const manifest = JSON.parse(latest.manifest) as ModuleManifest;
      if (point && !(point in manifest.provides)) continue;
      if (system && manifest.system && (manifest.system.id !== system || !this.inRange(manifest, systemN))) continue;
      out.push(cardOf(manifest, this.authorName(row.owner_id)));
    }
    return out;
  }

  page(id: string, viewer?: string) {
    const row = this.row(id);
    if (!row) throw new NotFoundException(say`модуля «${id}» нет`);
    const versions = this.versions(id).map(one => ({ version: one.version, status: one.status, at: one.at }));
    const mine = viewer === row.owner_id;
    const latest = this.versions(id).find(one => one.status === 'published');
    if (!latest && !mine) throw new NotFoundException(say`модуля «${id}» нет`);
    return {
      id, author: this.authorName(row.owner_id), versions,
      ...(latest ? { card: cardOf(JSON.parse(latest.manifest) as ModuleManifest, this.authorName(row.owner_id)) } : {}),
      ...(mine ? { draft: JSON.parse(row.draft) as unknown, problems: this.problems(JSON.parse(row.draft)), updatedAt: row.updated_at } : {}),
    };
  }

  mine(ownerId: string) {
    const rows = this.raw.prepare('SELECT id, draft, updated_at FROM modules WHERE owner_id = ? ORDER BY updated_at DESC').all(ownerId) as { id: string; draft: string; updated_at: string }[];
    return rows.map(row => ({ id: row.id, updatedAt: row.updated_at, name: (JSON.parse(row.draft) as { name?: unknown }).name ?? null, published: this.versions(row.id).filter(one => one.status === 'published').map(one => one.version) }));
  }

  manifest(id: string, version: string): ModuleManifest {
    const found = this.raw.prepare('SELECT manifest, status FROM module_versions WHERE module_id = ? AND version = ?').get(id, version) as { manifest: string; status: string } | undefined;
    if (!found) throw new NotFoundException(say`версии «${version}» у модуля «${id}» нет`);
    if (found.status !== 'published') throw new GoneException(say`версия «${version}» модуля «${id}» снята`);
    return JSON.parse(found.manifest) as ModuleManifest;
  }

  live(id: string, version: string): ModuleManifest | null {
    try { return this.manifest(id, version); } catch { return null; }
  }

  title(id: string): string {
    const latest = this.versions(id).find(one => one.status === 'published');
    if (!latest) return id;
    const name = (JSON.parse(latest.manifest) as ModuleManifest).name;
    return langNow() === 'ru' ? name.ru : name.en;
  }

  asset(hash: string): { type: string; bytes: Uint8Array } {
    if (!/^[a-f0-9]{64}$/u.test(hash)) throw new NotFoundException(say`файла нет`);
    const found = this.raw.prepare('SELECT type, bytes FROM module_assets WHERE hash = ?').get(hash) as { type: string; bytes: Uint8Array } | undefined;
    if (!found) throw new NotFoundException(say`файла нет`);
    return found;
  }

  private inRange(manifest: ModuleManifest, systemN: number | null | undefined, strict = false): boolean {
    if (!manifest.system) return true;
    if (systemN === null || systemN === undefined) return !strict;
    return M.satisfies(`${systemN}.0.0`, manifest.system.range);
  }

  usable(use: Pick<ModuleUse, 'id' | 'version' | 'values'>, level: 'room' | 'personal', systemId: string | undefined, systemN: number | null, settingsOnly = false): { manifest: ModuleManifest; values: Record<string, string | number | boolean> } {
    const manifest = this.manifest(use.id, use.version);
    if (!manifest.levels.includes(level) && !settingsOnly) throw new BadRequestException(say`модуль «${use.id}» на этом уровне не включают`);
    if (!M.satisfies(ENGINE_VERSION, manifest.core)) throw new BadRequestException(say`модуль «${use.id}» не подходит к этой версии программы`);
    if (manifest.system && (!systemId || manifest.system.id !== systemId || !this.inRange(manifest, systemN, true))) throw new BadRequestException(say`модуль «${use.id}» сделан для другой системы`);
    const values: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(use.values ?? {})) {
      const setting = (manifest.settings ?? []).find(one => one.key === key);
      const allowed = setting && (level === 'room' ? setting.level === 'room' : setting.personal === true);
      const ownFile = setting?.type !== 'asset' || (manifest.assets ?? []).some(file => file.path === value && file.type === setting.asset);
      if (!allowed || !ownFile || !M.fitsSetting(setting, value)) throw new BadRequestException(say`настройка «${key}» модуля «${use.id}» не годится`);
      values[key] = value;
    }
    return { manifest, values };
  }
}
