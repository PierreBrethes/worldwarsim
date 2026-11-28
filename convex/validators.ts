import { v } from 'convex/values';
import { RESEARCH_CARDS } from '../src/domain/ids';
import { FIRST_STEPS } from '../src/domain/first-steps';

/**
 * The argument validators shared by the schema and the functions. They were duplicated —
 * one copy in `schema.ts`, another in each module that takes the value as an argument — and
 * a duplicated union is a union that drifts: adding a role in one place and forgetting the
 * other yields a row the schema accepts and no mutation can write, or the reverse.
 *
 * These mirror the id types of `src/domain/ids.ts`. That file stays the source for
 * TypeScript; this one is what Convex checks at runtime.
 */

export const UNIT_ROLE = v.union(
  v.literal('infantry'),
  v.literal('armor'),
  v.literal('landTransport'),
  v.literal('artillery'),
  v.literal('fighter'),
  v.literal('bomber'),
  v.literal('airTransport'),
  v.literal('escort'),
  v.literal('cargo'),
  v.literal('carrier'),
);

export const UNIT_TIER = v.union(v.literal(1), v.literal(2));

/** Les cartes de recherche de `RESEARCH_CARDS` (`src/domain/ids.ts`). */
export const RESEARCH_CARD = v.union(...RESEARCH_CARDS.map((card) => v.literal(card)));

/** Les premiers pas de `FIRST_STEPS` (`src/domain/first-steps.ts`). */
export const FIRST_STEP = v.union(...FIRST_STEPS.map((step) => v.literal(step)));

export const FIRST_STEPS_SHOWN = v.union(
  v.literal('open'),
  v.literal('folded'),
  v.literal('skipped'),
);

/** A point on the globe, in degrees; named fields keep longitude and latitude ordered. */
export const LON_LAT = v.object({ lon: v.number(), lat: v.number() });

export const BUILDING_KEY = v.union(
  v.literal('hq'),
  v.literal('farm'),
  v.literal('mine'),
  v.literal('oilWell'),
  v.literal('arsenal'),
  v.literal('barracks'),
  v.literal('airfield'),
  v.literal('port'),
  v.literal('listening'),
  v.literal('researchCenter'),
  v.literal('warehouse'),
  v.literal('depot'), // Persisted buildings, queues and notices remain readable.
  v.literal('city'),
);

/**
 * **Ce qu'une ligne de file peut tarifer** : un bâtiment, ou l'élévation d'un avant-poste
 * (précision du 15/09). `outpost` n'est pas un bâtiment de plus — aucune table de pose ne le
 * connaît — et c'est `constructions.outpostId` qui dit *lequel* (`schema.ts`).
 */
export const LINE_KEY = v.union(v.literal('ammunition'), v.literal('oil'));

export const BUILD_COST_KEY = v.union(BUILDING_KEY, v.literal('outpost'));

export const SURVEYED_INSTALLATION = v.object({
  buildingId: v.id('buildings'),
  key: BUILDING_KEY,
  /** Where it stood when it was seen (ADR 0029): a capture or a strike marches at this point. */
  point: LON_LAT,
});

/** **Un avant-poste étranger relevé** (ADR 0039 §3) : où il se tient et chez qui, rien de plus. */
export const SURVEYED_OUTPOST = v.object({
  outpostId: v.id('outposts'),
  point: LON_LAT,
  hostCountry: v.string(),
});

export const RESOURCE_KEY = v.union(
  v.literal('food'),
  v.literal('steel'),
  v.literal('coal'),
  v.literal('oil'),
  v.literal('ammunition'),
);

/**
 * **Une dette du socle**, telle qu'un bâtiment l'acquitte : une clé et le gisement sous elle
 * (`settlesDebt`). Elle ne s'écrit qu'en un endroit — la place d'un joueur, quand une démolition
 * emporte le bâtiment qui l'avait payée : le socle est un don de lancement, fait une fois, et
 * une dette relue depuis le sol seul serait redemandée au premier coup de pioche (décision 6a
 * du 15/09).
 */
export const FOUNDATION_DEBT = v.object({
  key: BUILDING_KEY,
  deposit: v.union(
    v.literal('food'),
    v.literal('iron'),
    v.literal('coal'),
    v.literal('oil'),
    v.null(),
  ),
});

export const RESOURCE_AMOUNTS = v.object({
  food: v.number(),
  steel: v.number(),
  coal: v.number(),
  oil: v.number(),
  ammunition: v.number(),
});

/** **Ce que portent un dépôt d'avant-poste et un transport** (ADR 0028 §4) : munitions, pétrole
 *  et charbon, jamais vivres ni acier. */
export const SUPPLY_LOAD = v.object({
  ammunition: v.number(),
  oil: v.number(),
  coal: v.number(),
});

/** **Un arrêt de tournée** (ADR 0041 §2) : un avant-poste (son id seul, comme avant) ou une
 *  exploitation à ramasser. Une tournée en base, d'ids d'avant-poste, reste valide. */
export const TOUR_STOP = v.union(
  v.id('outposts'),
  v.object({ kind: v.literal('site'), id: v.id('buildings') }),
);

/** Le sol sous une chose : la route le porte par tronçon, un camp relevé une fois pour toutes. */
export const MEDIUM = v.union(v.literal('land'), v.literal('sea'), v.literal('air'));

/** One stretch of a route under one medium, shared by movements and immutable return plans. */
export const ROUTE_LEG = v.object({
  medium: MEDIUM,
  distanceUnits: v.number(),
});

const PLUNDER_RETURN_PLAN = v.union(
  v.object({
    kind: v.literal('standing'),
    regionId: v.string(),
    point: LON_LAT,
  }),
  v.object({
    kind: v.literal('route'),
    regionId: v.string(),
    point: LON_LAT,
    hostCountry: v.string(),
    points: v.array(LON_LAT),
    legs: v.array(ROUTE_LEG),
    distanceUnits: v.number(),
    costUnits: v.number(),
    landCost: v.number(),
    minutes: v.number(),
  }),
);

export const LOOT_DELIVERY = v.object({
  regionId: v.string(),
  point: LON_LAT,
});

export const LOOT_LOAD = v.object({
  loot: RESOURCE_AMOUNTS,
  plunderReportId: v.optional(v.id('plunderReports')),
  recoveryId: v.optional(v.id('lootRecoveries')),
  collectionId: v.optional(v.id('lootCollections')),
});

export const LOOT_COLLECTION_MISSION = v.object({
  sightingId: v.id('lootCrateSightings'),
  crateId: v.id('lootCrates'),
  orderedAt: v.number(),
});

export const PLUNDER_MISSION = v.union(
  v.object({
    phase: v.literal('outbound'),
    buildingId: v.id('buildings'),
    /** **Ce que le relevé disait de la cible au départ.** L'ordre part sur la foi du relevé, et
     *  le bâtiment peut ne plus être là à l'arrivée : c'est d'ici que la dépêche d'échec tire
     *  son nom et sa région. Absent sur une expédition partie avant le champ. */
    surveyed: v.optional(v.object({ key: BUILDING_KEY, regionId: v.string() })),
    returnRegionId: v.optional(v.union(v.string(), v.null())),
  }),
  v.object({
    phase: v.literal('presence'),
    buildingId: v.id('buildings'),
    until: v.number(),
    engagementId: v.union(v.id('engagements'), v.null()),
    returnRegionId: v.optional(v.union(v.string(), v.null())),
    returnPlan: v.optional(v.union(PLUNDER_RETURN_PLAN, v.null())),
  }),
);

/**
 * `concluded` is a season somebody won — read on, never played on. The wipe stays manual: one
 * reads the game back before erasing it (`seasons.destroy`), so a concluded season is a normal
 * state of the board and not a missing row.
 */
export const SEASON_STATUS = v.union(
  v.literal('lobby'),
  v.literal('launched'),
  v.literal('concluded'),
);

export const SEASON_MODE = v.union(v.literal('blitz'), v.literal('mondiale'));

/**
 * **L'ancien métier exclusif, relais ou écoute** (ADR 0004), révisé par l'ADR 0037 : plus lu ni
 * écrit, gardé `v.optional` sur les lignes d'avant pour que la poussée passe sans vider la base.
 * Le littéral part au prochain vidage, sur le modèle de `regionId`.
 */
export const SPECIALIZATION = v.union(v.literal('relay'), v.literal('listening'));

/** **Ce qu'un avant-poste devient au niveau 2** (ADR 0037 §3) ; `general` à la fondation. */
export const SPECIALTY = v.union(
  v.literal('general'),
  v.literal('store'),
  v.literal('lookout'),
  v.literal('fort'),
);

/** **Ce qui se choisit** (`CHOSEN_SPECIALTIES`) : jamais `general`. */
export const CHOSEN_SPECIALTY = v.union(
  v.literal('store'),
  v.literal('lookout'),
  v.literal('fort'),
);

/**
 * **What saw a movement go past** (design sheet 04). Four detectors, in the order the sheet
 * ranks them: the soil itself, the listening station, the listening outpost, and the posted
 * troop that was the only one in the code until now.
 *
 * The territory has no radius and no document — it is the ground, not a thing standing on it —
 * so `detectorId` is null for it, as it is for a camp: a posted force is a pile at a point, and
 * a pile is not a row (`postedForces`).
 */
export const DETECTOR = v.union(
  v.literal('territory'),
  v.literal('station'),
  v.literal('outpost'),
  v.literal('patrol'),
  v.literal('troop'),
);

/**
 * **What the journal owes a player, one shape per kind** — a union of whole documents rather
 * than one document with nine optional fields (convention §8). A sighting structurally carries
 * no building and a finished site no heading, so no job can file a row half-filled and no
 * reader can print a field its kind never had.
 *
 * Every kind is written by the job that *does* the thing, never derived on reading: the journal
 * answers "what changed while I was away", and a client that recomputed it would answer "what
 * is true now" — two different questions, and only the first one is the game's.
 *
 * Ids and numbers only, like everything else that crosses the wire (ADR 0016): the French is
 * put on these by `src/domain/journal.ts`.
 */
const NOTICE_HEAD = { playerId: v.id('players'), at: v.number() };

/** Where a delivered batch came out of, `null` when the site was razed while it was forming —
 *  the troop comes home rather than dying for it (`troops.deliver`), and the dispatch says so. */
const NOTICE_SITE = v.union(v.object({ building: BUILDING_KEY, regionId: v.string() }), v.null());

/**
 * **Le site qu'une capture vise, tel que les deux camps le nomment** : un bâtiment par sa clé et
 * sa région, un avant-poste par son pays et son niveau. Jamais celui qui capture — le défenseur ne
 * le voit pas, il voit un bloc s'il le relève.
 */
/** Les dix du vivier (`STRATEGIC_POINTS`) : un point hors de cette liste n'a pas de règle. Une
 *  clé du domaine absente d'ici refuse son écriture au typage (`strategicPoints.layOut`). */
export const STRATEGIC_POINT_KEY = v.union(
  v.literal('tangier'),
  v.literal('istanbul'),
  v.literal('rangoon'),
  v.literal('hongKong'),
  v.literal('halifax'),
  v.literal('narvik'),
  v.literal('lisbon'),
  v.literal('baku'),
  v.literal('dakar'),
  v.literal('singapore'),
);

export const CAPTURE_SITE = v.union(
  v.object({ kind: v.literal('building'), building: BUILDING_KEY, regionId: v.string() }),
  v.object({ kind: v.literal('outpost'), hostCountry: v.string(), level: v.number() }),
  v.object({ kind: v.literal('point'), key: STRATEGIC_POINT_KEY }),
);

export const CAPTURE_TARGET = v.union(
  v.object({ kind: v.literal('building'), buildingId: v.id('buildings') }),
  v.object({ kind: v.literal('outpost'), outpostId: v.id('outposts') }),
  v.object({ kind: v.literal('point'), pointId: v.id('strategicPoints') }),
);

const CAPTURE_SIDE = v.union(v.literal('capturer'), v.literal('defender'));

/** **Pourquoi une tournée attend** au chargement : le plateau personnel manque (`stock`, et de
 *  quoi), tous ses dépôts sont pleins (`full`), ou sa route est refusée (`road`). */
export const TOUR_WAIT = v.object({
  why: v.union(v.literal('stock'), v.literal('full'), v.literal('road')),
  resource: v.optional(RESOURCE_KEY),
});

/** **Pourquoi une tournée finit** : rappelée, coupée (chargement ou dépôts perdus, déroute,
 *  chute), ou sa route refusée trop longtemps (`road`). */
export const TOUR_END = v.union(v.literal('recalled'), v.literal('cut'), v.literal('road'));

/** **Pourquoi une ronde finit** (#376) : rappelée, son bout perdu (capturé, démantelé), sa
 *  liaison retirée du tracé, sa troupe en déroute, ou sa route refusée trop longtemps. */
export const PATROL_END = v.union(
  v.literal('recalled'),
  v.literal('lost'),
  v.literal('withdrawn'),
  v.literal('routed'),
  v.literal('road'),
  /** Plus écrit depuis l'ADR 0048 (la chute n'a plus d'héritier irrégulier) ; gardé pour les
   *  dépêches des saisons d'avant. */
  v.literal('irregular'),
);

export const NOTICE = v.union(
  /** **La capture commence** (décision du 14/10) : une alarme chez le défenseur, une nouvelle
   *  chez le capteur. L'heure est celle de la perte si rien ne change. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('captureStarted'),
    side: CAPTURE_SIDE,
    site: CAPTURE_SITE,
    point: LON_LAT,
    completesAt: v.number(),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('captureSucceeded'),
    side: CAPTURE_SIDE,
    site: CAPTURE_SITE,
    point: LON_LAT,
  }),
  /** Plus aucune infanterie du capteur sur place, ou le site n'est plus à qui l'on visait. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('captureCancelled'),
    side: CAPTURE_SIDE,
    site: CAPTURE_SITE,
    point: LON_LAT,
    /** `left` : plus d'infanterie sur place ; `gone` : le site rasé ou pris par un autre ;
     *  `starving` : le capteur a faim (ADR 0044). */
    reason: v.optional(v.union(v.literal('left'), v.literal('gone'), v.literal('starving'))),
  }),
  /** L'entrée que le monde a reprise avant son tour, remboursée entière. `BUILD_COST_KEY` parce
   *  qu'une élévation d'avant-poste se rembourse par la même porte (précision du 15/09). */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('constructionCancelled'),
    building: BUILD_COST_KEY,
    regionId: v.string(),
    /** **Perdu à la fin du chantier** (ADR 0029) : le gisement pris par un autre — relevé du même
     *  coup —, ou un bâtiment à soi venu trop près. Absent : le droit perdu avant son tour. */
    reason: v.optional(v.union(v.literal('depositTaken'), v.literal('tooClose'))),
    /** **Un changement de spécialisation**, et sa cible : la ligne ne dit pas « élévation ». */
    respecialty: v.optional(SPECIALTY),
  }),
  /** **Un bâtiment rasé par son propriétaire** (demande du 15/09). Chez lui seul : ce que la
   *  démolition change chez les autres se relève, il ne s'annonce pas (ADR 0005). */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('buildingDemolished'),
    building: BUILDING_KEY,
    regionId: v.string(),
    level: v.number(),
    /** **La réserve de l'Évacuation après le rasage** (ADR 0039 §5) : absente sans l'atout. Le
     *  rapport de saison compte ces lignes. */
    kept: v.optional(v.number()),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('constructionFinished'),
    building: BUILDING_KEY,
    regionId: v.string(),
    level: v.number(),
  }),
  /** **Une carte de recherche achevée** (ADR 0028 §5) : chez son joueur seul, l'adversaire ne
   *  la devine qu'en relevant les pièces. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('researchDone'),
    card: RESEARCH_CARD,
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('recruitmentDelivered'),
    role: UNIT_ROLE,
    site: NOTICE_SITE,
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('columnArrived'),
    movementType: v.union(v.literal('march'), v.literal('return')),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    troops: v.number(),
  }),
  /** **Ce qu'un Magasin a versé à la colonne qui le traversait** (ADR 0037 §4), en crans ; à sec,
   *  ce qui restait ; capturé ou fermé en route, rien. Chez le propriétaire de la colonne seul. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('storeResupplied'),
    hostCountry: v.string(),
    point: LON_LAT,
    outcome: v.union(
      v.literal('served'),
      v.literal('short'),
      v.literal('captured'),
      v.literal('closed'),
    ),
    rounds: v.number(),
    fuel: v.number(),
  }),
  /** **Retenue par un Fort adverse** (ADR 0037 §6) : chez l'attaquant, le point d'entrée et
   *  l'arrivée repoussée, jamais le Fort. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('fortSlowed'),
    hostCountry: v.string(),
    point: LON_LAT,
    arrivesAt: v.number(),
  }),
  /** **Notre Fort a retenu une colonne** (ADR 0037 §6) : chez le défenseur, le relevé de la colonne
   *  (le point d'entrée et son cap) et son arrivée rechiffrée ; elle tient lieu de la dépêche de
   *  relevé, qui ne part pas une seconde fois. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('fortHeld'),
    hostCountry: v.string(),
    point: LON_LAT,
    headingDegrees: v.number(),
    arrivesAt: v.number(),
  }),
  /** **A march that ended inside one of the player's buildings** (decision 64b): the address is
   *  named, building and region, because « a pris position — France » would not say which port
   *  now holds the infantry the cargo is waiting for. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('garrisonEntered'),
    building: BUILDING_KEY,
    regionId: v.string(),
    troops: v.number(),
  }),
  /** The hour the border lets it through — what a player discovers on waking, and the one
   *  thing the journal's own "au réveil" column is for (fiche 11 §4.1). */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('movementStalled'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    resolvesAt: v.number(),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('outpostFounded'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    specialization: v.optional(SPECIALIZATION),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('outpostDisabled'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    specialization: v.optional(SPECIALIZATION),
  }),
  /**
   * **La production reliée qui mord, et qui lâche** (ADR 0020 §6). Le compte, jamais la liste :
   * la dépêche dit qu'il faut aller voir, la carte « à faire maintenant » dit lesquels. Chez le
   * seul propriétaire — l'adversaire qui a coupé la frontière le lit sur sa carte, et une ligne
   * chez lui lui donnerait ce que son renseignement n'a pas payé.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('productionCut'),
    sites: v.number(),
    hostCountry: v.string(),
    /** Le teneur de Narvik : ses sites coupés produisent encore un quart (ADR 0032). */
    narvik: v.optional(v.literal(true)),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('productionRestored'),
    sites: v.number(),
    hostCountry: v.string(),
  }),
  /**
   * **A thread, a place and a heading — nothing else exists to file** (fiche 04). No type, no
   * composition, no nation: the row carries what a sentry can honestly report, so the dispatch
   * could not leak what the fog hides even if its sentence tried.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('movementSighted'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    headingDegrees: v.number(),
    detector: DETECTOR,
    /** The region a station listens from, and nothing else: it is the one detector the player
     *  can point at on his own map by name. A country would not tell two stations apart. */
    detectorRegion: v.union(v.string(), v.null()),
  }),
  /**
   * **Une force posée relevée dans la portée** (ADR 0024 §1). La sœur immobile de la précédente,
   * et elle en dit encore moins : pas de cap, puisqu'un camp ne va nulle part. Le pays nommé est
   * celui d'où l'on regarde, jamais la nation de ce qu'on a vu.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('campSighted'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    detector: DETECTOR,
    detectorRegion: v.union(v.string(), v.null()),
  }),
  /** **La poursuite abandonnée** (Blitz, B18) : la cible est sortie de notre vue, la colonne
   *  s'arrête à sa dernière position connue. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('pursuitLost'),
    hostCountry: v.string(),
    point: LON_LAT,
  }),
  /** **Une livraison** (ADR 0028 §4) : ce que le dépôt a pris, et ce qui reste à bord faute de
   *  place. Le transport rentre seul. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('supplyDelivered'),
    hostCountry: v.string(),
    point: v.optional(LON_LAT),
    delivered: SUPPLY_LOAD,
    kept: SUPPLY_LOAD,
    /** **Au dépôt d'un autre, par le Prêt-bail** (ADR 0039 §3) : la dépêche dit le lieu, jamais
     *  le teneur. Le rapport de saison compte ces lignes. */
    abroad: v.optional(v.literal(true)),
  }),
  /** **Le receveur d'un Prêt-bail** (ADR 0039 §3) : la nation qui livre et ce qu'elle a livré à
   *  son dépôt — la seconde brèche voulue au brouillard sur la nation, bornée à ce dépôt. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lendLeaseReceived'),
    nation: v.string(),
    hostCountry: v.string(),
    point: LON_LAT,
    delivered: SUPPLY_LOAD,
  }),
  /** **Un cap changé** (Doctrine du porte-avions, ADR 0039 §4), chez son seul auteur : la
   *  destination neuve et l'arrivée. Le rapport de saison y compte l'usage de l'atout. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('courseChanged'),
    hostCountry: v.string(),
    /** La destination : au large, la dépêche la dit en degrés (`hostCountry` vide). */
    point: v.optional(LON_LAT),
    arrivesAt: v.number(),
  }),
  /**
   * **La seconde jambe d'une Guerre éclair** (ADR 0039 §6), chez son seul auteur : partie
   * (`onward`, l'arrivée), tombée sur une défaite (`lost`), ou restée sur place parce que le
   * plein, les coups ou la cible manquaient (`halted`, le refus et ses détails). Le point et le nom
   * sont ceux de la première cible, `then` la seconde. Le rapport de saison compte les `onward`.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('blitzkrieg'),
    outcome: v.union(v.literal('onward'), v.literal('lost'), v.literal('halted')),
    hostCountry: v.string(),
    point: LON_LAT,
    name: v.string(),
    then: v.object({ hostCountry: v.string(), point: LON_LAT, name: v.string() }),
    arrivesAt: v.optional(v.number()),
    refusal: v.optional(v.string()),
    details: v.optional(v.record(v.string(), v.union(v.string(), v.number(), v.boolean()))),
    /** `halted` : les troupes restées, que la pièce au point reconnaît. */
    troopIds: v.optional(v.array(v.id('troops'))),
  }),
  /** **Une tournée qui attend** au chargement : le plateau personnel manque (`stock`), tous ses
   *  dépôts sont pleins (`full`), ou sa route est refusée (`road`, le plein manque). */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('tourWaiting'),
    role: UNIT_ROLE,
    ...TOUR_WAIT.fields,
  }),
  /** **Une tournée roule au pas** (ADR 0041 §4) : le plein manque, elle part quand même, deux fois
   *  plus lente. Une seule dépêche par tournée. */
  v.object({ ...NOTICE_HEAD, kind: v.literal('tourCrawling'), role: UNIT_ROLE }),
  /** **Le retour d'une tournée qui a ramassé** (ADR 0041 §2) : ce que l'entrepôt a pris, ce qui
   *  reste à bord faute de place, et les exploitations sautées (perdues ou désactivées). */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('harvestReturned'),
    delivered: RESOURCE_AMOUNTS,
    kept: RESOURCE_AMOUNTS,
    skipped: v.number(),
  }),
  /** **Le tas d'une exploitation est plein** (#555) : elle s'arrête, et rien ne se perd. À l'heure
   *  du plein, au propriétaire seul ; le lieu est le point de l'exploitation. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('heapFull'),
    building: BUILDING_KEY,
    regionId: v.string(),
    point: LON_LAT,
    resource: RESOURCE_KEY,
    amount: v.number(),
  }),
  /** **La mise en service de la récolte rapportée** (ADR 0041) : la règle nouvelle, dite une fois
   *  à chaque belligérant d'une Mondiale en cours. */
  v.object({ ...NOTICE_HEAD, kind: v.literal('harvestCommissioned') }),
  /** **Une tournée qui finit** : rappelée, ou coupée — chargement ou dépôts perdus, route refusée. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('tourEnded'),
    role: UNIT_ROLE,
    why: TOUR_END,
  }),
  /** **Une ronde qui finit** (#376), et le pays où elle s'arrête. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('patrolEnded'),
    role: UNIT_ROLE,
    why: PATROL_END,
    hostCountry: v.string(),
  }),
  /** **Un largage** (ADR 0028 §4) : le paquet descendu, ce qu'il a rendu et ce qui reste à bord.
   *  `squad` dit si une escouade l'a reçu ; absente, c'est un dépôt. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('airdropped'),
    hostCountry: v.string(),
    point: v.optional(LON_LAT),
    delivered: SUPPLY_LOAD,
    kept: SUPPLY_LOAD,
    squad: v.optional(v.boolean()),
  }),
  /** **Des troupes à sec** (ADR 0028 §1) : elles auraient tiré, et n'avaient plus de coups. Rien
   *  d'autre ne le dit, et c'est la différence entre une défaite et une faute de ravitaillement. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('firedDry'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    /** Combien n'ont pas tiré ; absent sur les lignes d'avant les coups (18/10). */
    troops: v.optional(v.number()),
  }),
  /**
   * **Un avant-poste qui a grandi** (précision du 15/09 de l'ADR 0020 §10). Chez le seul
   * propriétaire : un point qui monte se **relève** — son rayon élargi entre dans les portées de
   * qui regarde — il ne s'annonce pas (ADR 0005).
   *
   * `regionId` est `null` pour un point d'avant le champ, que seule la géographie replace.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('outpostRaised'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    regionId: v.union(v.string(), v.null()),
    level: v.number(),
    /** **La spécialisation choisie avec le niveau 2** (ADR 0037 §3) ; absente au niveau 3. */
    specialty: v.optional(SPECIALTY),
  }),
  /** **Le point a changé de spécialisation** (ADR 0037 §7). Chez son seul propriétaire, comme
   *  l'élévation : l'adversaire n'en sait rien. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('outpostRespecialized'),
    hostCountry: v.string(),
    point: LON_LAT,
    regionId: v.union(v.string(), v.null()),
    specialty: SPECIALTY,
  }),
  /**
   * **Le point démantelé par son propriétaire** (décision de Pierre, 16/09). Chez lui seul, comme
   * tout ce qui touche à ses points : l'adversaire voit la couleur disparaître de sa carte s'il
   * regardait, et c'est son relevé qui le lui dira (ADR 0020 §5).
   *
   * `buildings` est le nombre de mâts que le point ancrait et qui tombent avec lui (décision 1a) —
   * zéro la plupart du temps, et c'est justement quand il ne l'est pas qu'il faut le lire.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('outpostDismantled'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    level: v.number(),
    buildings: v.number(),
  }),
  /**
   * **Le chantier est devenu un point** (révision du 15/09 de l'ADR 0020 §10). Chez le seul
   * propriétaire : ce qui s'annonce est le sol qui vient de prendre sa couleur, et l'adversaire
   * le lit sur sa propre carte s'il regardait (ADR 0005).
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('outpostStands'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    specialization: v.optional(SPECIALIZATION),
  }),
  /**
   * **Le chantier est mort avec sa garnison** — partie entière ou détruite avant le lever. Rien
   * n'est remboursé : ce qui est dépensé l'est (cohérence avec la file de chantier), et la
   * dépêche est ce qui rend la perte lisible plutôt qu'un point qui disparaît sans un mot.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('foundationLost'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    specialization: v.optional(SPECIALIZATION),
  }),
  /**
   * **Ce que le large a pris** (règle 4 du 18/09). Chez le seul propriétaire : ce qu'un
   * adversaire en apprend, il l'a vu couler. Le lieu est un **point** et pas un pays — au large
   * il n'y en a aucun, et les degrés sont le seul nom qu'une place sans nom possède
   * (`fr.aim.pointAt`). Les hommes et les machines sont comptés séparément parce qu'une passe se
   * raconte dans ces deux unités et jamais en nombre de troupes (ADR 0014).
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('drownedAtSea'),
    point: LON_LAT,
    men: v.number(),
    machines: v.number(),
    /** L'engagement dont la dépêche attend la scène (#513) ; absent d'une dépêche d'avant. */
    combatId: v.optional(v.id('engagements')),
  }),
  /** **La saison close à la main par son fondateur** (`seasons.conclude`) — la seule fin qui ne
   *  désigne personne : elle n'a pas de vainqueur, et le journal ne doit pas en inventer un. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('seasonClosed'),
  }),
  /**
   * **Une capitulation, et la main qu'elle passe** (`players.surrender`). Publiques toutes les
   * deux, et déposées chez tout le monde : qui ne joue plus change la table, et qui commande la
   * partie décide de sa fin — aucun des deux n'est un secret que le brouillard aurait à garder.
   *
   * `nation` porte le drapeau du joueur, ou son pseudonyme quand il n'en a pas pris : le journal
   * n'a pas d'autre nom à donner à un siège.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('playerSurrendered'),
    nation: v.string(),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('commandTransferred'),
    nation: v.string(),
  }),
  /** **Un QG tombé en Blitz** (B10) : public comme une capitulation, et pour la même raison. Qui
   *  l'a capturé (`by`) ne se dit qu'au perdant et au capteur : aux autres, ce serait un relevé
   *  gratuit de qui tient désormais tout ce sol. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('playerEliminated'),
    nation: v.string(),
    by: v.optional(v.string()),
    /** Les dépêches d'avant l'ADR 0048, quand une chute en Mondiale éliminait : ce qu'il tenait
     *  passait au siège irrégulier (M16), et le lieu se disait à qui l'avait relevé (#442). Plus
     *  écrits, gardés pour les saisons qui les ont. */
    irregulars: v.optional(v.literal(true)),
    point: v.optional(LON_LAT),
  }),
  /** **Un QG tombé en Mondiale** (ADR 0048) : son joueur reste en guerre. Pas publique, sur le
   *  patron de `playerEliminated` pour le reste : `by` au tombé et au preneur, `point` à qui
   *  connaissait déjà ce QG (`tellTheFall`). */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('hqFallen'),
    nation: v.string(),
    by: v.optional(v.string()),
    point: v.optional(LON_LAT),
    /** **L'heure où la relève s'ouvre**, au tombé seul. */
    raiseAt: v.optional(v.number()),
  }),
  /** **Son QG relevé** (ADR 0048 §3), à lui seul : personne d'autre ne connaît encore ce lieu. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('hqRaised'),
    nation: v.string(),
    point: LON_LAT,
  }),
  /** **La relève s'ouvre** (ADR 0048 §3), relue à son heure ; `homeHeld` : tout son sol est tenu. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('hqRaiseOpen'),
    homeHeld: v.optional(v.literal(true)),
  }),
  /** **Un point stratégique change de teneur** (P2) : public, déposé chez toute la table. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('pointTaken'),
    key: STRATEGIC_POINT_KEY,
    nation: v.string(),
    point: v.optional(LON_LAT),
    /** Les points que le preneur tient après la prise (#442) ; absent avant. */
    held: v.optional(v.number()),
    /** **Hong Kong** : la copie de son teneur seul, qui dit aussi à qui le point est pris
     *  (absent : neutre). `hongKong` la fait lire « dépêche de Hong Kong ». */
    hongKong: v.optional(v.literal(true)),
    from: v.optional(v.string()),
    /** **Le teneur d'avant** (#702), public comme celui de chaque point : la nation, ou `null`
     *  s'il était neutre ; absent des dépêches d'avant, dont le rejeu n'invente rien. */
    former: v.optional(v.union(v.string(), v.null())),
  }),
  /** **Hong Kong lit les captures** : un bâtiment ou un avant-poste change de main, et son teneur
   *  l'apprend même s'il ne le voit pas — qui, quoi, où, et rien de plus. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('captureDispatch'),
    nation: v.string(),
    from: v.optional(v.string()),
    site: CAPTURE_SITE,
    point: LON_LAT,
  }),
  /** **Les Sept sont posés** (P11) : la une du jour 0, chez toute la table. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('pointsDrawn'),
    /** Absent sur les notices d'avant le tirage : les sept du premier vivier. */
    keys: v.optional(v.array(STRATEGIC_POINT_KEY)),
  }),
  /** **Un belligérant tient quatre points** (#614) : toute la table, le meneur compris — il se
   *  lit lui-même à l'écran, `leaderNation` étant sa nation. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('raceStarted'),
    leaderNation: v.string(),
    endsAt: v.number(),
  }),
  /** **Le rappel de la course**, à `hoursLeft` heures de la fin. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('raceReminder'),
    leaderNation: v.string(),
    endsAt: v.number(),
    hoursLeft: v.number(),
  }),
  /** **Narvik perdu** (ADR 0032) : l'ancien teneur apprend que ses sites coupés ne produisent
   *  plus rien — la dépêche de la prise, elle, ne dit que le nom. */
  v.object({ ...NOTICE_HEAD, kind: v.literal('narvikLost') }),
  /** **Dakar brûle le dépôt** (P11) : un avant-poste pris à son teneur ne livre pas son dépôt. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('depotBurned'),
    side: v.union(v.literal('capturer'), v.literal('holder')),
    country: v.string(),
    lost: SUPPLY_LOAD,
  }),
  /** **Lu à Istanbul** (P11) : au teneur, le télégramme ; aux deux correspondants, le fait. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('readAtIstanbul'),
    from: v.string(),
    to: v.string(),
    text: v.optional(v.string()),
  }),
  /**
   * **L'édition du classement a paru** (`propositions/classement-bareme.md` §4). Le rendez-vous
   * collectif que l'audit du 25/08 réclamait, à coût nul : tout le monde la reçoit à la même
   * heure, et c'est la seule chose du jeu qui arrive à tout le monde en même temps.
   *
   * **Un rang, et rien d'autre.** Pas de score, et surtout pas celui des autres : la page de
   * presse est là pour ça, et une dépêche qui chiffrerait la table ferait du journal une seconde
   * source à tenir d'accord avec la première.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('editionPublished'),
    rank: v.number(),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lootTaken'),
    building: BUILDING_KEY,
    regionId: v.string(),
    loot: RESOURCE_AMOUNTS,
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('sitePlundered'),
    building: BUILDING_KEY,
    regionId: v.string(),
    taken: RESOURCE_AMOUNTS,
    storageLost: RESOURCE_AMOUNTS,
    /** **Dakar** : ce que le pillage a laissé par ressource à son teneur (absent hors Dakar). */
    spared: v.optional(v.number()),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('siteSabotaged'),
    building: BUILDING_KEY,
    regionId: v.string(),
  }),
  /**
   * **L'expédition est arrivée devant rien.** Le relevé datait : le bâtiment a été rasé, ou un
   * autre l'a mis à l'arrêt avant elle. L'ordre n'est plus refusé au départ pour cela — le refus
   * disait à distance ce que seul le terrain doit apprendre (ADR 0005) —, donc c'est ici que le
   * joueur l'apprend, sur place.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('expeditionFoundNothing'),
    building: BUILDING_KEY,
    regionId: v.string(),
    // 'sealed' ne s'écrit plus (Dakar ne scelle plus) : il reste pour les lignes déjà au journal.
    reason: v.union(v.literal('gone'), v.literal('disabled'), v.literal('sealed')),
  }),
  /**
   * **La frappe** (ADR 0046 §7). Chez la victime, le cran perdu et l'heure du retour ; chez celui
   * qui a frappé, le cran porté (`null` : aucun bombardier n'a tenu) et ses pertes — jamais l'heure
   * du retour, que son relevé ne suit pas. `strikeFoundNothing` est la colonne arrivée devant rien,
   * comme l'expédition : rasé ou capturé (`gone`), déjà désactivé, ou à l'abri (`immune`).
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('buildingStruck'),
    building: BUILDING_KEY,
    regionId: v.string(),
    integrity: v.union(v.literal('damaged'), v.literal('disabled')),
    restoresAt: v.number(),
    storageLost: v.optional(RESOURCE_AMOUNTS),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('strikeDelivered'),
    building: BUILDING_KEY,
    regionId: v.string(),
    notch: v.union(v.literal('damaged'), v.literal('disabled'), v.null()),
    /** Les troupes de la colonne détruites par la garnison. */
    destroyed: v.number(),
    combatId: v.union(v.id('engagements'), v.null()),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('strikeFoundNothing'),
    building: BUILDING_KEY,
    regionId: v.string(),
    reason: v.union(v.literal('gone'), v.literal('disabled'), v.literal('immune')),
  }),
  /**
   * **Un objectif neutre, annoncé à tout le monde au lancement** (objectifs neutres, 17/09/2026).
   * C'est le garde-fou de la proposition du 29/08 : un PVE que chacun découvre dans son coin fait
   * farmer côte à côte, un PVE public fait converger. Ce qu'elle nomme est le lieu et l'archétype,
   * jamais la garnison — on sait où aller, pas ce qu'on y trouvera.
   *
   * `objective` est la clé d'archétype, chaîne pour la raison que le schéma donne : la palette est
   * une donnée.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('objectiveRevealed'),
    objective: v.string(),
    hostCountry: v.string(),
    regionId: v.string(),
  }),
  /** **Le dépôt est vide**, et personne n'est nommé : qui l'a emporté est de l'information de
   *  position, et le brouillard la garde (ADR 0005). Le preneur, lui, lit ses dépêches de butin. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('objectiveTaken'),
    objective: v.string(),
    hostCountry: v.string(),
    regionId: v.string(),
  }),
  /**
   * **Aucune réserve entre ces deux-là.** Une paire de voisins que la carte sépare — un océan, ou
   * simplement aucune région qui soit un détour pour les deux — n'a pas d'objectif dur, et le
   * silence se lirait comme un oubli. Les deux noms sont ceux des nations, publics comme le reste
   * de la pose.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('objectiveGap'),
    nations: v.array(v.string()),
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lootLost'),
    loot: RESOURCE_AMOUNTS,
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lootRecovered'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    loot: RESOURCE_AMOUNTS,
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lootCollected'),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    loot: RESOURCE_AMOUNTS,
  }),
  /** **La caisse n'était plus là** (#279) : un autre l'a prise, ou elle a passé son heure. La
   *  colonne rentre à vide ; seul le terrain l'apprend, comme `expeditionFoundNothing`. */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lootCrateGone'),
    hostCountry: v.string(),
    point: LON_LAT,
  }),
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('lootDelivered'),
    regionId: v.string(),
    delivered: RESOURCE_AMOUNTS,
    lost: RESOURCE_AMOUNTS,
  }),
  /**
   * **The one event of the game that used to leave no trace at all.** An attack or a raid that
   * walks onto empty ground files no engagement — there was no pass — so without this row the
   * player reads "rien à signaler" after the longest march of his season.
   */
  v.object({
    ...NOTICE_HEAD,
    kind: v.literal('columnFoundNothing'),
    movementType: v.union(v.literal('attack'), v.literal('raid')),
    hostCountry: v.string(),
    /** Where it happened, for the journal's locate button; absent on rows written before. */
    point: v.optional(LON_LAT),
    troops: v.number(),
    /**
     * **Ce que la colonne a trouvé debout, quand personne ne le gardait** (retours du 11/09,
     * ligne 5). Une attaque vise un point ou une pile, jamais un bâtiment : sur une région
     * adverse sans garnison elle est bredouille, et le joueur qui venait pour la mine relit
     * « n'a trouvé personne » sans savoir que l'ordre qu'il cherchait existe. C'est la clé du
     * bâtiment **déjà relevé** par cette colonne — rien de neuf ne sort du serveur, le relevé
     * le sert depuis S8 — et la dépêche dit par où l'atteindre.
     */
    installation: v.optional(BUILDING_KEY),
  }),
);

/**
/**
 * The five kinds of movement of the design, plus the one the resolution creates on its own.
 * `agent` alone still waits for the fog surfaces; the union is the vocabulary, and narrowing it
 * to what is coded would make every later kind a schema migration.
 */
export const MOVEMENT_TYPE = v.union(
  v.literal('march'),
  v.literal('attack'),
  v.literal('raid'),
  v.literal('outpost'),
  v.literal('agent'),
  v.literal('return'),
);

export const TROOP_ADDRESS = v.union(v.id('buildings'), v.id('outposts'), LON_LAT, v.null());

/**
 * Where a column stands when it is ordered out. It no longer says what the column may ask for
 * (ADR 0019 §1) — only which ground the domain gates are read on, and which address the troops
 * have to be standing at. **A point is one of them**: a column left on the map is ordered from
 * where it stands, and the ground under it carries no building, hence no gate, hence it walks.
 *
 * Nothing here proves the point is the player's: it is not an owned thing. What guards it is the
 * address itself — the troops named have to be standing at exactly this coordinate, and they are
 * his (`march`, `TROOP_NOT_AT_ORIGIN`).
 */
export const MOVEMENT_ORIGIN = v.union(
  v.object({ kind: v.literal('building'), buildingId: v.id('buildings') }),
  v.object({ kind: v.literal('outpost'), outpostId: v.id('outposts') }),
  v.object({ kind: v.literal('point'), point: LON_LAT }),
);

/**
 * What a march is aimed at: a region somebody holds, an outpost, a plain point of the map, or
 * **a building of the player's own** (decision 64b) — the one target a column enters rather
 * than stands at. A raid only ever takes the second, a garrison entry only the last —
 * `refusalOf` says which, here as on the client.
 *
 * The point is the form that answers at every scale (ADR 0019 §1), and it is stored as it was
 * aimed: nothing resolves it into the region it may fall in, so the document says exactly where
 * the player pointed.
 */
const STORED_TARGET = v.union(
  v.object({ kind: v.literal('region'), regionId: v.string() }),
  v.object({ kind: v.literal('outpost'), outpostId: v.id('outposts') }),
  v.object({ kind: v.literal('point'), point: LON_LAT }),
  v.object({ kind: v.literal('building'), buildingId: v.id('buildings') }),
);

/**
 * **Ce qu'un ordre peut nommer sur le fil**, qui n'est pas ce que le document garde : un camp
 * relevé (ADR 0024 §4) est une cible **et jamais une cible stockée** — `aimOf` le résout en sa
 * position, et c'est la position que la colonne marche. Le mettre dans `MOVEMENT_TARGET` aurait
 * laissé le schéma accepter une forme que rien n'écrit.
 */
export const ATTACK_TARGET = v.union(
  STORED_TARGET,
  v.object({ kind: v.literal('camp'), campId: v.id('campSightings') }),
  /** **Un objectif neutre** se nomme de la même façon et pour la raison inverse : il n'est pas
   *  stocké comme cible parce qu'il *est* un point — celui de sa région —, et c'est ce point que
   *  la colonne marche. Ce qui reste sur le document est `movements.objectiveId`, qui dit
   *  pourquoi elle y va. */
  v.object({ kind: v.literal('objective'), objectiveId: v.id('objectives') }),
  /** **Une colonne adverse en vue**, que l'attaque poursuit (B18, #655) : nommée par l'arc que la
   *  vue sert, donc par son mouvement ; le serveur relit le relevé que ce joueur en tient. */
  v.object({ kind: v.literal('track'), movementId: v.id('movements') }),
);

/**
 * The same, plus the one nobody orders: a column on its way back to what it hangs from. Every
 * form of an address answers here, because a return goes back to the one it left with: an
 * **outpost** for a garrison — the same coordinate, read back by the arrival to know it becomes
 * the garrison there — a **point** for a column that was standing on plain ground, and `home`
 * for the one anchor that is not a document, the national soil.
 */
export const MOVEMENT_TARGET = v.union(STORED_TARGET, v.object({ kind: v.literal('home') }));

export const COMBAT_SIDE = v.union(v.literal('attacker'), v.literal('defender'));

/** **Ce qu'une coque coulée emportait** (#513) : des hommes et des machines (ADR 0014), et les
 *  places qu'ils tenaient à bord. */
export const DROWNED = v.object({ men: v.number(), machines: v.number(), seats: v.number() });

export const TROOP_STATE = v.union(
  v.literal('standing'),
  v.literal('routed'),
  v.literal('destroyed'),
);

/**
 * One strike of a resolution pass, in men and machines. Shared between the table that holds the
 * detail (`strikes`) and the legacy array still lying in the engagements written before it — one
 * shape, so a row of one is readable as a row of the other for as long as both exist.
 *
 * **`'riposte'` a repris du service** avec l'initiative (grilling du 14/10, B16) : la frappe de
 * l'attaquant porte `'strike'`, la réponse du défenseur `'riposte'`. Les engagements écrits sous
 * la passe simultanée (16/09 → 14/10) portent `'strike'` des deux côtés ; le côté du tireur se lit
 * toujours dans `bySide`.
 */
export const STRIKE = {
  phase: v.union(v.literal('strike'), v.literal('riposte')),
  by: v.id('troops'),
  byRole: UNIT_ROLE,
  byTier: UNIT_TIER,
  bySide: COMBAT_SIDE,
  target: v.id('troops'),
  targetRole: UNIT_ROLE,
  targetTier: UNIT_TIER,
  losses: v.number(),
};

/**
 * One stretch of a route under a single medium. It travels with the movement because the map
 * draws the thread from it — a polyline alone cannot say where the column embarks, and the
 * dock is a third of what a combined trip costs (`src/domain/route-timing.ts`).
 */
export const REST_WINDOW = v.object({
  startMinutes: v.number(),
  endMinutes: v.number(),
});

/** Les sept genres de notification, ceux des cases des Réglages (`src/domain/push.ts`). */
export const PUSH_TYPE = v.union(
  v.literal('attack'),
  v.literal('outpost'),
  v.literal('sighting'),
  v.literal('dryFire'),
  v.literal('season'),
  v.literal('telegraph'),
  v.literal('yourMove'),
);

export const PUSH_PREFERENCES = v.object({
  attack: v.boolean(),
  outpost: v.boolean(),
  sighting: v.boolean(),
  dryFire: v.boolean(),
  season: v.boolean(),
  telegraph: v.boolean(),
  /** Ajouté après les six autres : absent, il se lit coché (`pushPreferencesOf`). */
  yourMove: v.optional(v.boolean()),
});

/** Pourquoi une Blitz lancée est revenue au salon (`blitz.abandon`). */
export const LAUNCH_REFUSAL = v.union(v.literal('BLITZ_MAP_UNFAIR'), v.literal('BLITZ_MAP_FAILED'));

/** `VerdictReason` (`src/domain/blitz.ts`), et le revenu du vainqueur quand l'horloge a tranché. */
export const VERDICT = v.object({
  reason: v.union(
    v.literal('hqTaken'),
    v.literal('lastStanding'),
    v.literal('income'),
    v.literal('draw'),
    /** Mondiale : quatre points tenus 24 h ; à l'horloge, le cumul d'heures, puis le territoire. */
    v.literal('points'),
    v.literal('clock'),
    v.literal('territory'),
    /** Close à la main (`seasons.conclude`) : personne n'est vainqueur, vaincu ni à égalité. */
    v.literal('closed'),
  ),
  perMinute: v.optional(v.number()),
  /** La nation qui a clos à la main. */
  closedBy: v.optional(v.string()),
});

/**
 * **L'édition finale d'une Mondiale, figée** (#443, `src/domain/final-edition.ts`) : les formes
 * de l'archive, et celles que la chaîne de clôture se passe d'un maillon à l'autre.
 */
const NATION_OR_IRREGULARS = v.union(v.string(), v.null());

export const FINAL_PASS = v.object({
  at: v.number(),
  regionId: v.union(v.string(), v.null()),
  attacker: NATION_OR_IRREGULARS,
  defender: NATION_OR_IRREGULARS,
  winner: COMBAT_SIDE,
  engaged: v.number(),
  attackerLost: v.number(),
  defenderLost: v.number(),
});

export const PASS_TALLY = v.object({
  pieces: v.record(v.string(), v.object({ destroyed: v.number(), lost: v.number() })),
  firstContact: v.union(FINAL_PASS, v.null()),
  biggest: v.union(FINAL_PASS, v.null()),
  worst: v.record(v.string(), FINAL_PASS),
  finest: v.record(v.string(), FINAL_PASS),
});

/** Ce que le journal d'une place dit de sa fin et de ses avant-postes. */
export const SEAT_JOURNAL = v.object({
  surrenderedAt: v.union(v.number(), v.null()),
  eliminatedBy: v.union(v.string(), v.null()),
  hqRegionId: v.union(v.string(), v.null()),
  /** **Ses chutes de Mondiale** (ADR 0048), qui n'éliminent plus : l'heure, le preneur, et la
   *  région de son QG, que la capture du même instant nomme. */
  falls: v.optional(
    v.array(
      v.object({
        at: v.number(),
        by: v.union(v.string(), v.null()),
        regionId: v.union(v.string(), v.null()),
      }),
    ),
  ),
  outpostsCaptured: v.number(),
  outpostsLost: v.number(),
});

const NATIONS_OF_FEAT = v.array(v.string());

export const FEAT = v.union(
  v.object({
    kind: v.union(v.literal('contact'), v.literal('battle'), v.literal('pass')),
    at: v.number(),
    regionId: v.union(v.string(), v.null()),
    nations: NATIONS_OF_FEAT,
    forces: v.object({
      engaged: v.number(),
      attackerLost: v.number(),
      defenderLost: v.number(),
      winner: COMBAT_SIDE,
    }),
  }),
  v.object({
    kind: v.literal('hqTaken'),
    at: v.number(),
    regionId: v.union(v.string(), v.null()),
    nations: NATIONS_OF_FEAT,
  }),
  v.object({
    kind: v.union(v.literal('pointTaken'), v.literal('race')),
    at: v.number(),
    regionId: v.string(),
    key: STRATEGIC_POINT_KEY,
    nations: NATIONS_OF_FEAT,
  }),
  v.object({
    kind: v.literal('verdict'),
    at: v.number(),
    regionId: v.null(),
    nations: NATIONS_OF_FEAT,
  }),
);

const FIGURES = {
  territory: v.number(),
  general: v.number(),
  industry: v.number(),
  military: v.number(),
  deeds: v.number(),
};

export const NATION_PAGE = v.object({
  nation: v.string(),
  nickname: v.string(),
  /** Le compte qui l'a jouée : la lecture est réservée aux participants. Jamais servi. */
  accountId: v.optional(v.id('accounts')),
  rank: v.number(),
  figures: v.object({
    ...FIGURES,
    destroyed: v.number(),
    lost: v.number(),
    pointHeldMs: v.number(),
    /** Les dépêches du canal général, les messages privés jamais (décision du 04/11). */
    dispatches: v.number(),
  }),
  exit: v.union(
    v.object({
      kind: v.union(v.literal('eliminated'), v.literal('surrendered')),
      at: v.union(v.number(), v.null()),
    }),
    v.null(),
  ),
  gains: v.object({
    points: v.array(
      v.object({ key: STRATEGIC_POINT_KEY, at: v.number(), from: v.union(v.string(), v.null()) }),
    ),
    hqs: v.array(
      v.object({ at: v.number(), regionId: v.union(v.string(), v.null()), nation: v.string() }),
    ),
    outposts: v.number(),
  }),
  losses: v.object({
    points: v.array(
      v.object({ key: STRATEGIC_POINT_KEY, at: v.number(), to: v.union(v.string(), v.null()) }),
    ),
    hq: v.union(
      v.object({
        at: v.number(),
        regionId: v.union(v.string(), v.null()),
        by: v.union(v.string(), v.null()),
      }),
      v.null(),
    ),
    /** **Chaque chute**, la première comprise (`hq`) : une Mondiale les répète (ADR 0048 §5). Absent
     *  d'une archive écrite avant #739, lue alors par `hq` seul. */
    hqs: v.optional(
      v.array(
        v.object({
          at: v.number(),
          regionId: v.union(v.string(), v.null()),
          by: v.union(v.string(), v.null()),
        }),
      ),
    ),
    outposts: v.number(),
    worstPass: v.union(FINAL_PASS, v.null()),
  }),
  finest: v.union(FEAT, v.null()),
  series: v.array(v.object({ at: v.number(), ...FIGURES })),
});

export const FINAL_POINT = v.object({
  key: STRATEGIC_POINT_KEY,
  regionId: v.string(),
  /** Chaque prise et chaque retour au neutre, dans l'ordre ; neutre au lancement. */
  hands: v.array(v.object({ at: v.number(), nation: v.union(v.string(), v.null()) })),
  heldMs: v.array(v.object({ nation: v.string(), ms: v.number() })),
});

/** **La carte de la fin, en paires** : une recuisson de l'atlas (ADR 0034) ne casse pas une
 *  archive, et une région inconnue se dessine neutre. Les régions neutres n'y sont pas. */
export const HELD_REGION = v.object({ regionId: v.string(), nation: v.string() });
