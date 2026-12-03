import { Injectable, Inject, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { eq, desc } from 'drizzle-orm';
import { DB, CLOCK, IDS } from '../common/tokens.ts';
import type { Db } from '../db/db.ts';
import { worlds, users } from '../db/schema.ts';
import { world as W } from '@vtt/schema';
import type { Compendium, Sheet, World, WorldSummary } from '@vtt/schema';
import { CatalogService } from '../catalog/catalog.service.ts';
import { withLibrary, migrateSheets } from '@vtt/engine';
import { say } from '../common/words.ts';

@Injectable()
export class WorldsService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly now: () => string,
    @Inject(IDS) private readonly newId: () => string,
    @Inject(CatalogService) private readonly catalog: CatalogService,
  ) {}

  private async under(systemId: string, compendiumIds: string[], sheets: Sheet[], built?: number): Promise<{ sheets: Sheet[]; n: number | null }> {
    const n = await this.catalog.latestVersion(systemId);
    if (built === undefined || n === null || built === n) return { sheets, n };
    if (built > n) throw new BadRequestException(say`у системы нет версии ${built} — листы собраны под правила, которых нет`);
    const was = await this.catalog.systemVersion(systemId, built);
    const next = await this.catalog.systemVersion(systemId, n);
    if (!was || !next) return { sheets, n };
    const book = withLibrary(next, await this.mergeCompendiums(systemId, compendiumIds));
    return { sheets: migrateSheets({ was, next, bookWas: book, bookNext: book, from: built }, sheets).map(one => one.sheet), n };
  }

  async publish(ownerId: string, title: string, systemId: string,
    compendiumIds: string[], sheets: Sheet[], built?: number): Promise<{ id: string }> {
    await this.catalog.playableSystem(systemId);
    await this.mergeCompendiums(systemId, compendiumIds);
    const parsedSheets = W.sheet.array().safeParse(sheets);
    if (!parsedSheets.success) throw new BadRequestException(say`листы мира не проходят схему`);
    const ready = await this.under(systemId, compendiumIds, parsedSheets.data, built);

    const id = this.newId();
    await this.db.insert(worlds).values({
      id, title, ownerId, systemId,
      compendiumIds: JSON.stringify(compendiumIds),
      sheets: JSON.stringify(ready.sheets),
      updatedAt: this.now(),
      systemN: ready.n,
    });
    return { id };
  }

  async update(ownerId: string, id: string, title: string, systemId: string,
    compendiumIds: string[], sheets: Sheet[], built?: number): Promise<{ id: string }> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, id)))[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`мир принадлежит другому автору`);
    await this.catalog.playableSystem(systemId);
    await this.mergeCompendiums(systemId, compendiumIds);
    const parsedSheets = W.sheet.array().safeParse(sheets);
    if (!parsedSheets.success) throw new BadRequestException(say`листы мира не проходят схему`);
    const ready = await this.under(systemId, compendiumIds, parsedSheets.data, built);
    await this.db.update(worlds).set({
      title, systemId,
      compendiumIds: JSON.stringify(compendiumIds),
      sheets: JSON.stringify(ready.sheets),
      updatedAt: this.now(),
      systemN: ready.n,
    }).where(eq(worlds.id, id));
    return { id };
  }

  async edit(ownerId: string, id: string, title: string, compendiumIds: string[]): Promise<{ id: string }> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, id)))[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`мир принадлежит другому автору`);
    await this.mergeCompendiums(row.systemId, compendiumIds);
    await this.db.update(worlds).set({
      title,
      compendiumIds: JSON.stringify(compendiumIds),
      updatedAt: this.now(),
    }).where(eq(worlds.id, id));
    return { id };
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
    return (await this.versioned(id)).world;
  }

  async versioned(id: string): Promise<{ world: World; n: number | null; systemId: string }> {
    const rows = await this.db.select().from(worlds).where(eq(worlds.id, id));
    const row = rows[0];
    if (!row) throw new NotFoundException(say`мира «${id}» на сервере нет`);
    const n = await this.catalog.latestVersion(row.systemId);
    const system = (n !== null ? await this.catalog.systemVersion(row.systemId, n) : null) ?? (await this.catalog.playableSystem(row.systemId)).system;
    const ids = JSON.parse(row.compendiumIds) as string[];
    const compendium = withLibrary(system, await this.mergeCompendiums(row.systemId, ids));
    const kept = JSON.parse(row.sheets) as Sheet[];
    const was = row.systemN !== null && n !== null && row.systemN !== n ? await this.catalog.systemVersion(row.systemId, row.systemN) : null;
    const sheets = was
      ? migrateSheets({ was, next: system, bookWas: compendium, bookNext: compendium, from: row.systemN! }, kept).map(one => one.sheet)
      : kept;
    return { world: { system, compendium, sheets }, n, systemId: row.systemId };
  }

  async latestOf(id: string, systemId: string | null): Promise<number | null> {
    const row = (await this.db.select().from(worlds).where(eq(worlds.id, id)))[0];
    if (!row || (systemId !== null && row.systemId !== systemId)) return null;
    return this.catalog.latestVersion(row.systemId);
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
