import { Injectable, Inject, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { eq, desc } from 'drizzle-orm';
import { DB, CLOCK, IDS } from '../common/tokens.ts';
import type { Db } from '../db/db.ts';
import { worlds, users } from '../db/schema.ts';
import { world as W } from '@vtt/schema';
import type { Compendium, Sheet, World, WorldSummary } from '@vtt/schema';
import { CatalogService, bookProblems } from '../catalog/catalog.service.ts';
import { withLibrary } from '@vtt/engine';
import { say, langNow } from '../common/words.ts';

@Injectable()
export class WorldsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly now: () => string,
    @Inject(IDS) private readonly newId: () => string,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  async publish(ownerId: string, title: string, systemId: string,
    compendiumIds: string[], sheets: Sheet[]): Promise<{ id: string }> {
    await this.catalog.playableSystem(systemId);
    await this.mergeCompendiums(systemId, compendiumIds);
    await this.assertFit(systemId, compendiumIds);
    const parsedSheets = W.sheet.array().safeParse(sheets);
    if (!parsedSheets.success) throw new BadRequestException(say`листы мира не проходят схему`);

    const id = this.newId();
    await this.db.insert(worlds).values({
      id, title, ownerId, systemId,
      compendiumIds: JSON.stringify(compendiumIds),
      sheets: JSON.stringify(parsedSheets.data),
      updatedAt: this.now(),
    });
    return { id };
  }

  async update(ownerId: string, id: string, title: string, systemId: string,
    compendiumIds: string[], sheets: Sheet[]): Promise<{ id: string }> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, id)))[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`мир принадлежит другому автору`);
    await this.catalog.playableSystem(systemId);
    await this.mergeCompendiums(systemId, compendiumIds);
    await this.assertFit(systemId, compendiumIds);
    const parsedSheets = W.sheet.array().safeParse(sheets);
    if (!parsedSheets.success) throw new BadRequestException(say`листы мира не проходят схему`);
    await this.db.update(worlds).set({
      title, systemId,
      compendiumIds: JSON.stringify(compendiumIds),
      sheets: JSON.stringify(parsedSheets.data),
      updatedAt: this.now(),
    }).where(eq(worlds.id, id));
    return { id };
  }

  async edit(ownerId: string, id: string, title: string, compendiumIds: string[]): Promise<{ id: string }> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, id)))[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`мир принадлежит другому автору`);
    await this.mergeCompendiums(row.systemId, compendiumIds);
    const had = JSON.parse(row.compendiumIds) as string[];
    await this.assertFit(row.systemId, compendiumIds.filter(one => !had.includes(one)));
    await this.db.update(worlds).set({
      title,
      compendiumIds: JSON.stringify(compendiumIds),
      updatedAt: this.now(),
    }).where(eq(worlds.id, id));
    return { id };
  }

  async copy(userId: string, id: string, title: string, systemId: string, compendiumIds: string[]): Promise<{ id: string }> {
    const { sheets } = await this.get(id);
    return this.publish(userId, title, systemId, compendiumIds, sheets);
  }

  private readonly fits = new Map<string, { where: string; text: string } | null>();

  async misfits(systemId: string, ids: readonly string[]): Promise<string[]> {
    const rules = await this.catalog.playableSystem(systemId);
    const out: string[] = [];
    for (const id of ids) {
      const book = await this.catalog.playableCompendium(id);
      const key = `${langNow()}|${systemId}|${rules.updatedAt}|${id}|${book.updatedAt}`;
      if (!this.fits.has(key)) {
        if (this.fits.size > 500) this.fits.clear();
        this.fits.set(key, bookProblems(rules.system, book.compendium)[0] ?? null);
      }
      const first = this.fits.get(key);
      if (first) out.push(say`компендиум «${book.title}» к правилам системы не подходит: ${first.where}: ${first.text} — все находки в «Проблемах» компендиума; снять его с мира можно кнопкой «Изменить» в списке миров`);
    }
    return out;
  }

  private async assertFit(systemId: string, ids: readonly string[]): Promise<void> {
    const found = await this.misfits(systemId, ids);
    if (found.length) throw new BadRequestException(found.join('; '));
  }

  async misfitsOf(worldId: string): Promise<string[]> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, worldId)))[0];
    if (!row) throw new NotFoundException(say`мира «${worldId}» на сервере нет`);
    return this.misfits(row.systemId, JSON.parse(row.compendiumIds) as string[]);
  }

  async remove(ownerId: string, id: string): Promise<void> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, id)))[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`мир принадлежит другому автору`);
    await this.db.delete(worlds).where(eq(worlds.id, id));
  }

  async list(viewerId?: string): Promise<WorldSummary[]> {
    const rows = await this.db.select().from(worlds).orderBy(desc(worlds.updatedAt));
    const out: WorldSummary[] = [];

    for (const row of rows) {
      const system = await this.catalog.playableSystem(row.systemId);
      const owner = await this.db.select().from(users).where(eq(users.id, row.ownerId));
      out.push({
        id: row.id,
        title: row.title,
        systemId: row.systemId,
        systemName: system.system.name ?? system.system.id ?? say`без имени`,
        compendiumIds: JSON.parse(row.compendiumIds) as string[],
        compendiumCount: (JSON.parse(row.compendiumIds) as string[]).length,
        authorName: owner[0]?.name ?? say`неизвестен`,
        sheetCount: (JSON.parse(row.sheets) as Sheet[]).length,
        updatedAt: row.updatedAt,
        mine: row.ownerId === viewerId,
      });
    }
    return out;
  }

  async get(id: string): Promise<World> {
    const rows = await this.db.select().from(worlds).where(eq(worlds.id, id));
    const row = rows[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    const system = await this.catalog.playableSystem(row.systemId);
    const compendium = withLibrary(system.system, await this.mergeCompendiums(
      row.systemId, JSON.parse(row.compendiumIds) as string[]));
    return { system: system.system, compendium,
      sheets: JSON.parse(row.sheets) as Sheet[] };
  }

  private async mergeCompendiums(systemId: string, ids: string[]): Promise<Compendium> {
    const merged: Compendium = { records: [] };
    const seen = new Set<string>();
    for (const id of ids) {
      const published = await this.catalog.playableCompendium(id);
      if (published.systemId !== systemId) {
        throw new BadRequestException(say`компендиум «${published.title}» относится к другой системе`);
      }
      for (const record of published.compendium.records ?? []) {
        if (seen.has(record.id)) throw new BadRequestException(
          say`в выбранных компендиумах повторяется id записи «${record.id}»`);
        seen.add(record.id);
        merged.records!.push(record);
      }
    }
    return merged;
  }
}
