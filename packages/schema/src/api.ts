import { z } from 'zod';
import { system, compendium, sheet, sheetLook, archived, storedValue, pictureLink, tableRules, healthWay, moduleUse } from './world.ts';

export { tableRules, healthWay };

export const loginRequest = z.object({
  name: z.string().min(1).max(64),
});

export const session = z.object({
  userId: z.string(),
  name: z.string(),
  token: z.string(),
});

export const savedRef = z.object({ id: z.string(), updatedAt: z.string() });

export const publishSystemRequest = z.object({
  title: z.string().min(1).max(120),
  system,

  since: z.string().optional(),
});

export const publishDraftRequest = z.object({ since: z.string().optional() }).default({});

export const publishState = z.enum(['draft', 'published']);

export const systemSummary = z.object({
  id: z.string(), title: z.string(), systemName: z.string(),
  authorName: z.string(), updatedAt: z.string(),
  status: publishState,
  mine: z.boolean().optional(),
  behind: z.boolean().optional(),
  version: z.number().int().positive().optional(),
});

export const publishedSystem = z.object({
  id: z.string(), title: z.string(), updatedAt: z.string(), system,
  behind: z.boolean().optional(),
  version: z.number().int().positive().optional(),
});

export const publishCompendiumRequest = z.object({
  title: z.string().min(1).max(120),
  systemId: z.string().min(1),
  compendium,

  since: z.string().optional(),
});

export const compendiumSummary = z.object({
  id: z.string(), title: z.string(), systemId: z.string(),
  systemName: z.string(), authorName: z.string(),
  itemCount: z.number().int().nonnegative(), updatedAt: z.string(),
  status: publishState,
  mine: z.boolean().optional(),
});

export const publishedCompendium = z.object({
  id: z.string(), title: z.string(), systemId: z.string(), updatedAt: z.string(), compendium,
});

export const publishRequest = z.object({
  title: z.string().min(1).max(120),
  systemId: z.string().min(1),
  compendiumIds: z.array(z.string().min(1)),
  sheets: z.array(sheet),
  systemN: z.number().int().positive().optional(),
});

export const copyCompendiumRequest = z.object({
  title: z.string().min(1).max(120),
  systemId: z.string().min(1),
});

export const bookMisfit = z.object({
  id: z.string(), title: z.string(), authorName: z.string(), mine: z.boolean(),
  problems: z.array(z.object({ where: z.string(), text: z.string() })),
});

export const copyWorldRequest = z.object({
  title: z.string().min(1).max(120),
  systemId: z.string().min(1),
  compendiumIds: z.array(z.string().min(1)),
});

export const editWorldRequest = z.object({
  title: z.string().min(1).max(120),
  compendiumIds: z.array(z.string().min(1)),
});

export const worldSummary = z.object({
  id: z.string(),
  title: z.string(),
  systemId: z.string(),
  systemName: z.string(),
  compendiumIds: z.array(z.string()),
  compendiumCount: z.number().int().nonnegative(),
  authorName: z.string(),
  sheetCount: z.number().int().nonnegative(),
  updatedAt: z.string(),
  mine: z.boolean().optional(),
});

export const createRoomRequest = z.object({
  worldId: z.string(),
  title: z.string().min(1).max(120),
  solo: z.object({ sheetId: z.string().min(1).optional(), of: z.string().min(1).optional() }).strict()
    .refine(solo => !(solo.sheetId && solo.of), 'лист мира или тип нового листа — что-то одно').optional(),
});

export const worldSheets = z.object({
  sheets: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string().optional() }).strict()),
  kinds: z.array(z.object({ key: z.string(), label: z.string() }).strict()),
}).strict();

export const roomSummary = z.object({
  id: z.string(),
  title: z.string(),
  worldId: z.string(),
  memberCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  gmName: z.string(),
  gm: z.boolean(),
  seat: z.boolean().optional(),
  solo: z.literal(true).optional(),
  behind: z.literal(true).optional(),
});

export const member = z.object({
  userId: z.string(),
  name: z.string(),
  role: z.enum(['gm', 'player']).optional(),
  sheetId: z.string().nullable().optional(),
  editsItems: z.boolean().optional(),
});

export const pendingState = z.object({
  id: z.string(),
  sheetId: z.string(),
  stage: z.enum(['target', 'after', 'done', 'seen', 'moment', 'step', 'cost']),
  question: z.string(),
  options: z.array(z.object({ id: z.string(), label: z.string() })),
  preview: z.array(z.string()),
  one: z.boolean().optional(),
  hidden: z.boolean().optional(),
});

export const answerIntent = z.object({
  roomId: z.string(),
  pendingId: z.string().min(1),
  chosen: z.array(z.string().min(1)),
});

export const cancelIntent = z.object({
  roomId: z.string(),
  pendingId: z.string().min(1),
});

export const clockState = z.object({
  round: z.number().int().nonnegative(),
  order: z.array(z.string()),
  active: z.string().nullable(),
  sec: z.number().nonnegative().optional(),
  scores: z.record(z.string(), z.number()).optional(),
});

export const place = z.object({ x: z.number().int().min(0).max(199), y: z.number().int().min(0).max(199) }).strict();

export const places = z.record(z.string(), place);

const backdropEntry = z.object({
  id: z.string().min(1).max(64).regex(/^[a-z][a-z0-9_]*$/u),
  label: z.string().min(1).max(64),
  art: pictureLink,
  cell: z.number().int().min(8).max(512).optional(),
}).strict();

export const backdrop = z.object({
  list: z.array(backdropEntry).max(24),
  now: z.string().min(1).optional(),
}).strict()
  .refine(one => new Set(one.list.map(entry => entry.id)).size === one.list.length)
  .refine(one => one.now === undefined || one.list.some(entry => entry.id === one.now));

export const backdropSeen = z.object({
  art: pictureLink.optional(),
  cell: z.number().int().min(8).max(512).optional(),
  list: z.array(backdropEntry).max(24).optional(),
  now: z.string().min(1).optional(),
}).strict();

export const lasts = z.union([z.enum(['forever', 'turn']), z.object({ rounds: z.number().int().min(1).max(99) }).strict()]);

export const scene = z.object({
  cast: z.array(z.object({
    sheet: z.string().min(1),
    as: z.enum(['foe', 'npc', 'pc']),
    hidden: z.literal(true).optional(),
    at: z.enum(['left', 'right']).optional(),
    aside: z.literal(true).optional(),
  }).strict()).max(500),
  mode: z.enum(['novel', 'map']).optional(),
}).strict();

export const healthDigest = z.object({
  value: z.number().optional(),
  max: z.number().optional(),
  share: z.number().optional(),
  step: z.object({ key: z.string(), label: z.string(), at: z.number().int() }).optional(),
}).strict();

const cardRoll = z.object({
  kind: z.literal('roll'),
  title: z.string(),
  dice: z.array(z.object({ value: z.number(), was: z.number().optional() })),
  kept: z.number().optional(),
  hits: z.number().optional(),
  edits: z.array(z.string()),
  adds: z.array(z.object({ label: z.string(), value: z.number(), dice: z.array(z.object({ sides: z.number(), value: z.number() })).optional() })),
  bonus: z.object({ label: z.string().optional(), value: z.number() }).optional(),
  total: z.number(),
  parts: z.array(z.object({ label: z.string(), value: z.number() })),
  verdict: z.string().optional(),
  judged: z.object({ threshold: z.number().optional(), success: z.boolean().optional(), margin: z.number().optional(), degree: z.string().optional() }).strict().optional(),
  gone: z.string().optional(),
});
const cardLanded = z.object({ label: z.string(), amount: z.string().optional(), details: z.array(z.string()) });
export const logCard = z.object({
  rows: z.array(z.discriminatedUnion('kind', [
    cardRoll,
    z.object({ kind: z.literal('text'), text: z.string(), outcome: z.literal(true).optional() }),
    z.object({ kind: z.literal('landed'), items: z.array(cardLanded) }),
  ])),
});

export const SESSION_GAP_HOURS = 6;
export const SESSION_FLOOR = 30;

export const logEntry = z.object({
  id: z.string(),
  at: z.string(),
  text: z.string(),
  lines: z.array(z.string()).optional(),
  card: logCard.optional(),
  opens: z.literal(true).optional(),
  hidden: z.boolean().optional(),
  seq: z.number().int().nonnegative().optional(),
  from: z.string().min(1).optional(),
  to: z.string().min(1).optional(),
});

export const logPage = z.object({ log: z.array(logEntry), more: z.boolean() });

export const roomModule = moduleUse.extend({
  level: z.enum(['room', 'personal']),
  by: z.string().min(1).optional(),
});

export const moduleDraftRequest = z.object({ manifest: z.record(z.string(), z.unknown()) }).strict();

export const moduleAssetRequest = z.object({
  path: z.string().min(1).max(200),
  type: z.enum(['lottie', 'image/png', 'image/webp', 'image/svg+xml', 'audio/ogg', 'audio/mpeg']),
  data: z.string().min(1).max(3_000_000),
}).strict();

export const roomState = z.object({
  id: z.string(),
  title: z.string(),
  system,
  compendium,
  sheets: z.array(sheet),
  members: z.array(member),
  log: z.array(logEntry),

  clock: clockState.optional(),
  pending: pendingState.nullable().optional(),
  places: places.optional(),
  rules: tableRules.optional(),
  solo: z.literal(true).optional(),
  scene: scene.optional(),
  backdrop: backdropSeen.optional(),
  health: z.record(z.string(), healthDigest).optional(),
  faces: z.record(z.string(), z.string().min(1)).optional(),
  logMore: z.literal(true).optional(),
  version: z.object({ n: z.number().int().positive().optional(), latest: z.number().int().positive().optional() }).strict().optional(),
  modules: z.array(roomModule).optional(),
});

const sheetList = z.array(z.string().min(1)).min(1).refine(list => new Set(list).size === list.length, 'лист указан дважды');

export const turnIntent = z.object({
  roomId: z.string(),
  op: z.enum(['start', 'next', 'stop', 'scene', 'short-rest', 'long-rest', 'time', 'join', 'leave']),
  order: z.array(z.string().min(1)).optional(),
  who: sheetList.optional(),
  seconds: z.number().positive().optional(),
}).refine(intent => !(intent.order?.length && intent.who), 'либо бросок инициативы, либо порядок руками — не оба')
  .refine(intent => (intent.op !== 'join' && intent.op !== 'leave') || Boolean(intent.who), 'кто вступает или выходит — не указано');

export const actIntent = z.object({
  roomId: z.string(),
  actionId: z.string().min(1),
  fromId: z.string().min(1),
  toIds: z.array(z.string().min(1)),

  claims: z.record(z.string().min(1), z.array(z.string().min(1))).optional(),

  inputs: z.record(z.string().min(1), z.union([z.number(), z.string(), z.record(z.string().min(1), z.union([z.number(), z.string()]))])).optional(),

  hidden: z.boolean().optional(),

  waive: z.boolean().optional(),
});

export const journalEntry = z.object({
  seq: z.number().int().nonnegative(),
  at: z.string(),
  userId: z.string(),
  op: z.string().min(1),
  input: z.unknown(),
  dice: z.array(z.number().int()),
  result: z.lazy(() => roomDelta),
});

export const roomDelta = z.object({
  roomId: z.string(),
  sheets: z.array(sheet),
  log: z.array(logEntry),
  gone: z.array(z.string()).optional(),

  clock: clockState.optional(),
  pending: pendingState.nullable().optional(),
  health: z.record(z.string(), healthDigest).optional(),
  faces: z.record(z.string(), z.string().min(1)).optional(),
  shows: z.array(z.object({ id: z.string().min(1), fx: z.string().min(1), own: z.string().min(1).optional(), from: z.string().nullable(), to: z.array(z.string()), hidden: z.boolean().optional() }).strict()).optional(),
});

const fieldNote = z.object({ tag: z.string(), label: z.string(), was: z.string().optional(), now: z.string().optional() });

export const upgradePlan = z.object({
  from: z.number().int().positive().nullable(),
  to: z.number().int().positive(),
  diff: z.object({ added: z.array(fieldNote), removed: z.array(fieldNote), retyped: z.array(fieldNote), computed: z.array(fieldNote) }),
  sheets: z.array(z.object({ id: z.string(), name: z.string(), archived: z.array(archived), warnings: z.array(z.string()) })),
  problems: z.array(z.string()),
});

export const upgradeRequest = z.object({ to: z.number().int().positive() }).strict();

export const serverMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('room:state'), state: roomState }),
  z.object({ type: z.literal('room:delta'), delta: roomDelta }),
  z.object({ type: z.literal('room:members'), members: z.array(member) }),
  z.object({ type: z.literal('room:places'), roomId: z.string(), places }),
  z.object({ type: z.literal('room:rules'), roomId: z.string(), rules: tableRules }),
  z.object({ type: z.literal('room:scene'), roomId: z.string(), scene: scene.nullable() }),
  z.object({ type: z.literal('room:closed'), roomId: z.string() }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

export const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('room:join'), roomId: z.string(), token: z.string(), lang: z.string().optional() }),
  z.object({ type: z.literal('room:act'), intent: actIntent }),
  z.object({ type: z.literal('room:turn'), intent: turnIntent }),
  z.object({ type: z.literal('room:answer'), intent: answerIntent }),
  z.object({ type: z.literal('room:cancel'), intent: cancelIntent }),
  z.object({ type: z.literal('room:rules'), roomId: z.string(), rules: tableRules }),
  z.object({ type: z.literal('room:scene'), roomId: z.string(), scene: scene.nullable() }),
  z.object({ type: z.literal('room:backdrop'), roomId: z.string(), backdrop }),
  z.object({
    type: z.literal('room:module'), roomId: z.string(), id: moduleUse.shape.id, version: moduleUse.shape.version.nullable(),
    level: z.enum(['room', 'personal']), values: moduleUse.shape.values,
  }),
  z.object({ type: z.literal('sheet:set'), roomId: z.string(), sheetId: z.string(), tag: z.string(), value: storedValue }),
  z.object({ type: z.literal('sheet:shift'), roomId: z.string(), sheetId: z.string(), tag: z.string().min(1), by: z.number().finite() }),

  z.object({ type: z.literal('sheet:create'), roomId: z.string(), name: z.string().min(1).max(64), of: z.string().min(1).optional(), as: z.enum(['foe', 'npc', 'pc']).optional() }),
  z.object({ type: z.literal('sheet:drop'), roomId: z.string(), sheetId: z.string().min(1) }),

  z.object({ type: z.literal('sheet:roll'), roomId: z.string(), sheetId: z.string(), tag: z.string().min(1), hidden: z.boolean().optional(), claims: z.array(z.string().min(1)).optional(), second: z.string().min(1).optional(), versus: z.number().finite().optional() }),

  z.object({ type: z.literal('sheet:claim'), roomId: z.string(), sheetId: z.string().nullable() }),

  z.object({ type: z.literal('member:items'), roomId: z.string(), userId: z.string().min(1), on: z.boolean() }),

  z.object({ type: z.literal('piece:place'), roomId: z.string(), sheetId: z.string().min(1), at: place.nullable() }),

  z.object({
    type: z.literal('sheet:of'),
    roomId: z.string(),
    sheetId: z.string(),
    of: z.string().min(1).nullable(),
  }),

  z.object({
    type: z.literal('sheet:look'),
    roomId: z.string(),
    sheetId: z.string(),
    looks: z.array(sheetLook).max(24),
    look: z.string().min(1).optional(),
  }),

  z.object({ type: z.literal('sheet:archive'), roomId: z.string(), sheetId: z.string(), tag: z.string().min(1) }),

  z.object({
    type: z.literal('sheet:group'),
    roomId: z.string(),
    sheetId: z.string(),
    group: z.string().min(1).nullable(),
  }),

  z.object({
    type: z.literal('sheet:belong'),
    roomId: z.string(),
    sheetId: z.string(),
    list: z.enum(['has', 'effects']),
    id: z.string().min(1),
    on: z.boolean(),
    off: z.boolean().optional(),
    inst: z.string().min(1).optional(),
    add: z.boolean().optional(),
    in: z.string().min(1).nullable().optional(),
    lasts: lasts.optional(),
    pick: z.string().min(1).optional(),
  }),
]);

export type LoginRequest = z.infer<typeof loginRequest>;
export type Session = z.infer<typeof session>;
export type PublishSystemRequest = z.infer<typeof publishSystemRequest>;
export type SystemSummary = z.infer<typeof systemSummary>;
export type PublishedSystem = z.infer<typeof publishedSystem>;
export type PublishCompendiumRequest = z.infer<typeof publishCompendiumRequest>;
export type CompendiumSummary = z.infer<typeof compendiumSummary>;
export type PublishState = z.infer<typeof publishState>;
export type PublishDraftRequest = z.infer<typeof publishDraftRequest>;
export type SavedRef = z.infer<typeof savedRef>;
export type PublishedCompendium = z.infer<typeof publishedCompendium>;
export type PublishRequest = z.infer<typeof publishRequest>;
export type WorldSummary = z.infer<typeof worldSummary>;
export type EditWorldRequest = z.infer<typeof editWorldRequest>;
export type CopyCompendiumRequest = z.infer<typeof copyCompendiumRequest>;
export type BookMisfit = z.infer<typeof bookMisfit>;
export type CopyWorldRequest = z.infer<typeof copyWorldRequest>;
export type CreateRoomRequest = z.infer<typeof createRoomRequest>;
export type WorldSheets = z.infer<typeof worldSheets>;
export type RoomSummary = z.infer<typeof roomSummary>;
export type RoomState = z.infer<typeof roomState>;
export type Member = z.infer<typeof member>;
export type ActIntent = z.infer<typeof actIntent>;
export type ClockState = z.infer<typeof clockState>;
export type PendingState = z.infer<typeof pendingState>;
export type AnswerIntent = z.infer<typeof answerIntent>;
export type CancelIntent = z.infer<typeof cancelIntent>;
export type TurnIntent = z.infer<typeof turnIntent>;
export type RoomDelta = z.infer<typeof roomDelta>;
export type RoomModule = z.infer<typeof roomModule>;
export type ModuleDraftRequest = z.infer<typeof moduleDraftRequest>;
export type ModuleAssetRequest = z.infer<typeof moduleAssetRequest>;
export type LogEntry = z.infer<typeof logEntry>;
export type LogCard = z.infer<typeof logCard>;
export type LogCardRow = LogCard['rows'][number];
export type Place = z.infer<typeof place>;
export type Places = z.infer<typeof places>;
export type TableRules = z.infer<typeof tableRules>;
export type Lasts = z.infer<typeof lasts>;
export type Backdrop = z.infer<typeof backdrop>;
export type BackdropSeen = z.infer<typeof backdropSeen>;
export type JournalEntry = z.infer<typeof journalEntry>;
export type ServerMessage = z.infer<typeof serverMessage>;
export type UpgradePlan = z.infer<typeof upgradePlan>;
export type SceneState = z.infer<typeof scene>;
export type LogPage = z.infer<typeof logPage>;
export type HealthDigest = z.infer<typeof healthDigest>;
export type UpgradeRequest = z.infer<typeof upgradeRequest>;
export type ClientMessage = z.infer<typeof clientMessage>;
