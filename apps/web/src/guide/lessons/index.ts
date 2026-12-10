import type { Lesson } from '../types.ts';
import type { WorkMode } from '../../store/world.ts';
import { offered } from '../lazy.ts';
import { firstSystem } from './first-system.ts';
import { tables } from './tables.ts';
import { links } from './links.ts';
import { items } from './items.ts';
import { tags } from './tags.ts';
import { spells } from './spells.ts';
import { templates } from './templates.ts';
import { combat } from './combat.ts';
import { ready } from './ready.ts';
import { bookEffects } from './book-effects.ts';

export const LESSONS: Lesson[] = [firstSystem, tables, links, items, tags, spells, templates, combat, ready, bookEffects];

export const lessonOf = (id: string | null | undefined): Lesson | undefined => LESSONS.find(lesson => lesson.id === id);

export const modeOf = (lesson: Lesson): WorkMode => lesson.mode ?? 'system';

export const lessonsNow = (mode: WorkMode = 'system'): Lesson[] => LESSONS.filter(lesson => offered(lesson) && modeOf(lesson) === mode);
