import {
  BadRequestException, ConflictException, ForbiddenException,
  Inject, Injectable, NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, or } from 'drizzle-orm';
import { world as schemas } from '@vtt/schema';
import { lintSystem, lintCompendium, errorsOf, describeWhere, flattenSystem, recordKindOf } from '@vtt/engine';
import type { BookMisfit, Compendium, System } from '@vtt/schema';
import { DB, CLOCK, IDS } from '../common/tokens.ts';
import type { Db } from '../db/db.ts';
import { publishedCompendiums, publishedSystems, systemVersions, users, worlds } from '../db/schema.ts';
import { say, langNow, errorsCount } from '../common/words.ts';

export const NOT_READY = 'not-ready';

export function bookProblems(system: System, compendium: Compendium): { where: string; text: string }[] {
  const lang = langNow();
  const own = new Set((compendium.records ?? []).map(record => record.id));
  return errorsOf(lintCompendium(flattenSystem(system), compendium, lang))
    .filter(problem => problem.where.tab === 'book' && (typeof problem.where.record === 'string' ? own.has(problem.where.record)
      : Boolean(problem.where.effect && compendium.effects?.[problem.where.effect]) || Boolean(problem.where.section === 'tags' && problem.where.key && compendium.tags?.[problem.where.key])))
    .map(problem => ({ where: describeWhere(problem.where, system, compendium, lang), text: problem.text }));
}

@Injectable()
export class CatalogService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly now: () => string,
    @Inject(IDS) private readonly newId: () => string,
  ) {}

  async createSystem(ownerId: string, title: string, data: unknown) {
    const parsed = schemas.system.safeParse(data);
    if (!parsed.success) throw new BadRequestException(say`система не проходит схему`);
    const id = this.newId();
    const updatedAt = this.now();
    await this.db.insert(publishedSystems).values({
      id, title, ownerId, data: JSON.stringify(parsed.data),
      publishedData: null, status: 'draft', updatedAt,
    });
    return { id, updatedAt };
  }

  async saveSystem(ownerId: string, id: string, title: string, data: unknown, since?: string) {
    const parsed = schemas.system.safeParse(data);
    if (!parsed.success) throw new BadRequestException(say`система не проходит схему`);
    const row = await this.ownedSystem(ownerId, id);
    if (since && since !== row.updatedAt) {
      throw new ConflictException(
        say`систему изменили в другом месте — обновите страницу, иначе затрёте ту правку`);
    }
    const updatedAt = this.now();
    await this.db.update(publishedSystems)
      .set({ title, data: JSON.stringify(parsed.data), updatedAt })
      .where(eq(publishedSystems.id, id));
    return { id, updatedAt };
  }

  async publishSystem(ownerId: string, id: string, since?: string) {
    const row = await this.ownedSystem(ownerId, id);
    if (since && since !== row.updatedAt) {
      throw new ConflictException(
        say`систему изменили в другом месте — обновите страницу, иначе затрёте ту правку`);
    }
    const parsed = schemas.system.safeParse(JSON.parse(row.data));
    if (!parsed.success) {
      throw new BadRequestException({
        message: say`сохранённая система не проходит схему — публиковать нельзя`,
        issues: parsed.error.issues.slice(0, 5).map(i => `${i.path.join('.')}: ${i.message}`),
      });
    }
    const problems = errorsOf(lintSystem(flattenSystem(parsed.data as System), undefined, langNow()));
    if (problems.length) {
      throw new BadRequestException({
        code: NOT_READY,
        message: say`система не готова к публикации: ${errorsCount(problems.length)} — смотрите «Проблемы»`,
        issues: problems.slice(0, 5).map(p => `${describeWhere(p.where, parsed.data as System, undefined, langNow())}: ${p.text}`),
      });
    }
    const updatedAt = this.now();
    const last = (await this.versionRows(id))[0];
    const version = last && last.data === row.data ? last.n : (last?.n ?? 0) + 1;
    if (version !== last?.n) await this.db.insert(systemVersions).values({ systemId: id, n: version, data: row.data, at: updatedAt });
    await this.db.update(publishedSystems)
      .set({ publishedData: row.data, status: 'published', updatedAt })
      .where(eq(publishedSystems.id, id));
    return { id, updatedAt, version };
  }

  private versionRows(systemId: string) {
    return this.db.select().from(systemVersions).where(eq(systemVersions.systemId, systemId)).orderBy(desc(systemVersions.n));
  }

  async latestVersion(systemId: string): Promise<number | null> {
    return (await this.versionRows(systemId))[0]?.n ?? null;
  }

  async systemVersion(systemId: string, n: number): Promise<System | null> {
    const row = (await this.db.select().from(systemVersions).where(and(eq(systemVersions.systemId, systemId), eq(systemVersions.n, n))))[0];
    return row ? JSON.parse(row.data) as System : null;
  }

  async removeSystem(ownerId: string, id: string): Promise<void> {
    await this.ownedSystem(ownerId, id);
    const world = (await this.db.select().from(worlds).where(eq(worlds.systemId, id)))[0];
    if (world) throw new ConflictException(say`на системе собран мир «${world.title}» — сначала удалите его`);
    const book = (await this.db.select().from(publishedCompendiums).where(eq(publishedCompendiums.systemId, id)))[0];
    if (book) throw new ConflictException(say`к системе написан компендиум «${book.title}» — сначала удалите его`);
    await this.db.delete(systemVersions).where(eq(systemVersions.systemId, id));
    await this.db.delete(publishedSystems).where(eq(publishedSystems.id, id));
  }

  async removeCompendium(ownerId: string, id: string): Promise<void> {
    await this.ownedCompendium(ownerId, id);
    const world = (await this.db.select().from(worlds))
      .find(row => (JSON.parse(row.compendiumIds) as string[]).includes(id));
    if (world) throw new ConflictException(say`компендиум входит в мир «${world.title}» — сначала удалите его`);
    await this.db.delete(publishedCompendiums).where(eq(publishedCompendiums.id, id));
  }

  async systemFor(id: string, viewerId?: string) {
    const row = (await this.db.select().from(publishedSystems).where(eq(publishedSystems.id, id)))[0];
    if (!row) throw new NotFoundException(say`системы «${id}» нет`);
    return row.ownerId === viewerId ? this.system(id) : this.playableSystem(id);
  }

  async compendiumFor(id: string, viewerId?: string) {
    const row = (await this.db.select().from(publishedCompendiums)
      .where(eq(publishedCompendiums.id, id)))[0];
    if (!row) throw new NotFoundException(say`компендиума «${id}» нет`);
    return row.ownerId === viewerId ? this.compendium(id) : this.playableCompendium(id);
  }

  async playableSystem(id: string): Promise<{ id: string; title: string; updatedAt: string; system: System }> {
    const row = (await this.db.select().from(publishedSystems).where(eq(publishedSystems.id, id)))[0];
    if (!row) throw new NotFoundException(say`системы «${id}» нет`);
    if (!row.publishedData) {
      throw new BadRequestException(say`система «${row.title}» ещё не опубликована`);
    }
    return {
      id: row.id, title: row.title, updatedAt: row.updatedAt,
      system: JSON.parse(row.publishedData) as System,
    };
  }

  private async ownedSystem(ownerId: string, id: string) {
    const row = (await this.db.select().from(publishedSystems).where(eq(publishedSystems.id, id)))[0];
    if (!row) throw new NotFoundException(say`системы «${id}» нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`система принадлежит другому автору`);
    return row;
  }

  async systems(viewerId?: string) {
    const visible = viewerId
      ? or(eq(publishedSystems.status, 'published'), eq(publishedSystems.ownerId, viewerId))
      : eq(publishedSystems.status, 'published');
    const rows = await this.db.select().from(publishedSystems)
      .where(visible).orderBy(desc(publishedSystems.updatedAt));
    const versions = new Map<string, number>();
    for (const one of await this.db.select().from(systemVersions)) versions.set(one.systemId, Math.max(versions.get(one.systemId) ?? 0, one.n));
    return Promise.all(rows.map(async row => {
      const data = JSON.parse(row.data) as System;
      return { id: row.id, title: row.title, systemName: data.name ?? data.id,
        authorName: await this.author(row.ownerId), updatedAt: row.updatedAt,
        status: row.status === 'published' ? 'published' as const : 'draft' as const,
        mine: row.ownerId === viewerId,
        ...(row.ownerId === viewerId && row.publishedData !== null ? { behind: row.data !== row.publishedData } : {}),
        ...(versions.get(row.id) ? { version: versions.get(row.id)! } : {}) };
    }));
  }

  async system(id: string): Promise<{ id: string; title: string; updatedAt: string; system: System; behind?: boolean }> {
    const row = (await this.db.select().from(publishedSystems).where(eq(publishedSystems.id, id)))[0];
    if (!row) throw new NotFoundException(say`системы «${id}» нет`);
    return {
      id: row.id, title: row.title, updatedAt: row.updatedAt,
      system: JSON.parse(row.data) as System,
      ...(row.publishedData !== null ? { behind: row.data !== row.publishedData } : {}),
    };
  }

  async createCompendium(ownerId: string, title: string, systemId: string, data: unknown) {
    const parsed = schemas.compendium.safeParse(data);
    if (!parsed.success) throw new BadRequestException(say`компендиум не проходит схему`);
    const system = await this.system(systemId);
    const unknown = (parsed.data.records ?? [])
      .find(record => !recordKindOf(system.system, record.table));
    if (unknown) throw new BadRequestException(
      say`запись «${unknown.label ?? unknown.id}» не соответствует выбранной системе`);
    const id = this.newId();
    const updatedAt = this.now();
    await this.db.insert(publishedCompendiums).values({
      id, title, ownerId, systemId, data: JSON.stringify(parsed.data),
      publishedData: null, status: 'draft', updatedAt,
    });
    return { id, updatedAt };
  }

  async saveCompendium(ownerId: string, id: string, title: string, data: unknown, since?: string) {
    const parsed = schemas.compendium.safeParse(data);
    if (!parsed.success) throw new BadRequestException(say`компендиум не проходит схему`);
    const row = await this.ownedCompendium(ownerId, id);
    if (since && since !== row.updatedAt) {
      throw new ConflictException(
        say`компендиум изменили в другом месте — обновите страницу, иначе затрёте ту правку`);
    }
    const updatedAt = this.now();
    await this.db.update(publishedCompendiums)
      .set({ title, data: JSON.stringify(parsed.data), updatedAt })
      .where(eq(publishedCompendiums.id, id));
    return { id, updatedAt };
  }

  async publishCompendium(ownerId: string, id: string, since?: string) {
    const row = await this.ownedCompendium(ownerId, id);
    if (since && since !== row.updatedAt) {
      throw new ConflictException(
        say`компендиум изменили в другом месте — обновите страницу, иначе затрёте ту правку`);
    }
    const compendium = JSON.parse(row.data) as Compendium;
    const system = await this.playableSystem(row.systemId);
    const problems = bookProblems(system.system, compendium);
    if (problems.length) {
      throw new BadRequestException({
        code: NOT_READY,
        message: say`компендиум не готов к публикации: ${errorsCount(problems.length)} — ${problems[0]!.text}`,
        issues: problems.slice(0, 5).map(p => `${p.where}: ${p.text}`),
      });
    }
    const updatedAt = this.now();
    await this.db.update(publishedCompendiums)
      .set({ publishedData: row.data, status: 'published', updatedAt })
      .where(eq(publishedCompendiums.id, id));
    return { id, updatedAt };
  }

  async misfitBooks(ownerId: string, systemId: string): Promise<BookMisfit[]> {
    const row = await this.ownedSystem(ownerId, systemId);
    const draft = JSON.parse(row.data) as System;
    const books = await this.db.select().from(publishedCompendiums).where(eq(publishedCompendiums.systemId, systemId));
    const out: BookMisfit[] = [];
    for (const book of books) {
      if (!book.publishedData) continue;
      let problems: ReturnType<typeof bookProblems>;
      try { problems = bookProblems(draft, JSON.parse(book.publishedData) as Compendium); } catch (err) { problems = [{ where: book.title, text: say`проверить не удалось: ${(err as Error).message}` }]; }
      if (!problems.length) continue;
      out.push({ id: book.id, title: book.title, authorName: await this.author(book.ownerId), mine: book.ownerId === ownerId, problems: problems.slice(0, 5) });
    }
    return out;
  }

  async copyCompendium(userId: string, id: string, title: string, systemId: string) {
    const row = (await this.db.select().from(publishedCompendiums).where(eq(publishedCompendiums.id, id)))[0];
    if (!row) throw new NotFoundException(say`компендиума «${id}» нет`);
    const source = row.ownerId === userId ? row.data : row.publishedData;
    if (source === null) throw new BadRequestException(say`компендиум «${row.title}» ещё не опубликован`);
    const target = (await this.db.select().from(publishedSystems).where(eq(publishedSystems.id, systemId)))[0];
    if (!target || (target.ownerId !== userId && target.publishedData === null)) throw new NotFoundException(say`системы «${systemId}» нет`);
    return this.createCompendium(userId, title, systemId, JSON.parse(source));
  }

  async playableCompendium(id: string) {
    const row = (await this.db.select().from(publishedCompendiums)
      .where(eq(publishedCompendiums.id, id)))[0];
    if (!row) throw new NotFoundException(say`компендиума «${id}» нет`);
    if (!row.publishedData) {
      throw new BadRequestException(say`компендиум «${row.title}» ещё не опубликован`);
    }
    return { id: row.id, title: row.title, systemId: row.systemId, updatedAt: row.updatedAt,
      compendium: JSON.parse(row.publishedData) as Compendium };
  }

  private async ownedCompendium(ownerId: string, id: string) {
    const row = (await this.db.select().from(publishedCompendiums)
      .where(eq(publishedCompendiums.id, id)))[0];
    if (!row) throw new NotFoundException(say`компендиума «${id}» нет`);
    if (row.ownerId !== ownerId) throw new ForbiddenException(say`компендиум принадлежит другому автору`);
    return row;
  }

  async compendiums(systemId?: string, viewerId?: string) {
    const visible = viewerId
      ? or(eq(publishedCompendiums.status, 'published'), eq(publishedCompendiums.ownerId, viewerId))
      : eq(publishedCompendiums.status, 'published');
    const rows = systemId
      ? await this.db.select().from(publishedCompendiums)
        .where(and(eq(publishedCompendiums.systemId, systemId), visible))
        .orderBy(desc(publishedCompendiums.updatedAt))
      : await this.db.select().from(publishedCompendiums)
        .where(visible).orderBy(desc(publishedCompendiums.updatedAt));
    return Promise.all(rows.map(async row => {
      const data = JSON.parse(row.data) as Compendium;
      const system = await this.system(row.systemId);
      return { id: row.id, title: row.title, systemId: row.systemId,
        systemName: system.system.name ?? system.system.id,
        authorName: await this.author(row.ownerId),
        itemCount: data.records?.length ?? 0, updatedAt: row.updatedAt,
        status: row.status === 'published' ? 'published' as const : 'draft' as const,
        mine: row.ownerId === viewerId };
    }));
  }

  async compendium(id: string) {
    const row = (await this.db.select().from(publishedCompendiums)
      .where(eq(publishedCompendiums.id, id)))[0];
    if (!row) throw new NotFoundException(say`компендиума «${id}» нет`);
    return { id: row.id, title: row.title, systemId: row.systemId, updatedAt: row.updatedAt,
      compendium: JSON.parse(row.data) as Compendium };
  }

  private async author(ownerId: string) {
    const row = (await this.db.select().from(users).where(eq(users.id, ownerId)))[0];
    return row?.name ?? say`неизвестен`;
  }
}

