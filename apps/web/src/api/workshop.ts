import { z } from 'zod';
import type { ZodType } from 'zod';
import { t } from '../i18n/index.ts';
import { useLocale } from '../store/locale.ts';
import { ApiError, currentToken, setToken } from './client.ts';

const BASE = '/api';

const said = z.object({ ru: z.string(), en: z.string() }).partial();

export const moduleCard = z.object({
  id: z.string(),
  version: z.string(),
  name: said,
  description: said,
  points: z.array(z.string()),
  levels: z.array(z.string()),
  system: z.object({ id: z.string(), range: z.string() }).optional(),
  author: z.string(),
});

export const mineRow = z.object({
  id: z.string(),
  updatedAt: z.string(),
  name: said.nullable(),
  published: z.array(z.string()),
});

export const versionRow = z.object({ version: z.string(), status: z.string(), at: z.string() });

export const modulePage = z.object({
  id: z.string(),
  author: z.string(),
  versions: z.array(versionRow),
  card: moduleCard.optional(),
  draft: z.record(z.string(), z.unknown()).optional(),
  problems: z.array(z.string()).optional(),
  updatedAt: z.string().optional(),
});

export const savedDraft = z.object({ id: z.string(), updatedAt: z.string(), problems: z.array(z.string()) });

export const storedAsset = z.object({
  path: z.string(),
  type: z.enum(['lottie', 'image/png', 'image/webp', 'image/svg+xml', 'audio/ogg', 'audio/mpeg']),
  size: z.number().optional(),
  hash: z.string().optional(),
});

export type ModuleCard = z.infer<typeof moduleCard>;
export type MineRow = z.infer<typeof mineRow>;
export type ModulePage = z.infer<typeof modulePage>;
export type SavedDraft = z.infer<typeof savedDraft>;
export type StoredAsset = z.infer<typeof storedAsset>;
export type VersionRow = z.infer<typeof versionRow>;

async function send<S extends ZodType>(path: string, schema: S, init?: RequestInit): Promise<z.infer<S>> {
  const token = currentToken();
  const response = await fetch(BASE + path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'accept-language': useLocale.getState().lang,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  }).catch(() => { throw new ApiError(t('app:net.offline'), 0); });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && currentToken() === token) setToken(null);
    const message = typeof body?.message === 'string' ? body.message : t('app:net.failed', { status: response.status });
    throw new ApiError(message, response.status, Array.isArray(body?.issues) ? body.issues : [], typeof body?.code === 'string' ? body.code : null);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(t('app:net.shape'), response.status,
      parsed.error.issues.slice(0, 3).map((issue: { path: PropertyKey[]; message: string }) => `${issue.path.join('.')}: ${issue.message}`));
  }
  return parsed.data;
}

export const myModules = (): Promise<MineRow[]> => send('/modules/mine', mineRow.array());

export const saveModuleDraft = (manifest: Record<string, unknown>): Promise<SavedDraft> =>
  send('/modules', savedDraft, { method: 'PUT', body: JSON.stringify({ manifest }) });

export const getModulePage = (id: string): Promise<ModulePage> => send(`/modules/${id}`, modulePage);

export const getModuleManifest = (id: string, version: string): Promise<Record<string, unknown>> =>
  send(`/modules/${id}/${encodeURIComponent(version)}`, z.record(z.string(), z.unknown()));

export const uploadModuleFile = (id: string, file: { path: string; type: StoredAsset['type']; data: string }): Promise<StoredAsset> =>
  send(`/modules/${id}/assets`, storedAsset, { method: 'POST', body: JSON.stringify(file) });

export const publishModule = (id: string): Promise<ModuleCard> =>
  send(`/modules/${id}/publish`, moduleCard, { method: 'POST', body: '{}' });

export const withdrawModule = (id: string, version: string): Promise<{ ok: boolean }> =>
  send(`/modules/${id}/${encodeURIComponent(version)}`, z.object({ ok: z.boolean() }), { method: 'DELETE' });

export const listModules = (filter: { point?: string; system?: string } = {}): Promise<ModuleCard[]> => {
  const query = new URLSearchParams();
  if (filter.point) query.set('point', filter.point);
  if (filter.system) query.set('system', filter.system);
  const text = query.toString();
  return send(`/modules${text ? `?${text}` : ''}`, moduleCard.array());
};

export const moduleFileUrl = (hash: string): string => `${BASE}/m/${hash}`;
