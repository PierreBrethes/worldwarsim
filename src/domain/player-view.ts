import type { LineKey } from '../../convex/constants';
import type { Asset } from './nation-assets';
import type { HarvestLoad, SupplyLoad } from './logistics';
import type { Supplies } from './supplies';
import type { CaptureClock } from './capture';
import type { SeasonMode } from './season-mode';
import type { VerdictReason } from './blitz';
import type { LonLat } from './geo';
import type { Resumed } from './interception';
import type { Ground } from './routing';
import type { RunningResearch } from './research';
import type { StrategicPointKey } from './strategic-points';
import type {
  BuildCostKey,
  BuildingKey,
  DepositKey,
  Detector,
  MovementType,
  ResearchCard,
  ResourceKey,
  Specialty,
  UnitRole,
  UnitTier,
} from './ids';
import type { ChainState } from './economy';
import type { BoardRead } from './harvest';
import type { FirstSteps } from './first-steps';
import type { ComputedRoute } from './routing';
import type { ArcSchedule } from './arc-timing';
import type { ResourceAmounts } from './loot';

export type { UnitRole };

export type Stack = Partial<Record<UnitRole, number>>;

export type CargoView = {
  readonly loot: ResourceAmounts;
  readonly carried: number;
  readonly capacity: number;
  readonly free: number;
};

type OwnMovementMission =
  | {
      readonly kind: 'plunder';
      readonly phase: 'outbound' | 'presence';
      readonly buildingId: string;
      readonly presenceEndsAt: number | null;
    }
  /** **La frappe** (ADR 0046) : la colonne va retirer un cran à un bâtiment, puis rentre. */
  | { readonly kind: 'strike'; readonly buildingId: string }
  | { readonly kind: 'collection'; readonly sightingId: string }
  | { readonly kind: 'cargoReturn'; readonly regionId: string }
  /** Blitz (B18) : la colonne poursuit une unité, et sa route se recourbe sur elle. */
  | { readonly kind: 'pursuit' }
  | null;

/**
 * **Ce qu'un Guet a lu d'une force relevée** (ADR 0037 §5) : sa pile, rôles et nombres, et rien
 * d'autre — ni l'ordre, qui reste le métier de l'agent (fiche 04, décision du 02/11), ni
 * l'effectif, ni le tier, ni la cargaison. Une union plutôt qu'une pile optionnelle : tant que
 * rien ne l'a lue, la carte n'a structurellement aucune composition à laisser fuir. La même pour
 * un arc, sa dernière position connue et un camp.
 */
export type Composition =
  | { readonly pierced: false }
  | {
      readonly pierced: true;
      readonly stack: Stack;
      /** Figée, l'instant de sa dernière lecture ; `null` sous un Guet qui lit à l'instant. */
      readonly readAt: number | null;
    };

/**
 * **Ultra** (ADR 0047 §3) : où va une colonne navale qu'une station britannique a entendue — le
 * point visé et le nom du lieu, tels que son propriétaire les lit, et rien d'autre. Un champ à
 * part : `to` reste le bout du tronçon vu.
 */
export type ArcDestination = { readonly lonLat: LonLat; readonly label: string };

/** Une pile comptée par rôle, depuis un rôle par troupe. */
export const stackOf = (roles: ReadonlyArray<UnitRole>): Stack =>
  roles.reduce<Stack>((counted, role) => ({ ...counted, [role]: (counted[role] ?? 0) + 1 }), {});

/**
 * The four display states of an arc. The discriminated union is the fog of war's guardrail:
 * an enemy arc structurally has neither `type` nor `stack`, so they cannot be displayed by
 * accident.
 *
 * `route` is present in all four states, enemy included: the medium — land, sea or air — of a
 * detected movement is visible (design sheet 04). The thread would betray it anyway. The type
 * and the composition stay out of reach.
 * `from` and `to` remain alongside: on a movement of mine they are the declared endpoints, not the
 * polyline followed. **On an enemy arc they are the two ends of the stretch that was watched** —
 * the destination is not served (design sheet 04, decision 4a of 13/09/2026), except as
 * `destination` to the British observer a station heard (Ultra, ADR 0047 §3).
 */
export type ArcView =
  | {
      readonly state: 'mine';
      readonly id: string;
      readonly from: LonLat;
      readonly to: LonLat;
      readonly route: ComputedRoute;
      // `…Country` names the country in English: it is the key that selects the
      // country on the map. `…Label` is what gets printed, in French. Both exist because
      // Natural Earth has no translations while the screen is French; mixing them up would
      // put "United Kingdom" back on a card.
      readonly originLabel: string;
      readonly destinationLabel: string;
      readonly type: MovementType;
      readonly stack: Stack;
      /**
       * The troops this movement carries. They keep their address — a movement never takes it
       * from them — so without this list the widget would offer a marching column to a second
       * order, from the very building it left.
       */
      readonly troopIds: ReadonlyArray<string>;
      /** Exact cargo and mission data exist only on the owner's branch of the arc union. */
      readonly cargo?: CargoView;
      /** **Une livraison** (ADR 0028 §4) : la marche d'un transport vers un de mes dépôts. */
      readonly delivery?: true;
      readonly mission?: OwnMovementMission;
      /** **Un largage** (ADR 0028 §4) : l'aller (`out`) finit en l'air au-dessus de sa cible, le
       *  retour (`back`) en part ; seule la base voit l'avion décoller et se poser. */
      readonly airdrop?: 'out' | 'back';
      /** **Une mission la porte** (`onMission`, `convex/movement/course.ts`) : son cap ne change pas. */
      readonly onMission?: true;
      /** **Son cap a changé** (ADR 0039 §4) : l'instant du coude, et la route courue avant lui. */
      readonly courseChange?: { readonly at: number; readonly ran: ReadonlyArray<LonLat> };
      /** **La seconde cible d'une Guerre éclair** (ADR 0039 §6) : son nom, et la route prévue
       *  depuis la première, suspendue au terrain tenu. */
      readonly then?: {
        readonly name: string;
        readonly points: ReadonlyArray<LonLat>;
      };
      /**
       * **Its four dates, as served — never a share or a countdown against the clock** (#183):
       * the arc keeps its identity until its trip changes, and whoever draws or counts reads
       * the hour itself (`arcProgressAt`, `borderResolution`). A rest window that bites holds
       * it at the border (`heldAt`) or will (`holdUntil`).
       */
      readonly schedule: ArcSchedule;
    }
  | {
      readonly state: 'enemyDetected';
      readonly id: string;
      readonly from: LonLat;
      readonly to: LonLat;
      readonly route: ComputedRoute;
      /** **What of mine caught it**, and the region of the station when it was one. It says
       *  nothing about the column — it is a fact about my own board — and it is what turns a
       *  sighting into a reason to have built the thing that made it. */
      readonly detector: Detector;
      readonly detectorRegion: string | null;
      /** La nation de la colonne, servie au seul teneur de Lisbonne (P11). */
      readonly nation?: string;
      /** **Ultra** : la dernière destination qu'une station a entendue, au seul observateur
       *  britannique (`sightings.heardDestination`) ; jamais celle du moment. */
      readonly destination?: ArcDestination;
      /** Where the column was pointing **as it left the radius**, which is what a window's close
       *  reveals: the far end of the thread served is not a destination. */
      readonly headingDegrees: number;
      /**
       * The heading, prolonged over what the column has left to walk, falls on my territory or
       * one of my outposts: the card turns critical. An **estimate** since decision 4a — no
       * destination is served, and Ultra's (`destination`) does not feed it — and the card
       * already says « estimé ».
       */
      readonly headingAtMe: boolean;
      readonly identification: Composition;
      /** When the arrival is due. It times the label's countdown and nothing else: the arrival
       *  lies past the end of the thread drawn. */
      readonly arrivesAt: number;
      /** When the watch closes. **It is what paces the pawn**: the pion must reach the end of the
       *  watched stretch when the window closes, not when the column lands. */
      readonly seenTo: number;
      /** L'instant de sa première observation, l'heure qu'il porte tant qu'il est en vue (H3). */
      readonly since: number;
      /** **Retenue par un Fort dans la fenêtre** (ADR 0037 §6) : la reprise du tronçon vu. */
      readonly resumed?: Resumed;
    }
  | {
      readonly state: 'lastKnown';
      readonly id: string;
      readonly from: LonLat;
      readonly to: LonLat;
      readonly route: ComputedRoute;
      readonly detector: Detector;
      readonly detectorRegion: string | null;
      readonly nation?: string;
      /** Ce qui a été entendu reste su : la dernière destination qu'une station a entendue,
       *  figée avec le fil (`sightings.heardDestination`). */
      readonly destination?: ArcDestination;
      readonly headingDegrees: number;
      /** La dernière pile qu'un Guet a lue, figée avec le fil. */
      readonly identification: Composition;
      /** L'instant où le fil a été vu pour la dernière fois — celui que l'annotation et l'affiche
       *  écrivent, et dont l'âge se lit à l'heure de qui le dessine. */
      readonly lastSeenAt: number;
    }
  | {
      readonly state: 'seaControl';
      readonly id: string;
      readonly from: LonLat;
      readonly to: LonLat;
      readonly route: ComputedRoute;
      readonly progress: number;
    };

/**
 * **Un camp adverse relevé** (ADR 0024 §1). Le pendant immobile d'un arc adverse, et la même
 * garantie par la forme : il n'y a **structurellement** ni effectif ni nation à afficher par
 * distraction, et la pile seulement quand un Guet l'a lue (`Composition`). Ce qu'il porte est ce
 * qu'un guetteur peut honnêtement rapporter — un endroit, un milieu, deux dates — plus le
 * détecteur, qui est un fait du plateau de l'observateur.
 *
 * `lastKnown` est le camp perdu de vue : `seenMinutesAgo` le date alors, et il vaut `null` tant
 * qu'une portée le couvre.
 */
/**
 * Un objectif neutre tel que **tout le monde** le lit. Le palier ne voyage pas en clair : il se
 * relit de l'archétype (`OBJECTIVE_ARCHETYPES`), qui est la seule table du jeu à le porter — et
 * la composition de la garnison, qu'elle porte aussi, ne sort jamais du serveur.
 */
export type ObjectiveView = {
  readonly id: string;
  readonly key: string;
  readonly regionId: string;
  readonly point: LonLat;
  readonly status: 'standing' | 'taken';
  /** Ce qu'il **reste** à prendre — public, comme l'objectif : c'est ce qui décide du détour. */
  readonly depot: ResourceAmounts;
};

/**
 * **Un point stratégique, tel que tout le monde le lit** (P2) : neutre (`holder: null`), tenu, ou
 * contesté — jamais par qui. `holder.nation` est le drapeau du teneur, ou son pseudonyme.
 */
export type StrategicPointView = {
  readonly id: string;
  readonly key: StrategicPointKey;
  readonly regionId: string;
  readonly point: LonLat;
  /** `heldMs` : les heures qu'il l'a tenu avant `heldSince`, et perdu depuis. */
  readonly holder: { readonly nation: string; readonly heldMs: number } | null;
  readonly heldSince: number | null;
  /** Il est à moi : la rose n'offre pas de le prendre, la fiche offre sa règle. */
  readonly mine: boolean;
  readonly contested: boolean;
  /** **Qui l'a tenu le plus longtemps**, compté jusqu'à la conclusion : le palmarès de l'édition
   *  finale. `null` tant que la saison se joue, ou s'il n'a jamais été tenu. */
  readonly longest: { readonly nation: string; readonly heldMs: number } | null;
};

export type CampView = {
  readonly id: string;
  readonly point: LonLat;
  readonly medium: 'land' | 'sea' | 'air';
  readonly since: number;
  readonly seenMinutesAgo: number | null;
  /** L'instant où il a été vu pour la dernière fois, `null` tant qu'il est en vue. */
  readonly lastSeenAt: number | null;
  readonly detector: Detector;
  readonly detectorRegion: string | null;
  readonly lastKnown: boolean;
  /** La nation du camp, servie au seul teneur de Lisbonne (P11). */
  readonly nation?: string;
  /** Sa pile, sous un Guet ; la dernière lue, une fois perdu de vue. */
  readonly identification: Composition;
};

/**
 * **Where a troop stands, and the map is one of the answers** (ADR 0019 §1): a building, the
 * outpost a column founded, a plain point of the map, or nothing standing at all. A discriminated
 * union rather than an id and a kind beside it — a point carries coordinates no id has, `home`
 * carries nothing, and the compiler is what keeps a reader from asking one for the other.
 *
 * `country` is the host of the point as every rule keys it, an `adm0_a3`, empty on the open sea
 * (`hostAtPoint`). It travels with the address because the screen names the place a column was
 * left in — "en campagne · Arabie saoudite" — and the client holds no geometry to find it.
 */
export type TroopStation =
  | { readonly kind: 'building'; readonly buildingId: string }
  | { readonly kind: 'outpost'; readonly outpostId: string }
  | {
      readonly kind: 'point';
      readonly lonLat: LonLat;
      /** Whose ground, read on the polygon — for the sentence (« postée en Arabie »), never for
       *  a rule: the two readings below answer the rules, on the routing grid. */
      readonly country: string;
      /**
       * **La pile est-elle sur l'eau ?** Lu sur la grille de routage, la même cellule que
       * `ground` à la visée — et non déduit de `country === ''` : le polygone et la grille se
       * contredisent sur toute bande côtière plus étroite qu'une demi-cellule, et une coque posée
       * là était à flot pour la visée et à terre pour le départ, sans quai pour la saison.
       */
      readonly afloat: boolean;
      /** Terre, mer ou lac, sur la même grille : une pile posée sur un lac n'est pas au large, et
       *  la rejoindre se refuse comme le lac lui-même (`LAKE_TARGET`). */
      readonly ground: Ground;
      /**
       * **Le sol sous elle est-il une plage ?** Servi par le serveur comme `country` l'est, et
       * pour la même raison : le client ne tient aucune géométrie, et une seconde lecture de la
       * côte serait une seconde réponse. C'est ce qui laisse une coque débarquée repartir sans
       * quai (ADR 0019 §2, révision du 04/09).
       */
      readonly coastal: boolean;
    }
  | { readonly kind: 'home' };

/**
 * One troop, as its owner sees it (ADR 0014). Its hit points **are** its strength, read
 * against the nominal it was formed at: "32 / 50 soldats" is the whole health bar.
 *
 * `stationedAt` is its address, `home` meaning the troop whose building is gone. No enemy troop
 * ever travels in this list.
 */
export type TroopView = {
  readonly id: string;
  readonly role: UnitRole;
  readonly tier: UnitTier;
  readonly strength: number;
  readonly nominalStrength: number;
  readonly stationedAt: TroopStation;
  /**
   * **Whether it is fed at the plain rate** (ADR 0019 §4): on national soil, or inside the reach
   * of one of its owner's standing outposts. `false` is a troop eating
   * `UPKEEP_UNSUPPLIED_MULTIPLIER` times the plain rate, and it travels per troop because that is
   * where the player looks — a surcharge only visible on an accounting screen is the invisible
   * punishment D3 refused for attrition.
   */
  readonly supplied: boolean;
  /** **Le dépôt où elle se recharge** (ADR 0028 §3) : l'avant-poste dont elle se tient dans le
   *  rayon, hors du sol national ; absent, le plateau personnel (ou nulle part si non ancrée). */
  readonly depotId?: string;
  /** **Ses coups et son plein, en crans** (ADR 0028 §3) : absents en Blitz, où rien ne se
   *  compte. Repris à l'ancre ; ailleurs, elle vit sur ce qu'elle porte. */
  readonly supplies?: Supplies;
  /** **Bakou** : l'heure où cette troupe, à l'arrêt hors de toute ancre, reprend son prochain
   *  cran de plein ; absente si elle est ancrée, en route, pleine, ou si Bakou n'est pas à moi. */
  readonly refuelAt?: number;
  /** **Le transport qui la porte** (révision de l'ADR 0025, 15/10), absent à pied ; il ne vaut
   *  qu'à la même adresse que lui (`carrierIn`). */
  readonly carriedBy?: string;
  /** **L'instant de sa formation** (#524) : ce qui range les avions d'une aire et les coques d'un
   *  quai dans l'ordre où ils sont arrivés. Troupes de soi seules, comme toute cette liste. */
  readonly formedAt?: number;
  /** **Le cap de sa pile posée** (#362), en degrés depuis le nord ; absent, le sud du plateau. */
  readonly facing?: number;
  /** **Sa charge, si c'est un transport** (ADR 0028 §4) : absente, vide. */
  readonly load?: SupplyLoad;
  /** **La récolte à bord** (ADR 0041 §2) : ce qu'il a pris aux tas, cinq clés, sous la même capacité
   *  que sa charge. Au propriétaire seul ; absente, rien. */
  readonly harvest?: HarvestLoad;
  /** **Ancrée** (ADR 0028 §3) : elle se recharge à l'ancre. Absent en Mondiale, c'est une
   *  escouade isolée, que seul un largage ravitaille ; la Blitz ne compte rien. */
  readonly anchored?: true;
  /** **Sa tournée** (ADR 0028) : son point de chargement, ses dépôts dans l'ordre, pourquoi elle
   *  attend au chargement, si elle finit, rappelée, et les dépôts pleins que ce tour saute. */
  readonly tour?: {
    readonly baseId: string;
    /** **Sa consigne** (ADR 0028) : ce que la tournée recharge à chaque tour, au seul maître du
     *  transport. Absente d'une vue plus ancienne : la feuille lit alors la charge à bord. */
    readonly consigne?: SupplyLoad;
    /** **Ses arrêts dans l'ordre du tracé** : un dépôt à livrer ou une exploitation à ramasser
     *  (ADR 0041 §2), en une seule liste. */
    readonly stops: ReadonlyArray<{ readonly kind: 'depot' | 'site'; readonly id: string }>;
    readonly waiting: TourWait | null;
    readonly recalled: boolean;
    readonly skipped: ReadonlyArray<string>;
    /** **Rangoun** : on ne la relève qu'à mi-portée — la fiche et la carte le disent à son seul
     *  maître. */
    readonly veiled?: true;
  };
  /** **Sa ronde** (ADR 0037 §10, #376) : sa liaison, le bout vers lequel elle va, la fin de sa
   *  halte (`null` en route), si elle finit l'étape, rappelée, et si sa halte attend une route
   *  refusée (`'road'`) plutôt que son heure. */
  readonly patrol?: {
    readonly ends: readonly [string, string];
    readonly to: string;
    readonly haltUntil: number | null;
    readonly recalled: boolean;
    readonly waiting: 'road' | null;
  };
  /** **Blitz** (B19) : l'instant où elle pourra de nouveau attaquer ; absent hors rechargement. */
  readonly reloadUntil?: number;
  /** **L'artillerie** (B20) : l'instant où elle sera en batterie ; absent quand elle l'est. */
  readonly emplacedAt?: number;
  /** **Il se soigne** (Blitz) : entamé, sur un bâtiment à soi, et les fonds paient le pas. */
  readonly mending: boolean;
};

/** **Pourquoi une tournée attend** au chargement : le plateau personnel manque de `resource`,
 *  tous ses dépôts sont pleins, ou sa route est refusée. */
export type TourWait = {
  readonly why: 'stock' | 'full' | 'road';
  readonly resource?: ResourceKey;
};

/** **Pourquoi une tournée finit** : rappelée, coupée (chargement ou dépôts perdus, déroute,
 *  chute), ou sa route refusée trop longtemps. */
export type TourEnd = 'recalled' | 'cut' | 'road';
/** **Pourquoi une ronde finit** (#376) : rappelée, son bout perdu, sa liaison retirée du tracé, sa
 *  troupe en déroute, sa route refusée trop longtemps. */
export type PatrolEnd = 'recalled' | 'lost' | 'withdrawn' | 'routed' | 'road' | 'irregular';

export type OutpostView = {
  readonly id: string;
  readonly hostCountry: string;
  readonly lonLat: LonLat;
  /**
   * **La région où il se tient**, qu'il tient, couvre et atteint quelle que soit sa taille
   * (précision de l'ADR 0020 du 04/09). Servie par le serveur : le client n'a ni polygone ni
   * index des régions, et les points plantés avant le champ se relisent par la géographie
   * — `null` est un point que même ce repli ne place pas.
   */
  readonly regionId: string | null;
  readonly specialty: Specialty;
  /** **Le métier qu'un chantier de changement lui donnera**, posé au départ du chantier : jusqu'à
   *  sa fin le point agit en généraliste (`effectiveSpecialty`, ADR 0037 §7). */
  readonly changingTo: Specialty | null;
  readonly level: number;
  /**
   * **En chantier jusqu'à cette heure-là**, `null` pour un point debout (révision du 15/09 de
   * l'ADR 0020 §10). Tant qu'elle est devant, le point ne tient rien, n'atteint rien, ne détecte
   * rien et n'offre aucun emplacement : c'est la fenêtre qu'achète la fondation, celle où un
   * voisin peut réagir. Sa garnison y est stationnée, et la perdre tue le chantier.
   */
  readonly standsAt: number | null;
  readonly garrison: number;
  /** A raid puts a point out of service for a while; `null` is a point that is standing. It is
   *  **deactivated**, never taken — nothing here says who put it out. */
  readonly disabledMinutesLeft: number | null;
  readonly isMine: boolean;
  /**
   * **Une colonne en route s'appuie-t-elle sur lui ?** (`isServed`,
   * `convex/movement/forces.ts`, ADR 0037 §7 précisé le 23/11). Servi plutôt que redérivé : le démantèlement que l'écran refuse
   * et celui que le serveur refuse lisent la même réponse (`OUTPOST_SERVING`).
   */
  readonly serving: boolean;
  /** **Une capture court sur lui ou un bâtiment qu'il ancre** (#450) : servi comme `serving`,
   *  le refus de l'écran et celui du serveur lisent la même réponse (`DISMANTLE_UNDER_CAPTURE`). */
  readonly besieged: boolean;
  /**
   * **Ce que monter ce point coûterait**, servi comme celui d'un bâtiment (`Building`) et pour
   * la même raison : les nombres d'équilibrage ont une seule maison, `convex/constants.ts`. Un
   * point au niveau maximal n'a pas de niveau suivant — `atMaxLevel` le dit plutôt qu'un prix
   * qu'aucun geste ne paiera (précision du 15/09).
   */
  readonly nextLevelCost: Cost;
  readonly nextLevelMinutes: number;
  readonly atMaxLevel: boolean;
  /** **Ce qu'un changement de spécialisation coûterait** (ADR 0037 §7), servi comme le niveau
   *  suivant : la moitié de l'acier et la durée de la dernière élévation, au QG d'aujourd'hui. */
  readonly respecialtyCost: Cost;
  readonly respecialtyMinutes: number;
  /** **Son dépôt** (ADR 0028 §4) : munitions, pétrole et charbon, et la charge maximale qu'ils
   *  se partagent (`depotCapacity`). Le point est à moi : le brouillard ne sert rien d'autre. */
  readonly depot: SupplyLoad;
  readonly depotCapacity: number;
  /** **Un point sur la côte** (grille de routage du serveur) : un cargo en repart. */
  readonly coastal: boolean;
};

/**
 * **What the board serves of a season's paperwork, and it is a screen bound** — the reason it
 * lives here and not in `convex/constants.ts` is the telegraph's (`domain/telegraph.ts`): nothing
 * in the game is decided by these two, no simulation will ever measure them, and the day they
 * move it is because a window looked wrong.
 *
 * They are also the only thing standing between the view and Convex's read ceiling. Accounts and
 * dispatches are the two rows a season writes without limit — three hundred passes and a week of
 * notices read whole is megabytes, on **every** load of the board — while the journal shows the
 * last page of them and the manchette shows one. A window served is not a window paginated: there
 * is no scroll backwards, by design (ADR 0001 — a season is disposable, its archive is nobody's
 * need).
 */
export const REPORTS_SERVED = 50;

/** Deeper than the accounts because it carries every other kind of line — a delivery, a landing,
 *  a sighting — and it is the same depth the telegraph serves. */
export const NOTICES_SERVED = 200;

/**
 * One engagement as its own participant reads it afterwards: what each side brought, what each
 * side left on the ground. Never the enemy's composition by role — the fog does not lift because
 * shots were exchanged (ADR 0005); a head count and a butcher's bill is what a commander gets.
 */
export type CombatReport = {
  readonly id: string;
  readonly at: number;
  readonly cause: 'arrival' | 'interception' | 'bombardment';
  /** **D'où ma batterie a tiré** (B20) : servi à l'attaquant seul — la cible ne sait pas d'où
   *  le coup est parti. */
  readonly firedFrom?: { readonly lon: number; readonly lat: number };
  readonly side: 'attacker' | 'defender';
  readonly won: boolean;
  readonly hostCountry: string;
  /** Où la passe a eu lieu — le point que les deux camps ont tenu, jamais une position d'après. */
  readonly point: { readonly lon: number; readonly lat: number };
  /** L'avant-poste visé, quand c'en était un : la garnison qu'une dépêche ouvre est la sienne. */
  readonly outpostId: string | null;
  readonly outpostDisabled: boolean;
  /** **Un choc** (B17) : charge contre charge, les deux camps ont tiré ensemble. */
  readonly shock?: boolean;
  /** **Une frappe de bâtiment** (ADR 0046) : la garnison a tiré la première, l'initiative retournée. */
  readonly defence?: boolean;
  readonly mine: CombatTally;
  readonly theirs: CombatTally;
  /** **Ce qu'on a eu en face au feu** (F1) — absent sur un engagement d'avant le 14/10, et chez
   *  la cible d'un bombardement, qui ne voit pas d'où vient le coup. */
  readonly faced?: Faced;
  /** **Le combat s'est livré en mer** (#324) : `groundOf` sur le point, lu par le serveur. Absent
   *  sur terre — et d'un serveur d'avant. */
  readonly atSea?: true;
};

export type CombatTally = {
  readonly troops: number;
  /** In men and machines, never in percent (ADR 0014). */
  readonly lost: number;
  readonly routed: number;
  readonly destroyed: number;
  /** **À sec** (ADR 0028 §1) : elles auraient tiré, et n'avaient plus de coups. */
  readonly dry?: number;
};

/** One kind of troop engaged — role and mark — and what it brought (`strength`, men and
 *  machines before the pass) and left. */
export type ForceKind = CombatTally & {
  readonly role: UnitRole;
  readonly tier: UnitTier;
  readonly strength: number;
};

/**
 * **What a participant saw of the other side, at the fire** (F1, 14/10/2026): nation, roles,
 * strengths. It lives in the account and nowhere else — an enemy arc and a surveyed camp still
 * carry no role and no nation: what is revealed is what was fought.
 */
export type Faced = {
  /** `null` for the irregular seat that holds the neutral objectives. */
  readonly nation: string | null;
  readonly forces: ReadonlyArray<ForceKind>;
};

/**
 * **One engagement as its replay reads it, served to a party only** (`convex/replay.ts`, ADR 0026
 * §7). My side by role and mark; the other side as it was faced at the fire (`faced`, F1), or —
 * an account from before 14/10, or the target of a bombardment — only the totals.
 */
export type ReplayView = {
  readonly combatId: string;
  readonly at: number;
  readonly point: { readonly lon: number; readonly lat: number };
  readonly side: 'attacker' | 'defender';
  readonly won: boolean;
  readonly mine: ReadonlyArray<CombatTally & { readonly role: UnitRole; readonly tier: UnitTier }>;
  readonly theirs: CombatTally;
  /** Ce qu'on a eu en face au feu (F1), aux mêmes conditions que `CombatReport.faced`. */
  readonly faced?: Faced;
  /** **Un bombardement** (B20) : personne ne riposte. `from`, d'où la batterie a tiré, n'est servi
   *  qu'au tireur — la cible ne sait pas d'où le coup part, et ne voit pas la batterie. */
  readonly bombardment?: { readonly from?: { readonly lon: number; readonly lat: number } };
  /** Aux mêmes conditions que `CombatReport.atSea`. */
  readonly atSea?: true;
  /** Aux mêmes conditions que `CombatReport.defence` : la garnison tire la première. */
  readonly defence?: true;
  /** **Ce que les coques coulées de mon camp emportaient** (#513) : hommes, machines et places à
   *  bord. Servi au seul camp qui le perd — l'autre voit couler et ne sait rien de la cargaison. */
  readonly drowned?: { readonly men: number; readonly machines: number; readonly seats: number };
};

/**
 * What the army costs to hold, beside what it is made of. The food rate served in `resources` is
 * already **net** of it — a player producing 40 and eating 45 reads −5, never 40 — so this is the
 * breakdown of a number he already sees, never a second one to reconcile.
 */
type UpkeepView = {
  readonly troops: number;
  /** How many of them stand outside every anchor of their own, at the raised rate. */
  readonly unsupplied: number;
  /** Food an hour the army takes, by steps (ADR 0028 §2), the raised rate already applied. */
  readonly foodPerHour: number;
  /** Food an hour the standing outposts take, by level. */
  readonly outpostFoodPerHour: number;
  /** Coal an hour the listening posts burn. */
  readonly listeningCoalPerHour: number;
  /** The listening posts have no coal left: they file nothing until it comes back. */
  readonly listeningSilent: boolean;
  /** How many outposts stand. */
  readonly outposts: number;
};

/**
 * **Which site a placement hangs from** — `null` in `outpostId` is national soil, an id is an
 * outpost (ADR 0020 §10). The two forms are exclusive in a single field, so nothing here needs
 * a tag: a site is an outpost or it is home, and there is no third answer.
 */
type SiteRef = { readonly outpostId: string | null };

export type Resource = {
  readonly stock: number;
  readonly ratePerHour: number;
  readonly cap: number;
};

/** What a building costs, in materials — never one number since supply disappeared. */
export type Cost = Readonly<Partial<Record<ResourceKey, number>>>;

export type Building = {
  /** The row's own identifier — what a deep link carries, since a key names a family. */
  readonly id: string;
  readonly key: BuildingKey;
  readonly name: string;
  readonly regionId: string;
  /** **Where it stands** (ADR 0029 §1): the point aimed at its placement, never moved since. */
  readonly point: LonLat;
  readonly level: number;
  readonly nextLevelCost: Cost;
  readonly nextLevelMinutes: number;
  readonly cappedByHq: boolean;
  /** **Hors de toute portée** : ni le sol natal ni un avant-poste debout ne couvre son point (un
   *  avant-poste perdu) — il ne s'élève plus (`raiseRefusalOf`). */
  readonly unreached?: true;
  /** **Frappé ou saboté** (ADR 0046 §7), servi à son seul propriétaire : endommagé, ou désactivé —
   *  hors service, il ne produit ni ne brûle rien —, et l'heure où il revient intact. Absent, il est
   *  intact. Le seul état du bâtiment : `integrityOf` le lit de ses dates. */
  readonly integrity?: 'damaged' | 'disabled';
  readonly restoresAt?: number;
  /** **Pris à un autre** : il colore sa région, mais un Centre de recherche pris ne cherche pas. */
  readonly captured?: true;
  /** **Posé en fondation offerte** (ADR 0041 §3) : son premier niveau verse au stock national. */
  readonly foundationMark?: true;
  /** **Le tas au pied de l'exploitation** (ADR 0041), à moi seul, jamais dans un relevé : ce qu'elle
   *  a produit et que personne n'a ramassé, et son plafond. Absent d'un autre bâtiment et en Blitz. */
  readonly heap?: {
    readonly amount: number;
    readonly cap: number;
    readonly resource: ResourceKey;
    /** Depuis quand le tas est plein, en ms : absent tant qu'il ne l'est pas. La feuille de route
     *  en tire les heures où l'exploitation est arrêtée. Une version de retard n'en sert pas. */
    readonly fullSince?: number;
  };
};

/**
 * A conversion chain as the industry window reads it, standing or not. `state` is served, never
 * re-derived here: it is the settlement's own arbitration (`settleStocks`), and a second guess
 * made from the stocks would contradict the numbers it sits next to.
 */
export type ChainView = {
  readonly by: BuildingKey;
  readonly output: ResourceKey;
  readonly inputs: ReadonlyArray<{ readonly resource: ResourceKey; readonly quantity: number }>;
  /** **What actually comes out**, per hour. A chain out of matter reads zero here and keeps
   *  its `nominalPerHour` beside it — printing the nominal alone is a lie the player acts on. */
  readonly perHour: number;
  readonly nominalPerHour: number;
  /** Summed over the sites, like the rate: zero means nobody built it, and the line reads off. */
  readonly level: number;
  readonly state: ChainState;
  readonly missing: ResourceKey | null;
  /** Runs on a lot rather than on its own, because its input is spent elsewhere too
   *  (`COMMANDED_CHAINS`). Nothing else about the line changes. */
  readonly commanded: boolean;
  /** The standing lot — `null` when none was ever placed. `produced === ordered` is a lot
   *  delivered, kept so the surface can say so rather than falling silent. */
  readonly order: { readonly ordered: number; readonly produced: number } | null;
  /** Every line the chain can run, by what it makes. `lockedBy` is the card still missing: the
   *  surface says it before the gesture, the server refuses with the same one. `maxOrder` is the
   *  largest lot the input reserve allows right now, in units of output. */
  readonly lines: ReadonlyArray<{
    readonly output: LineKey;
    readonly inputs: ReadonlyArray<{ readonly resource: ResourceKey; readonly quantity: number }>;
    readonly nominalPerHour: number;
    readonly lockedBy: ResearchCard | null;
    readonly maxOrder: number;
  }>;
};

/** One exploitation and its yield. `deposit` is what the region holds — a building over a
 *  deposit it cannot work reads with a rate of zero, never as an absent line. */
type ExtractionSiteView = {
  /** Le bâtiment de `me.buildings` dont c'est le site : deux mines d'une même région ne se
   *  distinguent pas par leur clé. */
  readonly buildingId: string;
  readonly key: BuildingKey;
  readonly regionId: string;
  readonly level: number;
  readonly deposit: DepositKey | null;
  /** Tout ce qu'il sort du sol, tas et national (ADR 0041). */
  readonly perHour: number;
  /** Ce qui entre seul au stock : le niveau 1 d'une fondation, tout en Blitz. */
  readonly nationalPerHour: number;
  /** Ce qui s'entasse à son pied. */
  readonly heapPerHour: number;
  /** Sa région porte-t-elle encore sa couleur (ADR 0020 §6) — coupé, il rend zéro, et c'est un
   *  état, pas une panne : rien ne se répare sur le site, tout se reprend sur la carte. */
  readonly linked: boolean;
  /** La part de son débit qu'il produit (`outputShareOf`) : 1 relié, 0 ou le quart de Narvik coupé. */
  readonly share: number;
};

/**
 * What a first level of a building costs and takes, per key: the construction panel's price
 * list. `lockedBy` travels with the price because it decides the same thing — whether a tile goes
 * down at all — and it is the very card the server refuses with (`buildingLockOf`).
 */
export type BuildSpec = {
  readonly cost: Cost;
  readonly minutes: number;
  readonly lockedBy: ResearchCard | null;
};

/**
 * A region the player may build on: his own country, plus wherever he has already built. What
 * lies under it and what he has put on it. Only his own — a region held by anyone else carries
 * no deposit and no building here, structurally, which is the same guard as the arc union.
 */
type RegionView = {
  readonly id: string;
  readonly name: string;
  readonly coastal: boolean;
  /** Where the region stands, as every rule of the game measures it (`regionFacts`) — never the
   *  centroid the map draws its polygon around, which is a different point. */
  readonly point: LonLat;
  readonly buildings: ReadonlyArray<{ readonly key: BuildingKey; readonly level: number }>;
  /** Whose placements a building here would spend — `null` when no living site of the player
   *  reaches it any more, which is a region nothing can go up on. */
  readonly site: SiteRef | null;
  /**
   * **Porte-t-elle la couleur de son propriétaire** (ADR 0020 §6). Ce qui y produit ne produit
   * que si oui : le sol national l'est toujours, une région d'avant-poste l'est tant que le
   * point la tient, et un point hors service décolore (§7). Servi par région parce que c'est la
   * région qui est tenue — deux bâtiments du même sol ne peuvent pas répondre différemment.
   */
  readonly linked: boolean;
};

type Opponent = {
  readonly nation: string;
  readonly ink: string;
  readonly asset: Asset | null;
  readonly restWindow: string;
};

type RunningWork = {
  readonly id: string;
  readonly name: string;
  readonly key: BuildCostKey;
  /** **Le point que cette ligne monte**, `null` pour un chantier de bâtiment (précision du
   *  15/09). Il est ce qui distingue les deux sortes d'entrées d'une seule file. */
  readonly outpostId: string | null;
  readonly regionId: string;
  readonly regionName: string;
  /** The point a building is ordered on — the crane stands there from the queue, not from the
   *  moment it is finished. `null` for an outpost's raise, which plants nothing. */
  readonly point: LonLat | null;
  readonly minutesLeft: number;
  /** **Figé** sous son QG désactivé (ADR 0046 §8) : `minutesLeft` ne décompte pas. */
  readonly frozen?: true;
  /** **La durée dont le serveur l'a daté** : la barre se tire d'elle, jamais d'un recalcul au
   *  niveau du QG d'aujourd'hui. Absente sur un chantier d'avant le champ. */
  readonly minutes?: number;
  /** The level it raises to: with `buildMinutes`, the whole length its rule is drawn against. */
  readonly level: number;
  /** **Le niveau gardé en réserve** qu'une pose soviétique fait sortir (ADR 0039 §5) : `level`
   *  reste 1, ce qu'elle coûte et dure. Absent sur toute autre ligne. */
  readonly kept?: number;
  /** **Le métier que la ligne donne au point** (ADR 0037 §3, §7) : choisi à l'élévation au
   *  niveau 2, ou cible d'un changement ; `null` sur toute autre ligne. */
  readonly specialty: Specialty | null;
  /** **Un changement de spécialisation**, pas une élévation : `level` y est le niveau du point. */
  readonly respecialize: boolean;
};

type QueuedWork = {
  readonly id: string;
  readonly name: string;
  readonly key: BuildCostKey;
  readonly outpostId: string | null;
  readonly regionId: string;
  readonly regionName: string;
  /** The point a building is ordered on (ADR 0029); `null` for an outpost's raise. */
  readonly point: LonLat | null;
  readonly level: number;
  readonly kept?: number;
  readonly specialty: Specialty | null;
  readonly respecialize: boolean;
};

export type DispatchSeverity = 'critical' | 'notable' | 'routine';

/**
 * **La sorte d'une dépêche — ce que la marge du journal tamponne.** La gravité dit *combien fort*
 * on le crie ; la sorte dit *de quoi il s'agit*, et les deux ne se déduisent pas l'une de l'autre :
 * un assaut mené et un assaut subi partagent une gravité et ne sont pas la même nouvelle.
 *
 * Elle est **portée par la dépêche** plutôt que redevinée depuis son texte : une phrase française
 * est ce qu'on lit, jamais ce sur quoi on branche une règle d'affichage (ADR 0016).
 */
export type DispatchKind =
  | 'seasonConcluded'
  | 'pointTaken'
  | 'depotBurned'
  /** L'assaut qu'on a mené, et celui qu'on a subi : une passe, deux nouvelles. */
  | 'assault'
  | 'attacked'
  | 'construction'
  | 'delivery'
  | 'column'
  | 'stalled'
  | 'outpostFounded'
  /** Le chantier levé, et le chantier perdu : les deux fins que la fondation peut avoir depuis
   *  qu'elle prend du temps (révision du 15/09 de l'ADR 0020 §10). */
  | 'outpostStands'
  | 'foundationLost'
  | 'outpostRaised'
  | 'outpostRespecialized'
  /** Le point que son propriétaire a démantelé (décision du 16/09) — la seule fin d'un
   *  avant-poste que personne ne subit. */
  | 'outpostDismantled'
  | 'outpostDisabled'
  /** **Les passagers d'une coque coulée** (règle 4 du 18/09) : la seule perte du jeu qu'aucun
   *  tir n'explique, donc la seule qui ait besoin d'être dite. */
  | 'drownedAtSea'
  | 'sighting'
  /** Un camp relevé : la même encre que le fil relevé, et un mot distinct pour que le tampon de
   *  la marge dise lequel des deux on lit. */
  | 'campSighted'
  | 'firedDry'
  /** **La logistique** (ADR 0028 §4) : une livraison posée, une tournée qui attend. */
  | 'supply'
  /** A tour that really delivered (`supplyDelivered`), apart from `supply` which also says a tour waits or ended. */
  | 'supplyDelivered'
  /** **Un largage** (ADR 0028 §4) : le paquet est descendu. */
  | 'airdrop'
  /** **Une carte de recherche achevée** (ADR 0028 §5). */
  | 'research'
  | 'foundNothing'
  | 'surrender'
  | 'elimination'
  /** **Un QG tombé en Mondiale** (ADR 0048), sans élimination. */
  | 'hqFallen'
  /** **Sa relève** (ADR 0048 §3) : posée, ou ouverte. */
  | 'hqRaised'
  | 'hqRaiseOpen'
  | 'command'
  /** L'édition du classement : le seul rendez-vous que tout le monde reçoit à la même heure. */
  | 'edition'
  /** **La production reliée qui mord, et qui lâche** (ADR 0020 §6). Une alarme et son
   *  contraire : la coupure exige une décision maintenant, le rétablissement se lit à son heure. */
  | 'productionCut'
  | 'productionRestored'
  | 'lootTaken'
  | 'sitePlundered'
  | 'siteSabotaged'
  /** **La frappe** (ADR 0046 §7) : le bâtiment frappé chez sa victime, le cran porté chez qui a
   *  frappé. La colonne arrivée devant rien se dit `foundNothing`, comme l'expédition. */
  | 'buildingStruck'
  | 'strikeDelivered'
  | 'lootLost'
  | 'lootRecovered'
  | 'lootCollected'
  | 'lootDelivered'
  /** **Les objectifs neutres** (17/09/2026) : l'annonce au lancement, la paire que la carte
   *  sépare, et le dépôt vidé. Les trois sont **publiques** — tout le monde les lit à la même
   *  heure, et c'est ce qui les fait converger plutôt que farmer. */
  | 'objectiveRevealed'
  | 'objectiveGap'
  | 'objectiveTaken'
  /** **La capture** (14/10) : chez le capteur la nouvelle qu'il lit à son heure, chez le
   *  défenseur la menace puis la perte, à l'encre d'alarme. */
  | 'captureStarted'
  | 'captureThreat'
  | 'captured'
  | 'siteLost'
  | 'captureCancelled';

/**
 * **A line the journal owes the player and no engagement accounts for.** Each kind is written by
 * the job that did the thing (`convex/validators.ts`, `NOTICE`), never derived on reading: the
 * journal answers *what changed while I was away*, and anything recomputed from the board would
 * answer *what is true now* — a different question, and not the one an asynchronous game lives
 * on.
 *
 * A discriminated union rather than optional fields, all the way from the schema: a sighting has
 * structurally no building and a delivery no heading, so the fog cannot leak through a field
 * somebody forgot to leave empty (convention §8).
 */
type NoticeBody =
  | {
      readonly kind: 'constructionCancelled';
      readonly at: number;
      readonly building: BuildCostKey;
      readonly regionName: string;
      readonly reason?: 'depositTaken' | 'tooClose';
      /** Un changement de spécialisation remboursé, et sa cible : la ligne ne dit pas « élévation ». */
      readonly respecialty?: Specialty;
    }
  | {
      readonly kind: 'constructionFinished';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly level: number;
    }
  /** **Un bâtiment rasé par son propriétaire** (demande du 15/09) : chez lui seul, et il l'a
   *  voulu — c'est une ligne de compte, pas une alarme. */
  | {
      readonly kind: 'buildingDemolished';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly level: number;
      /** La réserve de l'Évacuation après le rasage (ADR 0039 §5) ; absente sans l'atout. */
      readonly kept?: number;
    }
  | { readonly kind: 'researchDone'; readonly at: number; readonly card: ResearchCard }
  | {
      readonly kind: 'recruitmentDelivered';
      readonly at: number;
      readonly role: UnitRole;
      /** `null` when the site was razed while the batch formed: the company comes home. */
      readonly site: { readonly building: BuildingKey; readonly regionName: string } | null;
    }
  | {
      readonly kind: 'columnArrived';
      readonly at: number;
      readonly movementType: 'march' | 'return';
      readonly hostCountry: string;
      readonly troops: number;
    }
  /** **Le cap changé** (Doctrine du porte-avions, ADR 0039 §4) : la destination neuve, l'arrivée. */
  | {
      readonly kind: 'courseChanged';
      readonly at: number;
      readonly hostCountry: string;
      readonly point?: MapPlace;
      readonly arrivesAt: number;
    }
  /** **La seconde jambe d'une Guerre éclair** (ADR 0039 §6) : la première cible, la seconde, et
   *  ce qu'il en est advenu — l'arrivée si elle part, le refus si la colonne reste. */
  | {
      readonly kind: 'blitzkrieg';
      readonly at: number;
      readonly outcome: 'onward' | 'lost' | 'halted';
      readonly hostCountry: string;
      readonly point: MapPlace;
      readonly name: string;
      readonly then: {
        readonly hostCountry: string;
        readonly point: MapPlace;
        readonly name: string;
      };
      readonly arrivesAt?: number;
      readonly refusal?: string;
      readonly details?: Readonly<Record<string, string | number | boolean>>;
      readonly troopIds?: ReadonlyArray<string>;
    }
  /** **Ce qu'un Magasin a versé à la colonne qui le traversait** (ADR 0037 §4), en crans. */
  | {
      readonly kind: 'storeResupplied';
      readonly at: number;
      readonly hostCountry: string;
      readonly outcome: 'served' | 'short' | 'captured' | 'closed';
      readonly rounds: number;
      readonly fuel: number;
    }
  /** **Retenue par un Fort adverse** (ADR 0037 §6) : le point d'entrée, l'arrivée repoussée. */
  | {
      readonly kind: 'fortSlowed';
      readonly at: number;
      readonly hostCountry: string;
      readonly arrivesAt: number;
    }
  /** **Notre Fort a retenu une colonne** (ADR 0037 §6) : le relevé, et l'arrivée rechiffrée. */
  | {
      readonly kind: 'fortHeld';
      readonly at: number;
      readonly hostCountry: string;
      readonly headingDegrees: number;
      readonly arrivesAt: number;
    }
  /** A march that ended inside one of the player's own buildings (decision 64b). */
  | {
      readonly kind: 'garrisonEntered';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly troops: number;
    }
  | {
      readonly kind: 'movementStalled';
      readonly at: number;
      readonly hostCountry: string;
      readonly resolvesAt: number;
    }
  | {
      readonly kind: 'outpostFounded';
      readonly at: number;
      readonly hostCountry: string;
    }
  | {
      readonly kind: 'outpostStands';
      readonly at: number;
      readonly hostCountry: string;
    }
  | {
      readonly kind: 'foundationLost';
      readonly at: number;
      readonly hostCountry: string;
    }
  | {
      readonly kind: 'outpostDisabled';
      readonly at: number;
      readonly hostCountry: string;
    }
  /**
   * **Ce que le large a pris** (règle 4 du 18/09). Le lieu est un point : au large il n'y a pas
   * de pays à nommer, et les degrés sont le nom d'une place qui n'en a pas.
   */
  | {
      readonly kind: 'drownedAtSea';
      readonly at: number;
      readonly point: { readonly lon: number; readonly lat: number };
      readonly men: number;
      readonly machines: number;
      /** L'engagement dont la dépêche attend la scène (#513) ; absent d'une dépêche d'avant. */
      readonly combatId?: string;
    }
  /**
   * **Un avant-poste qui a grandi** (précision du 15/09). Chez le seul propriétaire : ce qu'un
   * point élargi change se **relève** — sa portée entre dans celles de qui regarde — il ne
   * s'annonce pas (ADR 0005).
   */
  | {
      readonly kind: 'outpostRaised';
      readonly at: number;
      readonly hostCountry: string;
      readonly regionName: string | null;
      readonly level: number;
      /** La spécialisation choisie avec le niveau 2 (ADR 0037 §3). */
      readonly specialty?: Specialty;
    }
  /** **Le point a changé de spécialisation** (ADR 0037 §7). Chez le seul propriétaire. */
  | {
      readonly kind: 'outpostRespecialized';
      readonly at: number;
      readonly hostCountry: string;
      readonly regionName: string | null;
      readonly specialty: Specialty;
    }
  /**
   * **Le point démantelé** (décision du 16/09). Chez lui seul : ce qu'un adversaire en apprend,
   * il l'apprend de sa carte, qui perd une couleur — et il ne l'apprend qu'en regardant (§5).
   */
  | {
      readonly kind: 'outpostDismantled';
      readonly at: number;
      readonly hostCountry: string;
      readonly level: number;
      readonly buildings: number;
    }
  /**
   * **Ce que la couleur a coupé, et rendu** (ADR 0020 §6). Le compte de sites, jamais leur
   * liste : la ligne du journal dit qu'il faut aller voir, la carte « à faire maintenant » dit
   * lesquels, et une dépêche qui les nommerait serait une seconde source à tenir d'accord.
   */
  | {
      readonly kind: 'productionCut';
      readonly at: number;
      readonly sites: number;
      readonly hostCountry: string;
      readonly narvik?: true;
    }
  | {
      readonly kind: 'productionRestored';
      readonly at: number;
      readonly sites: number;
      readonly hostCountry: string;
    }
  /**
   * A thread, a place, a heading — and nothing a sentry could not honestly report (fiche 04).
   * The detector is the fourth, and it is a fact about the reader's own board: naming what of
   * his caught the column says nothing whatsoever about the column.
   */
  | {
      readonly kind: 'movementSighted';
      readonly at: number;
      readonly hostCountry: string;
      readonly headingDegrees: number;
      readonly detector: Detector;
      readonly detectorRegion: string | null;
    }
  /** La sœur immobile de la précédente (ADR 0024 §1) : un camp, un endroit, et pas de cap — un
   *  camp ne va nulle part, et c'est tout ce qui les sépare. */
  | {
      readonly kind: 'campSighted';
      readonly at: number;
      readonly hostCountry: string;
      readonly detector: Detector;
      readonly detectorRegion: string | null;
    }
  | {
      readonly kind: 'firedDry';
      readonly at: number;
      readonly hostCountry: string;
      readonly troops?: number;
    }
  | ({
      readonly kind: 'tourWaiting';
      readonly at: number;
      readonly role: UnitRole;
    } & TourWait)
  | {
      readonly kind: 'patrolEnded';
      readonly at: number;
      readonly role: UnitRole;
      readonly why: PatrolEnd;
      readonly hostCountry: string;
    }
  | {
      readonly kind: 'tourEnded';
      readonly at: number;
      readonly role: UnitRole;
      readonly why: TourEnd;
    }
  /** **Une tournée roule au pas** (ADR 0041 §4) : le plein manque, elle part quand même. */
  | { readonly kind: 'tourCrawling'; readonly at: number; readonly role: UnitRole }
  /** **Le tas d'une exploitation est plein** (#555) : elle s'arrête jusqu'au prochain passage. */
  | {
      readonly kind: 'heapFull';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly resource: ResourceKey;
      readonly amount: number;
    }
  /** **Le retour d'une tournée qui a ramassé** (ADR 0041 §2) : versé, resté à bord, sites sautés. */
  | {
      readonly kind: 'harvestReturned';
      readonly at: number;
      readonly delivered: ResourceAmounts;
      readonly kept: ResourceAmounts;
      readonly skipped: number;
    }
  /** **La mise en service de la récolte rapportée** (ADR 0041) : la règle nouvelle, dite une fois. */
  | { readonly kind: 'harvestCommissioned'; readonly at: number }
  | {
      readonly kind: 'supplyDelivered';
      readonly at: number;
      readonly hostCountry: string;
      readonly delivered: SupplyLoad;
      readonly kept: SupplyLoad;
      /** Au dépôt d'un autre, par le Prêt-bail (ADR 0039 §3). */
      readonly abroad?: true;
    }
  /** **Un Prêt-bail reçu** (ADR 0039 §3) : la nation qui a livré, et ce qu'elle a livré. */
  | {
      readonly kind: 'lendLeaseReceived';
      readonly at: number;
      readonly nation: string;
      readonly hostCountry: string;
      readonly delivered: SupplyLoad;
    }
  | {
      readonly kind: 'airdropped';
      readonly at: number;
      readonly hostCountry: string;
      readonly delivered: SupplyLoad;
      readonly kept: SupplyLoad;
      readonly squad?: boolean;
    }
  /** Blitz : la cible poursuivie est sortie de notre vue (B18). */
  | { readonly kind: 'pursuitLost'; readonly at: number; readonly hostCountry: string }
  /**
   * Les trois dépêches du leurre ont quitté cette union le 29/08/2026, avec le leurre lui-même.
   * Leurs littéraux restent dans le validateur Convex le temps d'un wipe, et `convex/view.ts`
   * ne sert plus les lignes déjà écrites — rien de ce que le client reçoit ne les porte.
   */
  | {
      readonly kind: 'columnFoundNothing';
      readonly at: number;
      readonly movementType: 'attack' | 'raid';
      readonly hostCountry: string;
      readonly troops: number;
      /** **Ce que la colonne a trouvé debout sans personne pour le garder**, et rien qu'elle
       *  n'ait déjà relevé (`surveyedInstallations`) : l'attaque ne vise pas un bâtiment, et sans
       *  cette clé la dépêche laissait le joueur devant « n'a trouvé personne » alors qu'un ordre
       *  l'attendait sur le mât d'à côté. Absente, la dépêche ne dit rien de plus qu'avant. */
      readonly installation?: BuildingKey;
    }
  /** La fin d'une saison sans horloge : son fondateur l'a close. Aucun vainqueur ne
   *  l'accompagne, et le journal n'en désigne donc aucun (`seasons.conclude`). */
  | { readonly kind: 'seasonClosed'; readonly at: number }
  /** Une capitulation, et la main qu'elle passe (`convex/players.ts`, `surrender`). Publiques
   *  toutes les deux : elles changent la table, elles ne relèvent d'aucun brouillard. */
  | { readonly kind: 'playerSurrendered'; readonly at: number; readonly nation: string }
  | {
      readonly kind: 'playerEliminated';
      readonly at: number;
      readonly nation: string;
      readonly by?: string;
      /** En Mondiale, ce qu'il tenait est passé au siège irrégulier (M16). */
      readonly irregulars?: true;
    }
  /** **Un QG tombé en Mondiale** (ADR 0048) : son joueur reste en guerre. `by` au tombé et au
   *  preneur, `raiseAt` (l'heure où la relève s'ouvre) au tombé seul. */
  | {
      readonly kind: 'hqFallen';
      readonly at: number;
      readonly nation: string;
      readonly by?: string;
      readonly raiseAt?: number;
    }
  /** **Son QG relevé** (ADR 0048 §3), et l'heure où la relève s'ouvre (`homeHeld` : sol tenu). */
  | { readonly kind: 'hqRaised'; readonly at: number; readonly nation: string }
  | { readonly kind: 'hqRaiseOpen'; readonly at: number; readonly homeHeld?: true }
  | { readonly kind: 'commandTransferred'; readonly at: number; readonly nation: string }
  /** Un point stratégique change de teneur (P2) : public, chez toute la table. */
  | {
      readonly kind: 'pointTaken';
      readonly at: number;
      readonly key: StrategicPointKey;
      readonly nation: string;
      /** Les points que le preneur tient après la prise (#442) ; absent des dépêches d'avant. */
      readonly held?: number;
      /** Hong Kong : la copie de son teneur seul, avec le détenteur d'avant (absent : neutre). */
      readonly hongKong?: true;
      readonly from?: string;
      /** Le teneur d'avant (#702) : `null` s'il était neutre ; absent des dépêches d'avant. */
      readonly former?: string | null;
    }
  /** **Hong Kong lit une capture** de bâtiment ou d'avant-poste : qui, quoi, où. */
  | {
      readonly kind: 'captureDispatch';
      readonly at: number;
      readonly nation: string;
      readonly from?: string;
      readonly site: CaptureSite;
      readonly regionName: string | null;
    }
  | {
      readonly kind: 'pointsDrawn';
      readonly at: number;
      readonly keys?: ReadonlyArray<StrategicPointKey>;
    }
  | {
      readonly kind: 'raceStarted';
      readonly at: number;
      readonly leaderNation: string;
      readonly endsAt: number;
    }
  | {
      readonly kind: 'raceReminder';
      readonly at: number;
      readonly leaderNation: string;
      readonly endsAt: number;
      readonly hoursLeft: number;
    }
  | { readonly kind: 'narvikLost'; readonly at: number }
  /** **Dakar** (P11) : le dépôt d'un avant-poste pris à son teneur brûle ; chaque camp le lit. */
  | {
      readonly kind: 'depotBurned';
      readonly at: number;
      readonly side: 'capturer' | 'holder';
      readonly country: string;
      readonly lost: SupplyLoad;
    }
  /** Istanbul (P11) : au teneur, le télégramme lu ; aux correspondants, le fait sans le texte. */
  | {
      readonly kind: 'readAtIstanbul';
      readonly at: number;
      readonly from: string;
      readonly to: string;
      readonly text?: string;
    }
  /** **Une édition a paru, et voici mon rang.** Aucun score, et surtout aucun de ceux des
   *  autres : la table se lit à la page de presse, la dépêche dit seulement qu'elle a paru. */
  | { readonly kind: 'editionPublished'; readonly at: number; readonly rank: number }
  | {
      readonly kind: 'lootTaken';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly loot: ResourceAmounts;
    }
  | {
      readonly kind: 'sitePlundered';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly taken: ResourceAmounts;
      readonly storageLost: ResourceAmounts;
      /** Dakar : ce que le pillage lui a laissé par ressource. */
      readonly spared?: number;
    }
  | {
      readonly kind: 'siteSabotaged';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
    }
  /** L'expédition est arrivée devant un relevé périmé : le bâtiment n'est plus debout (`gone`)
   *  ou un autre l'a mis à l'arrêt avant elle (`disabled`). Elle rentre à vide. */
  | {
      readonly kind: 'expeditionFoundNothing';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly reason: 'gone' | 'disabled' | 'sealed';
    }
  | {
      readonly kind: 'buildingStruck';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly integrity: 'damaged' | 'disabled';
      readonly restoresAt: number;
      readonly storageLost?: ResourceAmounts;
    }
  | {
      readonly kind: 'strikeDelivered';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly notch: 'damaged' | 'disabled' | null;
      readonly destroyed: number;
      readonly combatId: string | null;
    }
  | {
      readonly kind: 'strikeFoundNothing';
      readonly at: number;
      readonly building: BuildingKey;
      readonly regionName: string;
      readonly reason: 'gone' | 'disabled' | 'immune';
    }
  | { readonly kind: 'lootLost'; readonly at: number; readonly loot: ResourceAmounts }
  | {
      readonly kind: 'lootRecovered';
      readonly at: number;
      readonly hostCountry: string;
      readonly loot: ResourceAmounts;
    }
  | {
      readonly kind: 'lootCollected';
      readonly at: number;
      readonly hostCountry: string;
      readonly loot: ResourceAmounts;
    }
  /** **La caisse n'était plus là** (#279) : la colonne rentre à vide. */
  | {
      readonly kind: 'lootCrateGone';
      readonly at: number;
      readonly hostCountry: string;
    }
  | {
      readonly kind: 'lootDelivered';
      readonly at: number;
      readonly regionName: string;
      readonly delivered: ResourceAmounts;
      readonly lost: ResourceAmounts;
    }
  | {
      readonly kind: 'objectiveRevealed';
      readonly at: number;
      readonly objective: string;
      readonly hostCountry: string;
      readonly regionName: string;
    }
  | {
      readonly kind: 'objectiveTaken';
      readonly at: number;
      readonly objective: string;
      readonly hostCountry: string;
      readonly regionName: string;
    }
  | { readonly kind: 'objectiveGap'; readonly at: number; readonly nations: ReadonlyArray<string> }
  | ({
      readonly at: number;
      readonly side: 'capturer' | 'defender';
      readonly site: CaptureSite;
      readonly regionName: string | null;
    } & (
      | { readonly kind: 'captureStarted'; readonly completesAt: number }
      | { readonly kind: 'captureSucceeded' }
      | {
          readonly kind: 'captureCancelled';
          readonly reason?: 'left' | 'gone' | 'starving';
        }
    ));

/**
 * **Une capture qui me regarde** (14/10) — que je la mène ou qu'elle vise un de mes sites. Côté
 * défenseur, il n'y a structurellement aucun champ pour celui qui capture. L'horloge est celle du
 * serveur (`src/domain/capture.ts`) : la carte l'interpole, elle ne la recalcule pas.
 */
export type CaptureView = {
  readonly id: string;
  readonly side: 'capturer' | 'defender';
  readonly target: { readonly kind: 'building' | 'outpost' | 'point'; readonly id: string };
  readonly site: CaptureSite;
  readonly regionName: string | null;
  readonly point: LonLat;
  readonly clock: CaptureClock;
  readonly completesAt: number;
  /** Arrêtée faute d'infanterie : servie au seul capteur, pour qu'il la relance. */
  readonly stoppedAt: number | null;
  /** **Due, mais le capteur a faim** (ADR 0044) : gelée à 100 %, elle aboutit au retour des vivres.
   *  Absent, elle court. */
  readonly suspended?: boolean;
};

/** Le site d'une capture tel que les deux camps le nomment — jamais celui qui capture. */
type CaptureSite =
  | { readonly kind: 'building'; readonly building: BuildingKey; readonly regionId: string }
  | { readonly kind: 'outpost'; readonly hostCountry: string; readonly level: number }
  | { readonly kind: 'point'; readonly key: StrategicPointKey };

/** The server serves `place` on every notice; fixtures may leave it out. */
export type Notice = NoticeBody & { readonly place?: MapPlace | null };

export type MapPlace = { readonly lon: number; readonly lat: number };

export type JournalDispatch = {
  /** The hour it happened, kept beside its French form: the banner counts against
   *  `journalReadAt` and the merge orders by it, and neither can read a formatted string. */
  readonly at: number;
  readonly t: string;
  readonly severity: DispatchSeverity;
  /** Ce que la marge tamponne — la sorte, à côté de la gravité et jamais déduite d'elle. */
  readonly kind: DispatchKind;
  readonly text: string;
  /** Read is not a per-dispatch flag anywhere: it is `at > journalReadAt`, decided once here. */
  readonly unread: boolean;
  readonly remaining: string | null;
  readonly resolutionAt: string | null;
  /** **Le compte rendu d'où sort une dépêche de combat**, et `null` pour toute autre : c'est ce
   *  qu'ouvre l'adresse d'une notification d'attaque (`report`), sans relire la phrase. */
  readonly combat: CombatReport | null;
  /** Where it happened, for « Localiser »; `null` for what happened nowhere. */
  readonly place: MapPlace | null;
  /** **Le combat dont la scène précède cette dépêche** (#513) : la carte la retient tant qu'elle
   *  le joue (`withoutHeld`). Absent de toute autre dépêche. */
  readonly scene?: string;
  /** **Ce qu'une livraison a versé au dépôt** : les pastilles qui volent du transport le lisent
   *  ici, jamais dans la phrase. Absent de toute autre dépêche. */
  readonly delivered?: SupplyLoad;
  /** **Un largage** (#508) : ce qu'a rendu le paquet, que la carte joue et que le tampon dit.
   *  Absent de toute autre dépêche. */
  readonly airdrop?: { readonly delivered: boolean; readonly squad: boolean };
  /** **Un chantier achevé**, que `construction` ne distingue pas d'un annulé ou d'un rasé : le
   *  front le sonne (#405). Absent de toute autre dépêche. */
  readonly built?: true;
  /** **Une Guerre éclair restée sur place** (ADR 0039 §6) : ce que dit la pièce de ces troupes,
   *  tant qu'elles s'y tiennent. Absent de toute autre dépêche. */
  readonly stood?: {
    readonly text: string;
    readonly reread: string;
    readonly troopIds: ReadonlyArray<string>;
  };
  /** **Un des Sept a changé de mains** (#442) : lequel, à qui, et combien il en tient — le cachet
   *  des Sept. Absent de toute autre dépêche, et d'une prise d'avant le compte. */
  readonly point?: {
    readonly key: StrategicPointKey;
    readonly nation: string;
    readonly held: number;
    /** **Le teneur d'avant** (#702) : la flamme du rejeu descend à son encre. `null` : il était
     *  neutre ; absent : la dépêche d'avant ne le dit pas. */
    readonly from?: string | null;
  };
};

export type SeasonVerdict = {
  readonly reason: VerdictReason;
  /** `null` à égalité. */
  readonly winnerNation: string | null;
  /** Le revenu du vainqueur, quand c'est l'horloge qui a tranché. */
  readonly perMinute: number | null;
};

/** **La fin de la saison** : quand, et la nation qui l'a prise — `null` tant qu'elle se joue. */
export type SeasonOutcome = {
  readonly concludedAt: number | null;
  readonly winnerNation: string | null;
};

/** **Le compte à rebours de la course aux Sept** (M1, P3) : public, comme les points. */
export type RaceCountdown = { readonly leaderNation: string; readonly endsAt: number };

/**
 * **L'absence du fondateur, servie près du seuil seulement.** Aucune identité, aucune date de
 * connexion : une durée écoulée et l'heure à laquelle le doyen pourra clore. Un joueur ordinaire
 * n'a pas de jumeau de ce type — servir « vu il y a 3 h » pour un adversaire dirait quand le
 * frapper (ADR 0005).
 */
export type FounderAbsence = {
  readonly hours: number;
  readonly concludeOpensAt: number;
} | null;

/**
 * **La dernière édition du classement — un relevé daté, jamais l'état** (contrat de vue 07,
 * `propositions/classement-bareme.md`). L'écran ne bouge pas entre deux éditions, et c'est ce
 * type qui le garantit : rien ici n'est calculable depuis le plateau, tout vient d'une ligne
 * écrite à une heure donnée.
 *
 * **Le cloisonnement est dans la forme.** `mine` porte les cinq chiffres ; `PressLine` en porte
 * trois, et n'a structurellement ni `industry` ni `military` — on ne peut pas les afficher par
 * distraction, exactement comme un arc adverse n'a pas de composition (convention §8).
 */
export type PressEdition = {
  /** L'heure du relevé — la manchette l'imprime, à la seconde, comme partout ailleurs. */
  readonly at: number;
  /** `null` sur une édition finale : plus rien ne suit. */
  readonly next: number | null;
  readonly final: boolean;
  /** `null` pour un siège entré après la dernière édition : il paraîtra à la prochaine. */
  readonly mine: PressOwnLine | null;
  readonly others: ReadonlyArray<PressLine>;
};

/** Ce qu'on lit d'un autre joueur, et rien de plus (décision 80) : le général est exact, il ne
 *  se décompose pas. */
export type PressLine = {
  readonly playerId: string;
  readonly nickname: string;
  readonly nation: string | null;
  readonly rank: number;
  /** La part du théâtre, en pour cent — jamais un compte de régions. */
  readonly territory: number;
  readonly general: number;
  readonly deeds: number;
  readonly defeated: boolean;
};

/** Ma ligne : la même, plus le détail que je suis seul à lire, plus la variation depuis
 *  l'édition précédente — `null` à la première, où il n'y a rien à comparer. */
export type PressOwnLine = Omit<PressLine, 'playerId' | 'general'> & {
  readonly industry: number;
  readonly military: number;
  readonly general: number;
  readonly since: number | null;
  readonly delta: PressDelta | null;
};

type PressDelta = {
  readonly territory: number;
  readonly industry: number;
  readonly military: number;
  readonly deeds: number;
  readonly general: number;
};

export type PlayerView = {
  readonly season: {
    readonly number: number;
    /** `null` = sans horloge : aucun écran n'affiche alors de compte à rebours, et la saison se
     *  clôt à la main (révision du 27/08 de l'ADR 0017). */
    readonly durationHours: number | null;
    readonly elapsedHours: number;
    /** Combien d'heures dure la capture d'un QG de Mondiale (réglage du salon, M15). */
    readonly hqCaptureHours: number;
    readonly players: number;
    readonly playableRegion: string;
    readonly outcome: SeasonOutcome;
    /** `null` tant que personne ne tient quatre des Sept, et en Blitz. */
    readonly race: RaceCountdown | null;
    /** **Pourquoi la saison s'est conclue** (B10, B11, M1, M12), `null` tant qu'elle se joue :
     *  l'édition finale le dit en manchette. */
    readonly verdict: SeasonVerdict | null;
  };
  readonly me: {
    readonly nation: string;
    /** Le fondateur, et lui seul, clôt une saison sans horloge (`seasons.conclude`). C'est le
     *  seul pouvoir que le plateau réserve à un joueur plutôt qu'à une nation. */
    readonly creator: boolean;
    /** **Le bouton « clore la saison » existe ou n'existe pas** — servi par la fonction que la
     *  mutation lit (ADR 0015), jamais dérivé de `creator` : le doyen l'obtient quand le
     *  fondateur ne revient plus, sans que le titre bouge. */
    readonly mayConclude: boolean;
    /** **Le fondateur n'est plus là, et la porte approche** (`FOUNDER_ABSENCE_HOURS`). `null`
     *  partout ailleurs, ce qui est l'état normal : une ligne, pas une surface. C'est la seule
     *  forme sous laquelle une présence sort du serveur, et elle ne concerne que lui. */
    readonly founderAbsence: FounderAbsence;
    /** **Il a déposé les armes : il observe.** Le seul champ que l'interface lit pour retirer
     *  ses boutons — la vue elle-même est inchangée, portée par ses détecteurs restants
     *  (décision 47a). Rien ici ne se déduit d'une capacité : réduit n'est pas défait. */
    readonly defeated: boolean;
    /** **Son QG de départ est tombé, à cette heure** (Blitz) ; `null` s'il n'est pas éliminé —
     *  une capitulation n'en écrit pas. */
    readonly eliminatedAt: number | null;
    /** **L'heure où son QG est tombé** (Mondiale, ADR 0048), `null` s'il tient le sien. */
    readonly hqFellAt: number | null;
    readonly homePosition: LonLat;
    /** **La capitale de 1940**, servie pour une seule chose : cadrer le plateau d'un joueur qui
     *  n'a pas encore posé son quartier général (décision 1b du 13/09) — sans lui, la carte
     *  s'ouvre sur le monde entier et le joueur va chercher son pays. `null` sans drapeau. */
    readonly capitalPoint: LonLat | null;
    /** Where the board opens: the theatre's centre in a Blitz, the capital otherwise. Read by the
     *  opening frame only — the return-home path stays on `capitalPoint`. */
    readonly openingPoint: LonLat | null;
    readonly ink: string;
    readonly asset: Asset | null;
    readonly progress: number;
    readonly restWindow: string;
    readonly resources: Readonly<Record<ResourceKey, Resource>>;
    /** **Les fonds de la Blitz** à `loadedAt`, et leur débit par minute ; `null` en Mondiale. */
    readonly funds: { readonly stock: number; readonly perMinute: number } | null;
    readonly slots: {
      readonly total: number;
      readonly used: number;
      /** Combien de mouvements maritimes tiennent un slot ou en tiendraient un sans **Halifax**. */
      readonly maritime?: number;
      /** **Halifax** est à moi : un mouvement maritime à la fois ne prend pas de slot. */
      readonly halifax?: boolean;
    };
    /** Zero until the headquarters is built — and until then nothing else can be. */
    readonly hqLevel: number;
    /**
     * **Ma recherche** (ADR 0028 §5) : les cartes acquises, et celle que mon QG porte — elle
     * attend (`since: null`) quand le QG manque. Jamais servie qu'à moi : l'adversaire ne la
     * devine qu'en relevant mes pièces.
     */
    readonly research: {
      readonly researched: ReadonlyArray<ResearchCard>;
      readonly running: RunningResearch | null;
      /** Les cartes qui attendent leur tour derrière `running`, deux au plus. */
      readonly queue: ReadonlyArray<ResearchCard>;
    };
    /**
     * The buildings the season still owes, in placement order — placed for nothing and at
     * once, wherever the player decides. Empty once the foundation stands.
     *
     * **Une dette est un couple**, jamais une clé seule : la mine due pour le fer ne s'acquitte
     * que sur une région de fer, et celle du charbon sur du charbon. `deposit: null` est la
     * dette que le sol ne nomme pas — le quartier général, première de la liste depuis la
     * décision 1b du 13/09, et la seule qui s'acquitte où le joueur veut.
     */
    readonly foundation: ReadonlyArray<{
      readonly key: BuildingKey;
      readonly deposit: DepositKey | null;
    }>;
    readonly buildings: ReadonlyArray<Building>;
    /** **La réserve de l'Évacuation industrielle** (ADR 0039 §5) : un niveau par type, le plus
     *  haut rasé ; vide sans l'atout. */
    readonly evacuated: ReadonlyArray<{ readonly key: BuildingKey; readonly level: number }>;
    readonly chains: ReadonlyArray<ChainView>;
    readonly extraction: ReadonlyArray<ExtractionSiteView>;
    /** **Narvik** : la part que produit une exploitation coupée du réseau, 0 sans le point
     *  (`outputShareOf`). */
    readonly unlinkedShare: number;
    readonly regions: ReadonlyArray<RegionView>;
    /** The first running site — the one the banner counts down. The ones behind it
     *  wait in `constructionQueue`. */
    readonly construction: RunningWork | null;
    /** The rest of the queue in build order, all waiting. */
    readonly constructionQueue: ReadonlyArray<QueuedWork>;
    readonly armyPresent: Stack;
    readonly armyInTransit: Stack;
    readonly troops: ReadonlyArray<TroopView>;
    /** **Les points où un butin est posé**, tel que le serveur le lit pour dissoudre une
     *  escouade : de quoi dire le refus avant le clic (`disbandRefusalOf`). */
    readonly lootPoints: ReadonlyArray<{ readonly lon: number; readonly lat: number }>;
    /** Shared stationed loads are grouped once by their connected carrier set. */
    readonly stationedCargo: ReadonlyArray<{
      readonly troopIds: ReadonlyArray<string>;
      readonly stationedAt: TroopStation;
      readonly cargo: CargoView;
    }>;
    /**
     * **Les bâtiments de projection qui ont un lot en main** — leurs identifiants, jamais leur
     * file : « à faire maintenant » demande si une caserne tourne, pas ce qu'elle forme, et la
     * file complète a sa propre query (`troops.workshop`). Servi plutôt que déduit ici, parce
     * qu'une caserne qui vient de livrer n'est pas une caserne occupée.
     */
    readonly recruiting: ReadonlyArray<string>;
    readonly outposts: ReadonlyArray<OutpostView>;
    readonly upkeep: UpkeepView;
    /**
     * **The army has nothing left to eat.** Nothing dies of it and nothing is lost: the reserve
     * floors at zero and the recruitment queues stop until the food comes back
     * (`consommation-continue.md` D3). The combat prompt will read it for its own malus; nothing
     * reads it for that yet.
     */
    readonly starving: boolean;
  };
  /** Level-one price list, served by the server: balance numbers have one home, `constants.ts`. */
  readonly buildCatalog: Readonly<Record<BuildingKey, BuildSpec>>;
  /**
   * **Ce que fonder coûte, et combien de temps le chantier tient** (révision du 15/09 de
   * l'ADR 0020 §10). `outpost` n'est pas une clé de bâtiment — rien ne se pose sous ce nom —,
   * donc elle ne peut pas voyager dans le catalogue ; elle voyage à côté, servie pour la même
   * raison que lui : les nombres d'équilibrage ont une seule maison, `convex/constants.ts`.
   *
   * C'est ce que la rose annonce avant de confirmer : un prix et une durée, sur la branche
   * elle-même, parce que c'est ce qui décide du clic.
   */
  readonly outpostFoundation: { readonly cost: Cost; readonly minutes: number };
  /**
   * **Ce qu'un niveau d'entrepôt ajoute aux huit plafonds** (stockage unifié, 09/09). Servi
   * plutôt que recopié : la popin qui annonce
   * l'écrêtage d'un entrepôt rasé et le serveur qui l'applique doivent soustraire le **même**
   * nombre, et une copie cliente est exactement la façon dont ils cessent d'être un seul.
   */
  readonly storageCapPerLevel: number;
  /** Installation identities frozen in the observer's last regional survey. */
  readonly surveyedInstallations: ReadonlyArray<{
    readonly id: string;
    readonly key: Exclude<BuildingKey, 'depot'>;
    readonly regionId: string;
    /** Where it stood when seen (ADR 0029): its mast, and the point a capture marches at. */
    readonly point: LonLat;
    /** Entrepôt du teneur de Dakar : ce qu'un pillage laisse par ressource (`sparedPerResourceOf`),
     *  absent quand c'est le plancher commun. Le stock lui-même ne se relève pas. */
    readonly spared?: number;
    /** **Mis hors service par moi** (#279) : ses scellés jusqu'à cette heure, lus dans mes propres
     *  rapports de pillage. Absent ailleurs : le relevé ne dit pas l'état d'un site. */
    readonly sealedUntil?: number;
  }>;
  /**
   * **Les avant-postes étrangers que son relevé garde** (ADR 0039 §3) : id, point et pays hôte,
   * ni niveau, ni dépôt, ni nation. Tout ordre sur lui — attaque, raid, capture, et le Prêt-bail
   * américain qui y livre — se vise à ce relevé, jamais à l'avant-poste vivant (`aimOf`) ; les
   * autres nations s'y voient dire le refus de livrer avant le lâcher.
   */
  readonly surveyedOutposts: ReadonlyArray<{
    readonly id: string;
    readonly regionId: string;
    readonly point: LonLat;
    readonly hostCountry: string;
  }>;
  /** Observer-owned ledger only; no crate truth or expiry crosses this boundary. */
  readonly lootSightings: ReadonlyArray<{
    readonly id: string;
    readonly point: LonLat;
    readonly loot: ResourceAmounts;
    readonly seenAt: number;
    readonly present: boolean;
    readonly current: boolean;
  }>;
  readonly arcs: ReadonlyArray<ArcView>;
  readonly camps: ReadonlyArray<CampView>;
  /**
   * **Les objectifs neutres, entiers et pour tout le monde** (objectifs neutres, 17/09/2026) —
   * la seule part de cette vue qui soit publique par décision plutôt que par relevé. Elle porte
   * un lieu, un archétype et ce qu'il reste au dépôt ; **il n'y a pas de champ pour la garnison**,
   * et c'est la forme qui tient la règle : on sait où aller, pas ce qu'on y trouvera. Ce qui la
   * tient se relève comme toute force posée (ADR 0024 §1), dans `camps`.
   */
  readonly objectives: ReadonlyArray<ObjectiveView>;
  /** Vide en Blitz, et sur une Mondiale d'avant les points. */
  readonly strategicPoints: ReadonlyArray<StrategicPointView>;
  /** Blitz ou Mondiale : la durée d'une capture, et la plage de repos, en dépendent. */
  readonly mode: SeasonMode;
  /** Le théâtre d'une Blitz, `null` en Mondiale. */
  readonly theatre: string | null;
  /** **Les bâtiments neutres d'une Blitz**, publics et sans garnison ; vide en Mondiale. */
  readonly neutralSites: ReadonlyArray<{
    readonly id: string;
    readonly key: Exclude<BuildingKey, 'depot'>;
    readonly regionId: string;
    readonly point: LonLat;
  }>;
  readonly captures: ReadonlyArray<CaptureView>;
  /** **La dernière édition parue, `null` avant la première.** Servie, jamais recalculée : c'est
   *  la seule surface du jeu qui affiche délibérément une donnée périmée, et c'est le sujet. */
  readonly press: PressEdition | null;
  readonly journal: ReadonlyArray<JournalDispatch>;
  /** La dernière fermeture du journal, et la fin du dernier rejeu d'absence (#439) : `null`
   *  avant la première. */
  readonly journalReadAt: number | null;
  readonly absenceTourAt: number | null;
  /** The last opening of the personal board, `null` before the first: what its harvest reads. */
  readonly boardRead: BoardRead | null;
  /** **Mes premiers pas** (ADR 0027 §2), gardés par ma place. */
  readonly firstSteps: FirstSteps;
  readonly opponents: ReadonlyArray<Opponent>;
  readonly coverage: { readonly visible: number; readonly total: number };
  readonly loadedAt: number;
};

export function currentStock(resource: Resource, loadedAt: number, now: number): number {
  const raw = resource.stock + (resource.ratePerHour * Math.max(0, now - loadedAt)) / 3_600_000;
  /**
   * **The ceiling bounds what comes in, never what is held** — the same bar as the settlement's
   * `held` (`settleStocks`), and it has to be the same one: the opening kit hands out more steel
   * than a nation without a warehouse can store, so clipping the display to the ceiling showed a
   * player 400 acier while the server held a thousand of it, pinned and unable to move. He
   * read that as a mine producing nothing.
   *
   * A net rate goes negative the day an army eats more than its farms grow, and the client
   * extrapolates it between two readings like any other: the floor is the same one the
   * settlement applies, so the strip never counts down past empty.
   */
  const held = Math.max(resource.cap, resource.stock);
  /** **Le seul arrondi d'un stock affiché** (#167) : la réglette, la bande, les tickets et les
   *  prix lisent ce chiffre-ci, sans le rarrondir. */
  return Math.max(0, Math.floor(Math.min(held, raw)));
}

export function currentMinutes(minutesLeft: number, loadedAt: number, now: number): number {
  return Math.max(0, minutesLeft - Math.max(0, now - loadedAt) / 60_000);
}

/** **Ce qui reste au chantier qui court** : figé sous un QG désactivé, son reste ne décompte pas. */
export const workMinutesLeft = (
  work: { readonly minutesLeft: number; readonly frozen?: true | undefined },
  loadedAt: number,
  now: number,
): number =>
  work.frozen === true ? work.minutesLeft : currentMinutes(work.minutesLeft, loadedAt, now);

/**
 * **Le jour de la saison, compté depuis un** : la vingt-cinquième heure ouvre le jour 2. Sans
 * horloge il n'y a pas de « sur n » — le jour se compte encore, la fin ne se promet pas — et une
 * saison qui déborde de sa durée reste à son dernier jour.
 */
export function seasonDayOf(season: PlayerView['season']): {
  readonly day: number;
  readonly totalDays: number | null;
} {
  const totalDays = season.durationHours === null ? null : Math.ceil(season.durationHours / 24);
  const elapsedDay = Math.floor(season.elapsedHours / 24) + 1;
  return { day: totalDays === null ? elapsedDay : Math.min(totalDays, elapsedDay), totalDays };
}

/**
 * **La fin d'un lot se date au débit qu'il tiendra.** `perHour` est le débit réglé sur l'heure
 * qui vient, et la fin d'un lot le borne — trois unités restantes sur une ligne qui en fait trois
 * à l'heure se lisent une à l'heure, et le compte à rebours triplerait. Une ligne qui tourne
 * tourne au nominal ; seule une ligne bridée se date à ce qu'elle a tenu. `null` quand rien ne
 * court, ou que rien n'avance : on ne date pas un lot arrêté.
 */
export function lotFinishesAt(chain: ChainView, loadedAt: number): number | null {
  const { order } = chain;
  if (order === null || order.produced >= order.ordered) return null;
  const rate = chain.state === 'running' ? chain.nominalPerHour : chain.perHour;
  if (rate <= 0) return null;
  return loadedAt + ((order.ordered - order.produced) / rate) * 3_600_000;
}
