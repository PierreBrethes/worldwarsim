/**
 * The single French translation table. Code speaks English (identifiers, ids, error codes);
 * every string a player reads comes from here. The game ships in French only for now — no
 * runtime language switch, so components import `fr` directly and stay fully typed.
 *
 * Pure constants and functions: the domain layer may import this module — it pulls no React,
 * no Convex, no DOM.
 */
import countryNames from '../../public/country-names.json';
import type { ErrorCode } from '../../convex/errors';
import {
  BAKU_REFUEL_MS,
  BASE_CAP,
  depotCapacity,
  FORT_SLOWDOWN_MULTIPLIER,
  FOUNDATION_NATIONAL_LEVELS,
  DAKAR_SPARED_PER_RESOURCE,
  DETECTION_RANGE_KM,
  NARVIK_UNLINKED_SHARE,
  LISTENING_STATION_RADIUS_KM,
  OUTPOST_REACH_KM_BY_LEVEL,
  outpostReachKm,
  SINGAPORE_FUEL_DISCOUNT_PCT,
  sightingReachKm,
} from '../../convex/constants';
import { isNation, NATION_BY_ADM0 } from '../domain/nations';
import type { Asset } from '../domain/nation-assets';
import { LIFT_CAPACITY, LIFT_COST, tierLabel } from '../domain/troops';
import { levelGain } from '../domain/level-speed';
import { effectiveSpecialty, lookoutKmOf, type Specialized } from '../domain/outposts';
import type {
  AimVerdict,
  OutpostRaiseHold,
  SpecialtyRefusal,
  UpgradeHold,
} from '../domain/construction';
import type { DispatchKind, Faced, PatrolEnd, TourEnd } from '../domain/player-view';
import type { TagTour } from '../domain/cargo-tag';
import type { Offered } from '../domain/tour-sheet';
import type { SeasonMode } from '../domain/season-mode';
import type { JoinRefusal } from '../domain/off-season';
import type { VerdictReason } from '../domain/blitz';
import type { TheatreId } from '../domain/theatres';
import { RACE_TO_WIN, type StrategicPointKey } from '../domain/strategic-points';
import type { ReplayStep } from '../domain/replay';
import type { CombatProfile } from '../domain/combat';
import type { StatKey } from '../domain/stat-sheet';
import { PROFILE_UNITS } from '../domain/gunnery';
import { buttonOfRole, type MouseMapping } from '../domain/mouse-mapping';
import type { LandPace } from '../domain/routing';
import type {
  BuildingKey,
  DepositKey,
  Detector,
  Medium,
  MovementType,
  Nation,
  RegionType,
  ResearchCard,
  ResourceKey,
  Specialty,
  ChosenSpecialty,
  UnitRole,
} from '../domain/ids';

const NUMBER_WORDS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
];
/** Un petit nombre en toutes lettres, comme un télégramme et une manchette l'écrivent. */
const spelled = (count: number): string => NUMBER_WORDS[count] ?? num(count);

const PLACE_OF: Readonly<Record<string, string>> = {
  Europe: 'd’Europe',
  Méditerranée: 'de la Méditerranée',
  Pacifique: 'du Pacifique',
  Amériques: 'des Amériques',
};
const ofPlace = (theatre: string): string => PLACE_OF[theatre] ?? `de ${theatre}`;

/** **Les cartes de recherche** (ADR 0028 §5), comme l'artefact les nomme. */
const RESEARCH_NAMES: Readonly<Record<ResearchCard, string>> = {
  infantryMk2: 'Infanterie MK2',
  armor: 'Blindé',
  armorMk2: 'Blindé MK2',
  artillery: 'Artillerie',
  escort: 'Escorte',
  carrier: 'Porte-avions',
  aviation: 'Aviation',
  bomber: 'Bombardier',
  airlift: 'Transport aérien',
  syntheticOil: 'Pétrole synthétique',
  listening: 'Station d’écoute',
  transmissions1: 'Transmissions I',
  transmissions2: 'Transmissions II',
  transmissions3: 'Transmissions III',
};

/** Ce que chaque carte ouvre, dans les mots de l'artefact du 18/10. */
const RESEARCH_UNLOCKS: Readonly<Record<ResearchCard, string>> = {
  infantryMk2: 'le fantassin antichar',
  armor: 'le blindé MK1',
  armorMk2: 'le blindé lourd',
  artillery: 'le tir indirect',
  escort: 'le navire qui protège les cargos',
  carrier: 'l’aviation en mer',
  aviation: 'la tuile aérodrome et le chasseur',
  bomber: 'la frappe de loin sur les bâtiments',
  airlift: 'l’avion qui embarque et largue le ravitaillement',
  syntheticOil: 'une ligne d’usine : 3 charbon pour 1 pétrole',
  listening: 'la tuile du relevé à longue portée, qui brûle du charbon',
  transmissions1: 'un slot de mouvement de plus',
  transmissions2: 'un slot de mouvement de plus',
  transmissions3: 'un slot de mouvement de plus',
};

/** **Une pièce ou une tuile derrière sa carte**, une seule phrase partout : le refus du serveur,
 *  la pièce, l'abaque et le site. */
export const researchRequired = (card: ResearchCard): string =>
  `demande la recherche ${cardName(card)}`;

/** `« Blindé »` — la carte nommée comme sur le plateau personnel. */
export const cardName = (card: unknown): string =>
  `« ${RESEARCH_NAMES[card as ResearchCard] ?? String(card)} »`;

type RefusalContext = {
  readonly founder: string | null;
  readonly maximum: number;
  readonly theatre: string | null;
};

const plural = (count: number, one: string, many: string): string => (count > 1 ? many : one);
/** « 1 pièce perdue », « 3 pièces adverses détruites » : le nom et ses adjectifs s'accordent. */
const pieces = (count: number, ...words: string[]): string =>
  [`${decimal(count, 0)} pièce`, ...words].map((word) => word + plural(count, '', 's')).join(' ');

/** « de Metz », « d’Amiens », « du Havre », « des Sables-d’Olonne ». */
const ofCity = (city: string): string =>
  city.startsWith('Le ')
    ? `du ${city.slice(3)}`
    : city.startsWith('Les ')
      ? `des ${city.slice(4)}`
      : /^[AEIOUYÉÈÊÂÎÔ]/i.test(city)
        ? `d’${city}`
        : `de ${city}`;

/** **Ce qu'un Magasin verse en passant**, en crans (ADR 0037 §4) ; `null` quand rien. */
const resupplyWords = (rounds: number, fuel: number): string | null => {
  const steps = (count: number) => `${count} cran${plural(count, '', 's')}`;
  if (rounds > 0 && fuel > 0) return `${steps(rounds)} de coups et ${fuel} de plein`;
  if (rounds > 0) return `${steps(rounds)} de coups`;
  return fuel > 0 ? `${steps(fuel)} de plein` : null;
};

/** **Dakar** : ce que le pillage laisse par ressource chez son teneur — la phrase de la rose, de
 *  l'aperçu et de la dépêche du pillé. */
const sparedAtDakarWords = (spared: number): string =>
  `Dakar le garde : ${spared} de chaque ressource restent sur place`;

/** Une part de débit (`outputShareOf`) dite en pourcentage. */
const percentOf = (share: number): number => Math.round(share * 100);

/** `1ᵉʳ`, puis `2ᵉ` — l'exposant est composé en caractères, jamais en balise : ces chaînes
 *  passent aussi par des attributs `title`, où un `<sup>` s'imprimerait tel quel. */
const ordinal = (rank: number): string => (rank === 1 ? '1ᵉʳ' : `${rank}ᵉ`);

/** Les chiffres de la presse à la française : virgule décimale, milliers séparés par une espace
 *  insécable étroite — `1 460`, `31,8`. Le composeur du navigateur plutôt qu'un découpage à la
 *  main, qui se trompe sur les négatifs et sur les nombres à cinq chiffres. */
const decimal = (value: number, decimals: number): string =>
  new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);

/** Building names are capitalised as titles; mid-sentence they are common nouns again. */
const lowerFirst = (label: string): string => label.charAt(0).toLowerCase() + label.slice(1);

/** Et l'inverse, quand le nom désigné ouvre la phrase : `La mine y est debout`. */
const upperFirst = (label: string): string => label.charAt(0).toUpperCase() + label.slice(1);

/** L'élision devant une voyelle — `l’acier` et jamais `le acier`. */
const startsWithVowel = (word: string): boolean =>
  'aeiouyâàäéèêëîïôöûüœ'.includes(word.charAt(0).toLowerCase());

/** `de Paris`, `d’essai-nuit-a` — a free-form name (nickname, region) after `de`. */
export const ofName = (name: string): string =>
  name === '' ? '' : startsWithVowel(name) ? `d’${name}` : `de ${name}`;

/** `de` before a designated site: `du port`, `de la caserne`, `de l’aérodrome`. */
const ofSite = (site: string): string =>
  site.startsWith('le ') ? `du ${site.slice(3)}` : `de ${site}`;

/** `une` before a feminine noun, where `spelled(1)` says `un`. */
const spelledFeminine = (count: number): string => (count === 1 ? 'une' : spelled(count));

/** One decimal at most, and never a trailing `.0`: rates come out of a settlement, not a table. */
const tenths = (value: number): string => String(Math.round(value * 10) / 10);

/** A factor as the table prints it: ×1.15 is not ×1.2, and the bonus is read before it is paid. */
const factor = (value: number): string => String(Math.round(value * 100) / 100);

/** "a, b et c" — the French list, the last conjunction spelled rather than commaed. */
const andList = (items: ReadonlyArray<string>): string =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items.at(-1)}`;

/**
 * **La passe en deux temps** (B16) : la frappe de l'attaquant, puis la riposte de ce qui reste en
 * face. Les pertes d'un camp sont toutes de l'autre temps — c'est l'initiative —, donc le compte
 * rendu suffit à les répartir sans rien servir de plus.
 */
const combatBeats = (
  attacking: boolean,
  mineLost: number,
  theirsLost: number,
  shock = false,
  defence = false,
): string => {
  /** **Une frappe de bâtiment** (ADR 0046) : la garnison tire la première, les bombardiers répondent. */
  if (defence) {
    const [first, second] = attacking ? [mineLost, theirsLost] : [theirsLost, mineLost];
    const garrison = attacking ? 'leur garnison' : 'notre garnison';
    const answer =
      second > 0 ? `${attacking ? 'notre' : 'leur'} riposte en abat ${second}` : 'aucune riposte';
    return `${garrison} tire la première et en abat ${first}, ${answer}`;
  }
  /** **Un choc** (B17) : charge contre charge, personne n'a frappé le premier. */
  if (shock)
    return `choc, les deux camps ont tiré ensemble : nous en perdons ${mineLost}, eux ${theirsLost}`;
  const [strike, riposte] = attacking ? [theirsLost, mineLost] : [mineLost, theirsLost];
  const answer =
    riposte > 0 ? `${attacking ? 'leur' : 'notre'} riposte en abat ${riposte}` : 'aucune riposte';
  return `${attacking ? 'notre' : 'leur'} frappe en abat ${strike}, ${answer}`;
};

/**
 * **Ce qu'on a eu en face au feu** (F1) : la nation, puis chaque rôle, en hommes ou en machines
 * (ADR 0014) — les marques se fondent, la phrase compte des rôles.
 */
const facedWords = (faced: Faced): string => {
  const roles = [...new Set(faced.forces.map((force) => force.role))].map((role) => {
    const of = faced.forces.filter((force) => force.role === role);
    const troops = of.reduce((sum, force) => sum + force.troops, 0);
    const strength = of.reduce((sum, force) => sum + force.strength, 0);
    const unit = role === 'infantry' ? 'homme' : 'machine';
    return `${roleLabel(role, 1)} ×${troops} (${strength} ${unit}${plural(strength, '', 's')})`;
  });
  return `${facedNation(faced.nation)} : ${roles.join(', ')}`;
};

const facedNation = (nation: string | null): string =>
  nation !== null && isNation(nation) ? fr.nations[nation] : 'garnison irrégulière';

/** Les nations de l'édition finale avec leur article ; les garnisons irrégulières comprises. */
const THE_NATION: Readonly<Record<string, string>> = {
  france: 'la France',
  uk: 'le Royaume-Uni',
  usa: 'les États-Unis',
  ussr: 'l’URSS',
  germany: 'l’Allemagne',
  japan: 'le Japon',
  italy: 'l’Italie',
  china: 'la Chine',
  irregular: 'les irréguliers',
};

const theNation = (nation: string): string => THE_NATION[nation] ?? nation;

/** `de la France`, `du Japon`, `des États-Unis`. */
const ofTheNation = (nation: string): string => {
  const the = theNation(nation);
  return the.startsWith('les ')
    ? `des ${the.slice(4)}`
    : the.startsWith('le ')
      ? `du ${the.slice(3)}`
      : `de ${the}`;
};

/** `de la France` depuis son code de pays : le serveur parle en pays, la phrase en nation. */
const ofTheCountry = (adm0: string): string => {
  const nation = NATION_BY_ADM0.get(adm0);
  return nation === undefined ? `de ${countryLabel(adm0)}` : ofTheNation(nation);
};

/** Le verbe s'accorde à un sujet pluriel : les États-Unis, les irréguliers. */
const agrees = (nation: string, one: string, many: string): string =>
  nation === 'usa' || nation === 'irregular' ? many : one;

/** `près de Kiev`, `près d’Oslo` ; sans région connue, le front. */
const near = (place: string): string => (place === '' ? 'sur le front' : `près ${ofName(place)}`);

/** « 03:00 » ; hors de `fr`, que ses propres entrées ne peuvent pas relire sans cycle de types. */
const HOUR_MINUTE = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const EDITION_DAY = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const EDITION_WHEN = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** `3 nov.` ; `dim. 3 nov., 15:04` — une saison dure des jours, l'heure seule mentirait. */
const editionDay = (at: number): string => EDITION_DAY.format(at);
const editionWhen = (at: number): string => EDITION_WHEN.format(at);

const longDate = (date: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(`${date}T12:00Z`)
    .toLocaleDateString('fr-FR', { timeZone: 'UTC', ...options })
    .replace(/^1 /, '1er ')
    .replace(/ 1 /, ' 1er ');

/** **Ce qu'un bâtiment désactivé ne fait plus** (ADR 0046 §6, §8) : la phrase du tampon et celle de
 *  la dépêche. Le QG garde ses mouvements, le Centre sa carte en cours, qui attend. */
const disabledLossOf = (key: BuildingKey): string =>
  key === 'hq'
    ? 'ni chantier ni recherche, ses chantiers attendent'
    : key === 'researchCenter'
      ? 'aucune carte, la recherche attend'
      : 'ni production, ni formation, ni départ';

export const fr = {
  nations: {
    france: 'France',
    uk: 'Royaume-Uni',
    usa: 'États-Unis',
    ussr: 'URSS',
    germany: 'Allemagne',
    japan: 'Japon',
    italy: 'Italie',
    china: 'Chine',
  } satisfies Record<Nation, string>,

  /** **L'atout d'une nation, en clair** (ADR 0039 §1) : un nom et la règle qu'il casse. La
   *  table qui dit à qui ils vont est `ASSET_BY_NATION`. */
  nationAssets: {
    lendLease: {
      name: 'Prêt-bail',
      rule: 'un transport livre au dépôt d’un avant-poste étranger que vous avez relevé, allié ou ennemi, sans l’accord du receveur',
    },
    carrierDoctrine: {
      name: 'Doctrine du porte-avions',
      rule: 'un mouvement en mer change une fois de destination, avant la mi-parcours',
    },
    industrialEvacuation: {
      name: 'Évacuation industrielle',
      rule: 'un bâtiment rasé laisse son niveau en réserve : la prochaine pose du même type coûte un niveau 1 et sort au niveau gardé',
    },
    massLevy: {
      name: 'Levée en masse',
      rule: 'l’infanterie MK1 se forme dans tout bâtiment chinois du sol national, à la durée d’une caserne neuve',
    },
    ultra: {
      name: 'Ultra',
      rule: 'une station d’écoute qui relève une colonne navale en lit la destination',
    },
    blitzkrieg: {
      name: 'Guerre éclair',
      rule: 'une attaque à terre porte deux cibles, la seconde ne part qu’après une victoire à la première',
    },
  } satisfies Record<Asset, { name: string; rule: string }>,

  roles: {
    infantry: { one: 'infanterie', many: 'infanterie' },
    armor: { one: 'blindé', many: 'blindés' },
    landTransport: { one: 'transport terrestre', many: 'transports terrestres' },
    artillery: { one: 'artillerie', many: 'artilleries' },
    fighter: { one: 'chasseur', many: 'chasseurs' },
    bomber: { one: 'bombardier', many: 'bombardiers' },
    airTransport: { one: 'transport aérien', many: 'transports aériens' },
    escort: { one: 'escorte', many: 'escortes' },
    cargo: { one: 'cargo', many: 'cargos' },
    carrier: { one: 'porte-avions', many: 'porte-avions' },
  } satisfies Record<UnitRole, { one: string; many: string }>,

  /** The gender of each role name, for the one sentence that puts an article on a role — the
   *  garrison refusal, « un blindé n'entre pas dans une mine » (decision 70b). */
  roleGender: {
    infantry: 'f',
    armor: 'm',
    landTransport: 'm',
    artillery: 'f',
    fighter: 'm',
    bomber: 'm',
    airTransport: 'm',
    escort: 'f',
    cargo: 'm',
    carrier: 'm',
  } satisfies Record<UnitRole, 'm' | 'f'>,

  roleAbbreviations: {
    infantry: 'INF',
    armor: 'BLD',
    landTransport: 'TPT',
    artillery: 'ART',
    fighter: 'CHS',
    bomber: 'BMB',
    airTransport: 'TPA',
    escort: 'ESC',
    cargo: 'CGO',
    carrier: 'PAV',
  } satisfies Record<UnitRole, string>,

  movementTypes: {
    march: 'marche',
    attack: 'attaque',
    raid: 'raid d’avant-poste',
    outpost: 'fondation d’avant-poste',
    agent: 'agent',
    return: 'retour',
  } satisfies Record<MovementType, string>,

  /** Le mouvement d'un avion qui largue (ADR 0028 §4) : une marche pour le serveur, un largage
   *  pour le joueur. */
  airdropMovement: 'largage',

  resources: {
    food: 'vivres',
    steel: 'acier',
    coal: 'charbon',
    oil: 'pétrole',
    ammunition: 'munitions',
  } satisfies Record<ResourceKey, string>,

  deposits: {
    food: 'terres',
    iron: 'fer',
    coal: 'charbon',
    oil: 'pétrole',
  } satisfies Record<DepositKey, string>,

  buildings: {
    hq: 'Quartier général',
    farm: 'Ferme',
    mine: 'Mine',
    oilWell: 'Puits de pétrole',
    arsenal: 'Arsenal',
    barracks: 'Caserne',
    airfield: 'Aérodrome',
    port: 'Port',
    listening: 'Station d’écoute',
    researchCenter: 'Centre de recherche',
    warehouse: 'Entrepôt',
    depot: 'Entrepôt',
    city: 'Ville',
  } satisfies Record<BuildingKey, string>,

  /**
   * The gender of each building name. It exists because the interface has to say "aucune
   * caserne" and "aucun aérodrome" in the same sentence template — naming the single limiting
   * factor (brief §5) is the most frequent phrase of the game, and a wrong article in it reads
   * as a bug in a screen whose whole job is to be believed.
   */
  buildingGender: {
    hq: 'm',
    farm: 'f',
    mine: 'f',
    oilWell: 'm',
    arsenal: 'm',
    barracks: 'f',
    airfield: 'm',
    port: 'm',
    listening: 'f',
    researchCenter: 'm',
    warehouse: 'm',
    depot: 'm',
    city: 'f',
  } satisfies Record<BuildingKey, 'm' | 'f'>,

  buildingEffects: {
    hq: 'unique et chez soi — plafonne les autres ; son niveau raccourcit chaque chantier',
    farm: 'exploite des terres',
    mine: 'tire du charbon ou de l’acier, selon le gisement : charbon ou fer',
    oilWell: 'exploite un gisement de pétrole',
    arsenal: 'charbon + acier → munitions, ou 3 charbon → 1 pétrole après recherche, sur commande',
    barracks: 'ouvre le domaine terrestre et forme l’infanterie et les véhicules',
    airfield: 'ouvre le domaine aérien et assemble les avions',
    port: 'ouvre le domaine maritime et construit les navires — région côtière',
    listening: `relève les mouvements adverses qui passent à moins de ${LISTENING_STATION_RADIUS_KM} km`,
    researchCenter:
      'unique — cherche les cartes de recherche, une à la fois ; son niveau raccourcit chaque carte',
    warehouse: 'relève le plafond des cinq ressources — se pille',
    depot: 'relève le plafond des cinq ressources — se pille',
    city: 'verse des fonds chaque minute à qui la tient — Blitz seulement',
  } satisfies Record<BuildingKey, string>,

  /** L'économie de la Blitz (lot 4) : une ressource, les fonds — jamais « argent ». */
  blitz: {
    funds: 'fonds',
    neutral: 'neutre',
    unguarded: 'personne ne la tient — l’infanterie la capture',
    perMinute: (perMinute: number) => `+${num(perMinute)}/min`,
    siteIncome: (perMinute: number) => `verse ${num(perMinute)} fonds par minute`,
    fundsHeld: (funds: number) => `${num(funds)} fonds en caisse`,
    price: (funds: number) => `${num(funds)} fonds`,
    terms: (funds: number, duration: string) => `${num(funds)} fonds · prêt en ${duration}`,
    recruit: (funds: number) => `former — ${num(funds)} fonds`,
    short: (missing: number) => `il manque ${num(missing)} fonds`,
    mend: 'soin',
    formsIn: (sites: ReadonlyArray<string>) =>
      `se forme dans ${sites.join(' ou dans ')}, contre des fonds`,
    mending: (count: number) =>
      count > 1 ? `${num(count)} troupes reprennent des forces` : 'reprend des forces',
    mendingHere: (count: number) => (count > 1 ? `${num(count)} en soin` : 'une en soin'),
    mendNote: (share: number, seconds: number) =>
      `une troupe entamée posée sur un bâtiment à soi reprend ${num(Math.round(share * 100))} % de sa force toutes les ${num(seconds)} secondes, contre des fonds`,
    clock: 'fin',
    clockLabel: (left: string) => `fin de la Blitz dans ${left} — le plus gros revenu l’emporte`,
    clockEnded: 'terminée',
    clockOut: 'éliminé',
    ending: {
      won: 'VICTOIRE',
      lost: 'DÉFAITE',
      draw: 'ÉGALITÉ',
      closed: 'SAISON CLOSE',
      eliminated: (time: string) => `ÉLIMINÉ À ${time} — votre quartier général est tombé`,
      home: 'retour à l’accueil',
      watch: 'regarder la carte',
      observe: 'observer',
      outcome: {
        winner: 'vainqueur',
        loser: 'vaincu',
        out: 'éliminé',
        draw: 'égalité',
        closed: 'saison close',
      },
    },
    fundsLabel: (stock: number, perMinute: number) =>
      `fonds : ${num(Math.floor(stock))}, ${num(perMinute)} de plus chaque minute`,
  },

  modes: {
    blitz: { name: 'Blitz' },
    mondiale: { name: 'Mondiale' },
    theatres: {
      europe: 'Europe',
      mediterranean: 'Méditerranée',
      pacific: 'Pacifique',
      americas: 'Amériques',
    } satisfies Record<TheatreId, string>,
    summary: (mode: string, theatre: string | null) =>
      theatre === null ? mode : `${mode} · ${theatre}`,
  },

  regionTypes: {
    plain: 'plaine',
    forest: 'forêt',
    jungle: 'jungle',
    mountain: 'montagne',
    desert: 'désert',
    tundra: 'toundra',
  } satisfies Record<RegionType, string>,

  /** **Ce qu'un avant-poste devient au niveau 2** (ADR 0037 §3) ; « Magasin », jamais
   *  « Entrepôt », qui nomme déjà le stockage national. */
  specialties: {
    general: 'généraliste',
    store: 'magasin',
    lookout: 'guet',
    fort: 'fort',
  } satisfies Record<Specialty, string>,

  /** **Ce que chaque spécialisation fait, en chiffres** (ADR 0037 §3) : ce qui se lit avant de
   *  choisir. Chacune ajoute au généraliste, aucune ne retire rien. */
  specialtyEffects: {
    store: (capacity: number) =>
      `Magasin : dépôt doublé, ${num(capacity)} de munitions, pétrole et charbon.`,
    lookout: (km: number) => `Guet : vigie au rayon entier, ${num(km)} km.`,
    fort: (km: number, multiplier: number) =>
      `Fort : les colonnes adverses vont ×${decimal(multiplier, 1)} plus lentement dans sa vigie, ${num(km)} km.`,
  } satisfies Record<ChosenSpecialty, (...figures: number[]) => string>,

  /** **La capture** (décision du 14/10) — jamais « prise ». */
  capture: {
    buildingSite: (building: string, region: string) => `${building} ${ofName(region)}`.trim(),
    outpostSite: (level: number, country: string) =>
      `l’avant-poste de niveau ${level} — ${country}`,
    /** Le tampon sur le site, et la ligne sous l'anneau — « 14 h 20 » est l'heure de fin. */
    stamp: 'capture',
    endsAt: (percent: number, hour: string) => `${percent} % · fin vers ${hour}`,
    lostAt: (percent: number, hour: string, hq = false) =>
      `${percent} % · ${hq ? 'QG perdu' : 'perdu'} vers ${hour}`,
    /** **Gelée à 100 % faute de vivres** (ADR 0044) : lue du seul capteur. */
    suspended: 'suspendue : l’armée a faim',
    /** **Due, pas encore conclue** : ce que lit le défenseur, qui ne sait rien de la famine. */
    concluding: (percent: number) => `${percent} % · en cours de conclusion`,
    concludingWhy: 'Une infanterie adverse tient le site : sa capture est due, elle se conclut.',
    underCapture: 'en cours de capture',
    underCaptureWhy: (hour: string) =>
      `Une infanterie adverse tient le site : il change de main vers ${hour} si personne ne l’en chasse. Le combat ne remet rien à zéro — il faut tuer ou chasser toute l’infanterie qui capture.`,
  },

  loot: {
    markerCurrent: 'caisse relevée',
    markerStale: 'dernier relevé',
    openMarker: 'Ouvrir le relevé de caisse',
    cardKicker: 'caisse connue',
    current: 'à jour',
    stale: 'ancien relevé',
    seenAt: (date: string) => `relevée le ${date}`,
    seenAgo: (age: string) => `ancienneté : ${age}`,
    cargoCapacity: (carried: number, capacity: number) =>
      `charge ${num(carried)} / ${num(capacity)}`,
    freeCapacity: (free: number) => `capacité libre : ${num(free)}`,
    sharedCargo: (carriers: number) =>
      carriers > 1 ? `charge commune · ${carriers} porteurs` : 'charge embarquée',
    loading: (minutesLeft: number) => {
      const minutes = Math.floor(minutesLeft);
      return `chargement · reste ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
    },
    missions: {
      plunderOutbound: 'expédition vers le site',
      strike: 'frappe vers le bâtiment',
      plunderPresence: (until: string) => `présence sur site · jusqu’à ${until}`,
      collection: 'vers le dernier relevé',
      cargoReturn: 'retour chargé',
    },
  },

  /**
   * **Un camp adverse relevé** (ADR 0024 §1). Rien de ce qu'il est ne se dit ici, parce que rien
   * ne le traverse : « inconnu » n'est pas une pudeur de rédaction, c'est la forme servie.
   */
  camps: {
    marker: 'camp inconnu',
    seenAt: (time: string) => `relevé ${time}`,
    lastKnown: (age: string) => `dernière position · il y a ${age}`,
    badgeKicker: 'camp relevé',
    /** Le milieu, c'est-à-dire la silhouette — tout le portrait qu'un relevé accorde. */
    medium: { land: 'au sol', sea: 'à flot', air: 'en vol' } as const,
    since: (time: string) => `vu depuis ${time}`,
    by: (detector: string) => `relevé par ${detector}`,
    byStation: (region: string) => `relevé par notre station d’écoute de ${region}`,
    /** Ce que le cartouche ne dira pas, dit une fois : c'est la règle, pas une lacune. */
    unknown: 'Ni sa composition, ni son effectif, ni sa nation ne sont connus.',
    /** L'onglet de la fiche du téléphone (#588) : ce que le relevé dit. */
    tab: 'relevé',
  },

  /**
   * **Envoyer une pile depuis la fiche d'une cible** (#588) : un camp relevé, un objectif, un point
   * stratégique. Un toucher envoie, la pile est nommée sur le bouton ; son refus se lit à sa place.
   */
  strikes: {
    pile: (place: string, troops: number) =>
      `${place} · ${troops} troupe${plural(troops, '', 's')}`,
    noPile: 'aucune pile à portée',
    noShip: 'aucune de vos piles ne prend la mer — il faut un transport naval',
    /** Un point stratégique : deux ordres par pile, comme la rose. */
    marchVerb: 'Marcher',
    takeVerb: 'Capturer',
    /** Les piles au-delà des trois plus proches, repliées. */
    others: (count: number) => `${count} autres pile${plural(count, '', 's')}`,
  },

  /**
   * **Les objectifs neutres** (objectifs neutres, 17/09/2026). Habillage 1940, et le vocabulaire
   * est imposé : *garnison locale*, *dépôt*, *forces irrégulières* — jamais « barbares », jamais
   * « camp de barbares » (contraintes de corpus de la proposition du 29/08).
   *
   * Les noms sont indexés par clé d'archétype parce que la palette est une **donnée** : ajouter
   * une entrée à `OBJECTIVE_ARCHETYPES` est une ligne ici, jamais une branche.
   */
  /**
   * **Les points stratégiques** (P1-P12) : un nom de 1940, une règle cassée pour qui le tient.
   */
  points: {
    names: {
      tangier: 'Tanger',
      istanbul: 'Istanbul',
      rangoon: 'Rangoun',
      hongKong: 'Hong Kong',
      halifax: 'Halifax',
      narvik: 'Narvik',
      lisbon: 'Lisbonne',
      baku: 'Bakou',
      dakar: 'Dakar',
      singapore: 'Singapour',
    } satisfies Record<StrategicPointKey, string>,
    rules: {
      tangier:
        'Vous seul commercez avec le comptoir neutre : trois d’une ressource contre une d’une autre, une fois par édition.',
      istanbul:
        'Une fois par jour, vous lisez le dernier télégramme privé entre deux joueurs — tamponné « lu à Istanbul » chez eux.',
      rangoon: `Vos tournées de ravitaillement ne se relèvent qu’à mi-portée : un fantassin les voit à ${sightingReachKm(DETECTION_RANGE_KM.infantry, true)} km au lieu de ${DETECTION_RANGE_KM.infantry}, une station d’écoute à ${sightingReachKm(LISTENING_STATION_RADIUS_KM, true)} au lieu de ${LISTENING_STATION_RADIUS_KM}.`,
      hongKong:
        'Vous lisez la dépêche de chaque capture, où que ce soit — points, bâtiments et avant-postes, même ceux que vous ne voyez pas : qui prend quoi, et où.',
      halifax: 'Un de vos mouvements maritimes à la fois ne prend pas de slot.',
      narvik: `Vos exploitations coupées du réseau produisent encore ${percentOf(NARVIK_UNLINKED_SHARE)} % de leur débit.`,
      lisbon: 'Vous lisez la nation de tout ce que vous relevez.',
      baku: `Vos troupes motorisées à l’arrêt, hors de toute ancre, reprennent un cran de plein toutes les ${BAKU_REFUEL_MS / 3_600_000} h.`,
      dakar: `Un pillage laisse ${DAKAR_SPARED_PER_RESOURCE} de chaque ressource dans vos entrepôts, au lieu de ${BASE_CAP}, et un dépôt d’avant-poste capturé chez vous brûle avec son contenu.`,
      singapore: `Vos camions et vos cargos paient ${SINGAPORE_FUEL_DISCOUNT_PCT} % de plein en moins, au cran près.`,
    } satisfies Record<StrategicPointKey, string>,
    kicker: 'point stratégique',
    /** L'onglet de la fiche du téléphone (#588) : la règle qu'il casse pour son teneur. */
    tab: 'règle',
    site: (key: StrategicPointKey) => `le point stratégique de ${fr.points.names[key]}`,
    neutral: 'neutre — personne ne le tient',
    heldBy: (nation: string, since: string, total: string) =>
      `tenu par ${nation} depuis ${since} · ${total} en tout`,
    yoursSince: (since: string, total: string) => `à vous depuis ${since} · ${total} en tout`,
    readAtLisbon: (nation: string) => `${nation} — lu à Lisbonne`,
    istanbul: {
      title: 'Lire un télégramme',
      between: 'entre',
      and: 'et',
      read: (from: string, to: string, text: string) =>
        `LU À ISTANBUL — ${from} à ${to} : « ${text} »`,
      overheard: (from: string, to: string) =>
        `Un télégramme de ${from} à ${to} a été lu à Istanbul.`,
      act: 'lire le dernier — une fois par jour',
      nothing: 'Aucun télégramme privé entre eux : la lecture du jour a servi pour rien.',
      stamp: 'lu à Istanbul',
    },
    tangier: {
      title: 'Le comptoir',
      give: 'céder',
      get: 'recevoir',
      act: (give: number, get: number) => `échanger ${give} contre ${get} — une fois par édition`,
      done: (got: number) => `Comptoir de Tanger : ${got} reçus.`,
    },
    contested: 'contesté — une capture est en cours',
    /** Une règle vraie en tout temps, jamais un état : la force ne se lit que par relevé. */
    guarded: 'Gardé au lancement par une garnison locale.',
    how: 'Une colonne doit d’abord vaincre la garnison, puis garder une infanterie debout pendant six heures ; une garnison entamée le reste pour la suivante. Son teneur le garde sans garnison.',
    needsAColumn: 'Levez une colonne d’infanterie, puis visez le point pour le capturer.',
    race: {
      title: 'La course aux Sept',
      chapo:
        'Sept lieux réels de 1940. Qui en tient quatre, vingt-quatre heures d’affilée, prend la saison.',
      waiting: 'Les Sept attendent leurs teneurs.',
      nobody: 'personne',
      count: (held: number) => `${num(held)} sur 7`,
      countdown: (nation: string, left: string) =>
        `${nation} tient quatre des Sept : victoire dans ${left} si rien ne bouge.`,
      contested: 'contesté',
      /** La cellule de la réglette (#670) : « Les Sept », le compte du joueur, et la phrase. */
      cell: 'Les Sept',
      mine: (held: number) => `${num(held)} / ${RACE_TO_WIN}`,
      you: 'Vous',
      within: (left: string) => `victoire dans ${left}`,
      phrase: (who: string, left: string) => `${who} · ${fr.points.race.within(left)}`,
      cellTitle: (mine: string, phrase: string | null) =>
        `${fr.points.race.title} — ${mine}${phrase === null ? '' : ` — ${phrase}`}. Ouvrir la presse.`,
      palmares: 'Le palmarès — qui a tenu chaque lieu le plus longtemps',
      neverHeld: 'jamais tenu',
    },
    hongKong: {
      dispatch: (nation: string, key: StrategicPointKey, from: string | null) =>
        `DÉPÊCHE DE HONG KONG — ${nation} prend ${fr.points.names[key]}${
          from === null ? ', jusque-là neutre' : ` à ${from}`
        }.`,
      /** Qui, quoi, où — la région ou le pays est dans le site. */
      captured: (nation: string, site: string, from: string | null) =>
        `DÉPÊCHE DE HONG KONG — ${nation} prend ${site}${from === null ? '' : ` à ${from}`}.`,
    },
    taken: (nation: string, key: StrategicPointKey) => `${nation} prend ${fr.points.names[key]}.`,
    drawn: (keys: ReadonlyArray<StrategicPointKey>) => {
      const names = keys.map((key) => fr.points.names[key]);
      return `LES SEPT SONT TIRÉS — ${names.slice(0, -1).join(', ')} et ${names.at(-1)}. Qui en tient quatre vingt-quatre heures d’affilée prend la saison.`;
    },
    /** **La course** (#614) : la même dépêche à toute la table, le meneur lit la sienne. */
    raceStarted: (nation: string, mine: boolean, until: string) =>
      mine
        ? `Vous tenez quatre points : tenez-les jusqu’au ${until}.`
        : `${nation} tient quatre points : s’il les garde jusqu’au ${until}, la saison est à lui.`,
    raceReminder: (nation: string, mine: boolean, hoursLeft: number, until: string) =>
      mine
        ? `Plus que ${num(hoursLeft)} h : tenez vos quatre points jusqu’au ${until}.`
        : `Plus que ${num(hoursLeft)} h : ${nation} tient quatre points jusqu’au ${until}.`,
    /** **Dakar** : le dépôt capturé au teneur brûle ; les deux camps l'apprennent. */
    narvikLost: `Narvik est perdu : vos exploitations coupées du réseau ne produisent plus.`,
    depotBurned: (side: 'capturer' | 'holder', country: string, lost: string) =>
      side === 'capturer'
        ? `Le dépôt d’avant-poste de ${country} a brûlé à la capture, Dakar le garde : ${lost} perdu.`
        : `Votre dépôt d’avant-poste de ${country} a brûlé plutôt que de passer à l’ennemi (Dakar) : ${lost} perdu.`,
    nothing: 'rien',
  },

  objectives: {
    names: {
      abandonedStores: 'réserves abandonnées',
      stalledConvoy: 'convoi immobilisé',
      fuelDump: 'dépôt de carburant',
      irregularArsenal: 'arsenal irrégulier',
    } as Readonly<Record<string, string | undefined>>,
    /** **Le palier se dit, la composition jamais** : c'est tout ce que le brouillard accorde. */
    tiers: {
      easy: 'forces irrégulières légères',
      medium: 'forces irrégulières organisées',
      hard: 'forces irrégulières retranchées',
    } as Readonly<Record<string, string | undefined>>,
    markerKicker: 'objectif',
    badgeKicker: 'objectif neutre',
    /** L'onglet de la fiche du téléphone (#588). */
    tab: 'dépôt',
    depot: 'dépôt restant',
    emptied: 'dépôt épuisé',
    /** Ce que la popin ne dira pas, dit une fois — jumeau de la phrase du camp. */
    unknownGarrison: 'Ce qui la tient ne se sait qu’en s’en approchant.',
    needsAColumn: 'une colonne doit y marcher',
  },

  /**
   * **Qui a relevé le fil** (fiche 04). Le détecteur est un fait du plateau de l'observateur :
   * le nommer ne dit rien de la colonne, et c'est ce qui transforme un relevé en raison d'avoir
   * bâti la chose qui l'a fait.
   */
  detectors: {
    territory: 'notre sol',
    station: 'station d’écoute',
    outpost: 'vigie d’avant-poste',
    patrol: 'notre ronde',
    troop: 'nos guetteurs',
  } satisfies Record<Detector, string>,

  mediums: {
    land: 'terrestre',
    sea: 'maritime',
    air: 'aérien',
  } satisfies Record<Medium, string>,

  errors: {
    NICKNAME_INVALID: () => 'pseudo invalide — utilisez entre 3 et 16 caractères visibles',
    PASSWORD_TOO_SHORT: () => 'mot de passe trop court — 8 octets minimum',
    PASSWORD_TOO_LONG: () => 'mot de passe trop long — 72 octets maximum',
    NICKNAME_TAKEN: () => 'ce pseudo est déjà utilisé',
    BAD_CREDENTIALS: () => 'pseudo ou mot de passe incorrect',
    LOGIN_TOO_FAST: () => 'une tentative toutes les trois secondes — patientez un instant',
    REGISTER_TOO_FAST: () => 'trop d’inscriptions à la fois — réessayez dans un instant',
    ACCOUNT_NOT_FOUND: () => 'compte introuvable',
    SESSION_TOKEN_COLLISION: () => 'impossible de créer la session — réessayez',
    UNKNOWN_SESSION: () => 'session expirée — reconnectez-vous',
    NO_SEAT: () => 'vous n’avez pas de place dans cette partie',
    PUSH_ENDPOINT_INVALID: () => 'cet appareil ne peut pas recevoir de notifications',
    SEAT_TAKEN: () => 'vous avez déjà une place dans cette partie — elle est à l’accueil',
    SEASON_GONE: () => 'cette saison n’existe plus',
    SEASON_NOT_LAUNCHED: () => 'la saison n’est pas lancée',
    SEASON_NOT_CONCLUDED: () => 'l’édition finale paraît à la fin de la saison',
    UNKNOWN_EDITION: () => 'cette édition finale n’existe pas',
    NOT_A_PARTICIPANT: () => 'cette édition finale est réservée aux joueurs de la saison',
    EDITION_PENDING: () =>
      'l’édition finale s’imprime encore — la partie pourra être supprimée dans quelques minutes',
    SEASON_ALREADY_LAUNCHED: () => 'la saison est déjà lancée',
    SEASON_CONCLUDED: () =>
      'la saison est conclue — on la relit, on n’y joue plus (le fondateur l’efface)',
    REGISTRATION_CLOSED: () =>
      'la Mondiale est lancée — elle se joue entre ceux qui étaient au départ',
    UNKNOWN_GAME_CODE: () => 'code inconnu — vérifiez les six caractères',
    NO_FREE_GAME_CODE: () => 'impossible de tirer un code de partie libre — réessayez',
    LOBBY_FULL: (d) => `salon complet (${num(d.maximum)} joueurs)`,
    BLITZ_STARTED: () => 'la Blitz est lancée — elle se joue entre ceux qui étaient là',
    BLITZ_FULL: (d) =>
      `cette Blitz est complète : elle se joue à ${num(d.maximum)} joueurs au plus`,
    THEATRE_REQUIRED: () => 'une Blitz demande un théâtre',
    UNKNOWN_THEATRE: () => 'théâtre inconnu',
    THEATRE_ONLY_IN_BLITZ: () => 'seule une Blitz se joue sur un théâtre',
    NO_FREE_NATION: () => 'plus aucune nation libre dans ce théâtre — la saison est complète',
    BOTS_MONDIALE_ONLY: () => 'une Blitz se joue sans bot',
    BOTS_FOUNDER_ONLY: () => 'seul le fondateur assoit ou retire un bot',
    NOT_A_BOT: () => 'seul un bot se retire de la table',
    DEPARTURE_FIXED_MINIMUM: (d) =>
      `le départ est fixé : la table ne peut plus descendre sous ${num(d.minimum)} joueurs`,
    NOT_AT_WAR: () => 'vous n’êtes pas encore entré en guerre — choisissez votre nation au salon',
    UNKNOWN_NATION: () => 'nation inconnue',
    NATION_TAKEN: (d) => `${nationName(d.nation)} est déjà prise par ${str(d.nickname)}`,
    NATION_REQUIRED: () => 'être prêt exige une nation',
    CREATOR_ONLY: () => 'seul le fondateur lance la saison',
    FOUNDER_STILL_PRESENT: () =>
      'le fondateur est toujours là — lui seul peut clore la saison pour l’instant',
    PLAYER_DEFEATED: () =>
      'vous avez déposé les armes — vous observez la saison, vous ne l’ordonnez plus',
    NOT_ENOUGH_PLAYERS: (d) => `il faut au moins ${num(d.minimum)} joueurs`,
    PLAYERS_NOT_READY: (d) =>
      `pas prêts : ${(d.nicknames as string[] | undefined)?.join(', ') ?? '—'}`,
    PLAYERS_ABSENT: (d) =>
      `pas à la table : ${(d.nicknames as string[] | undefined)?.join(', ') ?? '—'} — à l’heure dite, vous pourrez lancer sans les attendre`,
    SETTING_NOT_IN_MODE: () => 'ce réglage n’existe pas dans ce mode',
    INVALID_CAPTURE_HOURS: () => 'la capture d’un QG dure 12 ou 24 heures',
    INVALID_DURATION: () => 'une Mondiale dure 3, 5, 7, 10 ou 14 jours',
    UNKNOWN_STRATEGIC_POINT: () => 'ce point stratégique n’existe pas dans cette saison',
    POINT_NOT_HELD: () => 'il faut tenir ce point stratégique pour user de sa règle',
    POWER_SPENT: () => 'la règle de ce point a déjà servi — elle revient à la période suivante',
    SAME_RESOURCE: () => 'le comptoir échange une ressource contre une autre',
    STORAGE_FULL: (d) =>
      `l’entrepôt ne peut pas recevoir ${num(Number(d.needed))} de ${resourceName(d.resource)} — montez-le ou videz-le d’abord`,
    RENDEZVOUS_PAST: () => 'ce rendez-vous est déjà passé',
    SEATS_OUT_OF_RANGE: () =>
      'nombre de places impossible — ni sous le nombre d’assis, ni au-delà de ce que la table tient',
    LISTED_DEPARTS_ALONE: () => 'un salon des petites annonces part seul, à son heure de départ',
    DEPARTURE_FIXED: () =>
      'le départ est fixé : l’annonce reste en place pour ceux qui sont venus par elle',
    THEATRE_TOO_SMALL: () => 'ce théâtre n’assoit pas tous ceux qui sont déjà à table',
    INVALID_REST_WINDOW: () => 'plage invalide : minutes entre 0 et 1439',
    REST_WINDOW_FROZEN: () =>
      'la plage de repos se déclare au salon — elle est scellée pour toute la saison',
    MISSING_RESOURCE: (d) => `ressource absente : ${resourceName(d.resource)}`,
    INSUFFICIENT_RESOURCE: (d) =>
      `il faut ${num(d.needed)} de ${resourceName(d.resource)} (${num(d.available)} disponibles)`,
    UNKNOWN_CONSTRUCTION: () => 'chantier introuvable',
    CONSTRUCTION_ALREADY_STARTED: () => 'un chantier commencé ne s’annule plus',
    CAPPED_BY_HQ: () => 'plafonné par le QG — montez le quartier général d’abord',
    UNKNOWN_REGION: () => 'région inconnue',
    UNKNOWN_CAPITAL_REGION: (d) =>
      `capitale introuvable pour ${nationName(d.nation)} — la partie ne peut pas se lancer`,
    /** **Hors de son sol et de ses rayons** (ADR 0029) : la phrase dit ce qu'il faut amener —
     *  un cercle jusqu'au point visé —, et le plus large des siens pour mesurer l'écart. */
    OUT_OF_OUTPOST_REACH: (d) =>
      d.hasOutposts === true
        ? `hors de votre sol et du rayon de vos avant-postes — le plus large porte à ${num(d.reachKm)} km`
        : `hors de votre sol, et aucun avant-poste n’y porte son rayon`,
    DEPOSIT_REQUIRED: (d) =>
      `${buildingName(d.building)} se pose sur un gisement de ${depositNames(d.expected)} — visez son point`,
    DEPOSIT_TAKEN: () => 'ce gisement porte déjà une exploitation',
    NOT_ON_LAND: () => 'sur l’eau, seul un port se pose',
    NOT_COASTAL: () => 'un port se pose sur la côte de sa région',
    POINT_OUTSIDE_REGION: () => 'ce point n’est pas dans la région visée',
    /** « Trop près de l'usine : 30 km au moins » — le voisin nommé, et l'écart à tenir. */
    BUILDING_TOO_CLOSE: (d) => `trop près ${ofTheBuildingName(d.near)} : ${num(d.km)} km au moins`,
    ALREADY_QUEUED_HERE: () => 'un chantier est déjà en file sur ce bâtiment',
    RESEARCH_REQUIRED: (d) => researchRequired(d.card as ResearchCard),
    RESEARCH_DONE: (d) => `${cardName(d.card)} est déjà acquise`,
    RESEARCH_AFTER: (d) => `cherchez d’abord ${cardName(d.card)}`,
    RESEARCH_QUEUED: (d) => `${cardName(d.card)} est déjà dans la file du Centre`,
    RESEARCH_FULL: () => 'la file du Centre est pleine — trois cartes au plus',
    RESEARCH_RUNNING: (d) => `${cardName(d.card)} est en cours — elle ne se retire pas`,
    RESEARCH_NOT_QUEUED: (d) => `${cardName(d.card)} n’attend pas dans la file`,
    RESEARCH_NEEDED: (d) => `${cardName(d.card)} attend celle-ci dans la file — retirez-la d’abord`,
    RESEARCH_NEEDS_CENTER: () => 'bâtissez d’abord un Centre de recherche — c’est lui qui cherche',
    MAX_LEVEL_REACHED: (d) => `niveau maximal atteint (${num(d.maximum)})`,
    HQ_ALREADY_BUILT: () => 'le quartier général est unique',
    ALREADY_BUILT: (d): string => {
      const key = d.building as BuildingKey;
      const feminine: boolean = fr.buildingGender[key] === 'f';
      return `${feminine ? 'une seule' : 'un seul'} ${lowerFirst(fr.buildings[key])} par nation : élevez ${feminine ? 'la vôtre' : 'le vôtre'}`;
    },
    /** **Le QG d'abord** (décision 1b du 13/09) : rien ne se bâtit avant lui, et la phrase dit
     *  l'ordre plutôt qu'un palier. */
    HQ_FIRST: () => 'posez d’abord votre quartier général — rien ne se bâtit avant lui',
    /** **La relève** (ADR 0048) : douze heures au plus séparent la chute de l'heure dite, l'heure
     *  seule suffit. */
    HQ_RAISE_TOO_EARLY: (d) =>
      `votre quartier général se relève à ${HOUR_MINUTE.format(new Date(Number(d.at)))}, douze heures après sa chute`,
    HQ_RAISE_HOME_HELD: (d) =>
      `tout le sol ${ofTheCountry(str(d.country))} est tenu par d’autres — reprenez-en une région pour y relever votre quartier général`,
    HQ_RAISE_OFF_HOME: (d) =>
      `hors de votre sol — votre quartier général se relève sur une région libre ${ofTheCountry(str(d.country))}`,
    HQ_RAISE_REGION_HELD: (d) =>
      `cette région est tenue par un autre — relevez votre quartier général sur une région libre ${ofTheCountry(str(d.country))}`,
    HQ_FALLEN: () =>
      'votre quartier général est tombé : aucune carte ne démarre avant sa relève — celle qui court finit',
    UNKNOWN_BUILDING: () => 'bâtiment inconnu',
    NOT_YOURS: () => 'ce bâtiment n’est pas à vous',
    /** **Le QG ne se rase pas** (question 39, 15/09) : sans élimination en Mondiale, le raser pour
     *  le relever ailleurs serait un déplacement gratuit (ADR 0048 §7, `demolitionRefusalOf`). */
    HQ_NEVER_DEMOLISHED: () => 'le quartier général ne se rase pas',
    DEMOLITION_UNDER_CAPTURE: () => 'une capture court sur ce bâtiment : il ne se rase pas',
    DISMANTLE_UNDER_CAPTURE: () =>
      'une capture court sur ce point ou un bâtiment qu’il ancre : il ne se démantèle pas',
    WRONG_PROJECTION_BUILDING: (d) =>
      `ce rôle se forme dans ${buildingName(d.expected)}, pas dans ${buildingName(d.found)}`,
    LEVY_FIRST_TIER_ONLY: () =>
      'la levée en masse ne forme que l’infanterie MK1 : le MK2 se forme à la caserne',
    SINGLE_TIER_ROLE: () => 'ce rôle n’a qu’un seul palier',
    QUEUE_FULL: () => 'la file de ce site est pleine',
    UNKNOWN_BATCH: () => 'lot inconnu',
    BATCH_ALREADY_STARTED: () => 'ce lot a déjà commencé — il ne s’annule plus',
    CHAIN_NOT_COMMANDED: (d) => `${buildingName(d.chain)} tourne seule — elle ne se commande pas`,
    CHAIN_NOT_STANDING: (d) => `aucun ${buildingName(d.building)} debout`,
    /** **Coupé, pas absent** (ADR 0020 §6). Le refus nomme la carte parce que c'est là que le
     *  remède se joue : rien ne se répare sur le site, la région se reprend. */
    SITE_UNLINKED: (d) =>
      `${buildingName(d.building)} est hors réseau : sa région ne porte plus vos couleurs`,
    EMPTY_ORDER: () => 'un lot d’au moins une unité',
    ORDER_ABOVE_RESERVE: (d) => `la réserve d’entrée ne permet que ${num(d.maximum)}`,
    ORDER_RUNNING: (d) =>
      `un lot court déjà : ${num(d.produced)} sur ${num(d.ordered)} — annulez-le d’abord`,
    NO_ORDER: () => 'aucun lot en cours',
    /** Le remède est la recherche ; le nombre vient de `movementSlots`, servi par le serveur. */
    MOVEMENT_IN_FLIGHT: (d) =>
      `slots de mouvement tous engagés (${num(d.maximum)}) — chaque carte Transmissions en ouvre un`,
    NO_LAND_ROUTE: (d) => `aucune route terrestre de ${str(d.from)} à ${str(d.to)}`,
    /** `course` : un cap changé en mer (#449) — le compte tient le plein déjà payé, et l'ancre est
     *  loin. */
    NOT_ENOUGH_FUEL: (d) =>
      `plein trop court : ${d.roundTrip === true ? 'l’aller-retour de ' : ''}${num(d.km)} km demande${d.roundTrip === true ? '' : 'nt'} ${num(d.needed)} cran${plural(Number(d.needed), '', 's')} de plein, ${roleLabel(str(d.role) as UnitRole, 1).toLowerCase()} n’en porte que ${num(d.held)}${d.course === true ? ', plein déjà payé compris' : ' — rechargez-la à l’ancre'}`,
    /** **La Doctrine du porte-avions** (ADR 0039 §4) : la fiche et la pastille le disent avant. */
    UNKNOWN_MOVEMENT: () => 'mouvement inconnu',
    NO_CARRIER_DOCTRINE: () => 'un mouvement parti ne se reprend pas',
    COURSE_ON_MISSION: () => 'ce mouvement porte une mission : son cap ne change pas',
    COURSE_TARGET_ON_MISSION: () =>
      'un cap neuf ne prend pas de mission : marche, attaque ou expédition seulement',
    COURSE_ALREADY_CHANGED: () => 'cap déjà changé : une fois par mouvement',
    /** `at` : l'heure de la mi-parcours, que la fiche dit (#449). */
    PAST_HALFWAY: (d) =>
      `mi-parcours passée${d.at === undefined ? '' : ` à ${str(d.at)}`} : le cap ne change plus`,
    NOT_AT_SEA: () => 'la doctrine ne vaut qu’en mer',
    /** **La Guerre éclair** (ADR 0039 §6) : la pastille le dit avant le lâcher. `type` : l'ordre
     *  qui n'enchaîne pas, absent pour une capture. */
    NO_BLITZKRIEG: () => 'une attaque vise une cible : seule la Guerre éclair en enchaîne deux',
    CHAIN_ATTACK_ONLY: (d) =>
      `${d.type === 'march' ? 'une marche' : d.type === 'raid' ? 'un raid' : 'une capture'} n’enchaîne pas — la Guerre éclair est une attaque à terre`,
    CHAIN_ASHORE_ONLY: () =>
      'la Guerre éclair est une attaque à terre : ni mer ni air sur ses deux routes',
    CHAIN_POSITION_ONLY: () =>
      'une colonne poursuivie n’est pas un lieu : la Guerre éclair enchaîne deux positions',
    SAME_TARGET: () => 'la seconde cible n’est pas la première',
    NOT_A_TRANSPORT: () => 'seuls un camion, un cargo ou un avion de transport se chargent',
    LOAD_NOT_A_SUPPLY: () =>
      'un transport ne prend ni vivres ni acier : munitions, pétrole, charbon',
    LOAD_AMOUNT_INVALID: () => 'on charge au moins un jeton, en nombre entier',
    FIRST_STEPS_INVALID: () => 'premiers pas illisibles',
    TRANSPORT_UNDERWAY: () => 'ce transport est en route : il se charge à l’arrêt',
    TRANSPORT_ON_TOUR: () => 'ce transport est en tournée : rappelez-le d’abord',
    LOAD_NOT_HERE: (d) =>
      d.role === 'cargo'
        ? 'un cargo se charge au port, ou au dépôt d’un avant-poste'
        : d.role === 'airTransport'
          ? 'un avion se charge à l’aérodrome, ou au dépôt d’une escale'
          : 'un camion se charge au QG ou à un entrepôt, ou au dépôt d’un avant-poste',
    NO_AIR_STOP: (d) =>
      `l’avion se pose à une escale : un avant-poste de niveau ${num(d.level)} au moins`,
    LOAD_FULL: (d) =>
      Number(d.room) <= 0
        ? `le transport est plein : ${num(d.capacity)} sur ${num(d.capacity)}`
        : `plus que ${num(d.room)} de place à bord, sur ${num(d.capacity)}`,
    NOTHING_TO_DELIVER: () => 'le transport est vide : chargez-le d’abord',
    DEPOT_NOT_STANDING: () => 'le point est encore en chantier : son dépôt n’existe pas',
    DEPOT_FULL: (d) => `le dépôt est plein : ${num(d.capacity)} au total`,
    FOREIGN_DEPOT: () =>
      'on ne livre qu’à ses propres dépôts : seul le Prêt-bail américain livre chez un autre',
    LEND_LEASE_TRANSPORTS_ONLY: () =>
      'un Prêt-bail ne porte que des transports : pas de garnison chez l’autre, débarquez d’abord',
    AIRDROP_AIR_ONLY: () => 'seul un avion de transport largue : camions et cargos se posent',
    NO_SQUAD_THERE: () => 'aucune de vos escouades ne se tient là',
    SQUAD_ANCHORED: () => 'cette escouade est ancrée : elle se recharge seule, sans paquet',
    SQUAD_SUPPLIED: () =>
      'rien à reprendre : coups et plein de l’escouade sont au complet, ou le paquet n’est pas de ce qui lui manque',
    TOUR_NOT_AT_LOADING_POINT: (d) =>
      `une tournée part d’un point de chargement : amenez ${
        d.role === 'cargo'
          ? 'le cargo au port'
          : d.role === 'airTransport'
            ? 'l’avion à l’aérodrome'
            : 'le camion au QG ou à un entrepôt'
      }, ou au dépôt d’un avant-poste`,
    TOUR_NO_STOP: () =>
      'une tournée passe par un arrêt au moins : lâchez le transport sur un de vos avant-postes ou une de vos exploitations',
    TOUR_TOO_LONG: (d) => `une tournée compte ${num(d.maximum)} arrêts au plus`,
    TOUR_STOP_TWICE: () => 'ce point est déjà un arrêt de la tournée',
    TOUR_PICKUP_NOT_OURS: () => 'on ne ramasse qu’à ses propres exploitations',
    TOUR_PICKUP_NOT_A_SITE: () =>
      'seule une exploitation a un tas à ramasser : ferme, mine ou puits',
    TOUR_PICKUP_NO_QUAY: () =>
      'aucun quai dans la région de cette exploitation : un cargo n’y accoste pas, envoyez un camion ou un avion',
    TOUR_PICKUP_NO_ROUTE: (d) =>
      `aucune route de ${str(d.from)} à ${str(d.to)} pour ce transport : il n’y ramassera pas`,
    NOT_ON_TOUR: () => 'ce transport n’est pas en tournée',
    /** **La ronde** (ADR 0037 §10, #376). */
    PATROL_ONE_TROOP: () => 'une ronde se fait à une seule troupe : n’en tenez qu’une',
    PATROL_LAND_COMBAT_ONLY: () =>
      'seules une infanterie, un blindé ou une artillerie font une ronde',
    PATROL_BUSY: () => 'cette troupe est déjà en route ou en ronde',
    PATROL_NOT_DRAWN: () => 'ce n’est pas une liaison tracée entre deux de vos avant-postes',
    PATROL_NOT_AT_END: () => 'pas à un bout de cette liaison : la troupe part de l’un des deux',
    PATROL_TAKEN: () => 'cette liaison a déjà sa ronde',
    NOT_ON_PATROL: () => 'cette troupe n’est pas en ronde',
    ON_PATROL: (d) =>
      `${roleLabel(str(d.role) as UnitRole, 1)} est en ronde : rappelez cette troupe d’abord`,
    NO_ROUNDS: () =>
      'à sec : plus un coup dans la colonne — elle marche, elle n’attaque pas ; elle se recharge à l’ancre',
    UNKNOWN_TROOP: () => 'troupe inconnue',
    DUPLICATE_TROOP: () => 'une troupe ne se nomme qu’une fois dans un mouvement',
    TROOP_NOT_AT_ORIGIN: () => 'la troupe ne stationne pas à cette adresse',
    /** **Le rôle fautif est nommé quand l'appelant le connaît** : la rose lit la colonne sous ses
     *  yeux et peut dire *quoi* bloque, le serveur refuse une charge utile qui ne le porte pas. */
    INFANTRY_ONLY: (d) =>
      d.role === undefined
        ? 'seule l’infanterie fonde un avant-poste'
        : `${aRoleName(d.role)} ne fonde pas — seule l’infanterie plante un point`,
    INFANTRY_REQUIRED: () => 'il faut au moins une troupe d’infanterie pour rapporter la charge',
    WAREHOUSE_TARGET_ONLY: () => 'seuls un entrepôt ou un site producteur se pillent',
    /** **La frappe** (ADR 0046 §3). */
    STRIKE_NEEDS_BOMBER: () => 'seul un bombardier frappe un bâtiment : il en faut au moins un',
    STRIKE_ESCORT_FIGHTERS_ONLY: () =>
      'une frappe ne part qu’avec des bombardiers et leurs chasseurs d’escorte',
    NOT_A_STRIKE_TARGET: () =>
      'un poste d’écoute ne se frappe pas : sa portée est le brouillard, pas une cible',
    STRIKE_NOT_IN_BLITZ: () => 'la Blitz n’a pas de frappe : on y capture',
    BUILDING_DISABLED: (d) =>
      d.building === 'hq'
        ? 'le QG est désactivé : il ne lance ni chantier ni recherche avant son retour'
        : d.building === 'researchCenter'
          ? 'le Centre de recherche est désactivé : aucune carte ne se pose avant son retour'
          : 'ce bâtiment est désactivé : il ne forme rien et rien n’en part',
    CAPTURE_NEEDS_INFANTRY: () => 'seule l’infanterie capture : il en faut au moins une troupe',
    CAPTURE_STARVING: () => 'l’armée a faim : elle ne capture plus avant d’être nourrie',
    CAPTURE_ON_FOOT: () => 'l’infanterie capture à pied : débarquez-la d’abord',
    INSUFFICIENT_FUNDS: (d) =>
      d.needed === undefined
        ? 'les fonds ne suffisent pas'
        : `il faut ${num(d.needed)} fonds — on en tient ${num(d.held)}`,
    TROOP_BOUND_REACHED: () => 'l’état-major ne peut en suivre davantage',
    NOT_IN_BLITZ: () => 'en Blitz on ne bâtit rien : on capture',
    BLITZ_MAP_UNFAIR: () =>
      'aucune carte équitable sur ce théâtre pour ce nombre de joueurs — la partie revient au salon',
    BLITZ_MAP_FAILED: () => 'la carte de départ n’a pas pu se poser — la partie revient au salon',
    NO_PORT_AT_DEPARTURE: () => 'aucun port là d’où part la colonne — on n’embarque pas sans quai',
    NO_AIRFIELD_AT_DEPARTURE: () =>
      'aucun aérodrome là d’où part la colonne — on ne décolle pas d’un champ',
    /** Le débarquement en deux temps (72a) : la phrase dit la plage, pas la règle — marcher vers
     *  l'intérieur est l'ordre d'après, et le joueur le donnera lui-même. **Depuis le 18/09 le
     *  large est permis** (règle 1) : la phrase ne sort donc plus que sur l'intérieur des terres,
     *  et c'est exactement ce qu'elle nomme. */
    LANDING_NEEDS_A_COAST: () => 'une colonne embarquée ne débarque que sur une côte',
    /** **Le large ne se quitte qu'à bord** (règle 3 du 18/09). La phrase dit ce qu'il faudrait —
     *  une coque — parce que c'est la seule chose que le joueur peut encore faire venir. */
    NO_HULL_AT_SEA: () => 'plus rien ne flotte sous cette pile — une coque, ou elle reste au large',
    /** **On ne fonde pas en mer** (règle 5 du 18/09) : un avant-poste ouvre du terrain, et le
     *  large n'en est pas. */
    NO_FOUNDING_AT_SEA: () => 'on ne fonde pas en mer — il n’y a pas de sol à ouvrir',
    LAND_TARGET_REQUIRED: () =>
      'une troupe terrestre doit viser la terre — embarquez-la pour traverser la mer',
    /** Malte, le centre de Naples : la terre est là, la route à pied n'y aboutit pas (#224). */
    NO_FOOTING: () => 'aucune route terrestre n’y mène — embarquez la colonne pour y débarquer',
    SEA_TARGET_REQUIRED: () => 'un navire doit viser la mer, une côte ou un port',
    /** Le lac se dit pour ce qu'il est : ni la terre d'une botte, ni le large d'une coque. */
    LAKE_TARGET: () => 'un lac ne se navigue pas et ne se foule pas — visez la terre ou la mer',
    /** The stack's footer prints this **before** the aim, not after the refusal: it says how
     *  many berths are short, because "il manque du transport" leaves the player counting — or,
     *  berths enough but scattered, that a troop sits in one transport only (ADR 0025 §2). */
    NOT_ENOUGH_LIFT: (d) =>
      `${num(d.needed)} place${plural(Number(d.needed), '', 's')} à embarquer pour ${num(
        d.offered,
      )} à bord — ${
        Number(d.needed) > Number(d.offered)
          ? `il en manque ${num(Number(d.needed) - Number(d.offered))}`
          : 'une troupe ne tient dans aucun transport'
      }`,
    AIRFIELD_TARGET_REQUIRED: () =>
      'un avion chargé de troupes ne descend que dans un de vos aérodromes',
    LAND_TROOPS_ONLY: () => 'seules les troupes terrestres embarquent',
    NO_TRANSPORT_HERE: () => 'aucun cargo ni porte-avions ici pour vous prendre à bord',
    AIRFIELD_BOARDING_ONLY: () => 'un avion n’embarque personne hors d’un aérodrome',
    TRUCK_SEATS_INFANTRY: () => 'un camion ne porte que l’infanterie',
    AIR_TRANSPORT_SEATS_INFANTRY: () =>
      'un avion de transport ne prend que l’infanterie — ni camion, ni canon, ni blindé',
    NOT_ABOARD: () => 'cette troupe n’est à bord d’aucun transport',
    DISEMBARK_AT_SEA: () => 'on ne débarque pas au large — gagnez une côte ou un port',
    NOT_A_SQUAD: () => 'une escouade, ce sont plusieurs pièces au même point du plateau',
    NO_SQUADS_IN_BLITZ: () => 'pas d’escouade en Blitz : une pièce par unité',
    SQUAD_CARRIES_LOOT: () => 'l’escouade porte un butin posé : elle le garde, et reste ensemble',
    NO_ROOM_TO_DISBAND: () =>
      'pas la place de se disperser entre la côte et la frontière — éloignez l’escouade du bord',
    STILL_ABOARD: () => 'cette troupe est à bord : débarquez-la d’abord',
    NO_CARGO_CAPACITY: () => 'aucune capacité libre pour ramener ce butin',
    UNKNOWN_OUTPOST: () => 'avant-poste inconnu',
    UNKNOWN_OBJECTIVE: () => 'objectif inconnu',
    OBJECTIVE_SPENT: () => 'cet objectif est épuisé : il n’y a plus rien à y prendre',
    /** Une colonne a chiffré son allure sous ce point : il ne disparaît pas sous elle. */
    OUTPOST_SERVING: () =>
      'une colonne marche dans la portée de ce point — il ne se démantèle pas sous elle',
    /** **On ne rénove pas sous le feu** (décision 3a du 15/09). Le refus dit l'état, pas une
     *  perte : le point revient, et un chantier déjà en file l'attend sans s'annuler. */
    OUTPOST_DISABLED: () => 'avant-poste hors service — aucun chantier n’y part tant qu’il l’est',
    OUTPOST_WORK_QUEUED: () => 'un chantier de cet avant-poste est déjà en file',
    SPECIALTY_REQUIRED: () =>
      'au niveau 2, l’avant-poste choisit sa spécialisation : magasin, guet ou fort',
    SPECIALTY_AT_LEVEL_TWO: () => 'la spécialisation se choisit au niveau 2',
    SPECIALTY_HELD: () => 'c’est déjà sa spécialisation',
    /** **Deux refus sous un même code** : marcher sur les siens, et fonder là où l'on bâtit déjà.
     *  La région nommée est ce qui sépare les deux — sans elle, « on ne marche pas sur les siens »
     *  répondrait à côté d'un geste qui n'est pas une marche. */
    FRIENDLY_TARGET: (d) =>
      d.region === undefined
        ? 'on ne marche pas sur les siens'
        : `${str(d.region)} porte déjà un de vos bâtiments`,
    ALREADY_HERE: () => 'cette pile y est déjà en garnison',
    EMPTY_MOVEMENT: () => 'un mouvement part avec au moins une troupe',
    OUTPOST_TARGET_ONLY: () => 'un raid marche sur un avant-poste et sur rien d’autre',
    POINT_TARGET_ONLY: () => 'une marche va sur un point de la carte et sur rien d’autre',
    POINT_OFF_MAP: () => 'ce point n’est pas sur la carte',
    /** ADR 0024 §4 : on attaque un relevé, pas un endroit. La phrase dit ce qu'il faut avoir
     *  fait avant — regarder — plutôt que de laisser croire à une portée qui manque. */
    NOTHING_TO_ATTACK: () =>
      'rien de relevé à cet endroit : un assaut vise un camp, une installation ou un avant-poste',
    /** Decision 70b, said of the first role the door is shut to: the rose borrows this very
     *  sentence before the click, the server answers it after. */
    NOT_A_GARRISON_FOR: (d) => `${aRoleName(d.role)} n’entre pas dans ${aBuildingName(d.building)}`,
    NOT_ORDERABLE: () => 'ce mouvement ne s’ordonne pas — le retour naît de la résolution',
    ONE_UNIT_ONLY: () => 'en Blitz, une unité part seule',
    OUTSIDE_THEATRE: () => 'hors du théâtre : la partie se joue dans son cadre',
    UNIT_TARGET_ONLY: () => 'en Blitz, une attaque vise une unité ennemie, pas un point',
    RELOADING: () => 'en rechargement : elle peut bouger, pas encore attaquer',
    BUILDING_OCCUPIED: () => 'une de vos unités tient déjà ce bâtiment — une seule par bâtiment',
    SITE_OCCUPIED: () =>
      'ce bâtiment n’est pas libre : une de vos unités s’y tient ou s’y forme — faites-la sortir pour recruter',
    ONE_GUN_ONLY: () => 'une pièce tire à la fois : levez une seule pièce d’artillerie',
    OUT_OF_GUNS_REACH: () => 'rien que l’artillerie puisse toucher : elle ne tire pas en l’air',
    ARTILLERY_ONLY: () => 'seule l’artillerie bombarde',
    INDIRECT_FIRE_ONLY: () => 'l’artillerie ne tire qu’à distance : bombardez',
    NOT_EMPLACED: (details) =>
      typeof details.seconds === 'number' && details.seconds > 0
        ? `pas encore en batterie : prête dans ${details.seconds} s`
        : 'pas encore en batterie : elle doit rester immobile un instant',
    TOO_CLOSE: (details) =>
      `trop près : ${num(details.km)} km, la zone morte en fait ${num(details.minimum)}`,
    ON_THE_MOVE: () => 'en route : l’artillerie ne tire qu’à l’arrêt',
    ABOARD: () => 'à bord d’un transport : une pièce transportée ne tire pas',
    OUT_OF_RANGE: (details) =>
      `hors de portée : ${num(details.km)} km pour ${num(details.maximum)}`,
    EMPTY_MESSAGE: () => 'un message vide ne part pas',
    MESSAGE_TOO_LONG: (d) => `${num(d.maximum)} caractères au plus — la ligne est courte`,
    UNKNOWN_RECIPIENT: () => 'ce destinataire n’est pas à la table',
    TELEGRAPH_TOO_FAST: () => 'un message par seconde — laissez la ligne respirer',
    UNKNOWN_COMBAT: () => 'ce combat n’a plus de compte rendu à rejouer',
    NOT_A_PARTY: () => 'on ne rejoue que ses propres combats',
  } satisfies Record<ErrorCode, (details: Record<string, unknown>) => string>,

  unexpectedError: 'une erreur imprévue est survenue — réessayez',

  /** Un onglet resté ouvert pendant un déploiement (`src/data/edition.ts`). */
  edition: {
    stale: 'une nouvelle édition du journal est parue — rechargez la page pour la lire',
    reloading: 'nouvelle édition du journal : rechargement de la page',
  },

  notifications: {
    kicker: 'dépêche — incident',
    /** Un avis n'est pas un incident : il dit qu'une action a pris, ailleurs. Un mot, comme le
     *  kicker d'une brève de journal. */
    noticeKicker: 'avis',
    close: 'fermer',
  },

  errorScreen: {
    kicker: 'liaison interrompue',
    title: 'le bureau ne répond plus',
    retry: 'réessayer',
    backHome: 'retour à l’accueil',
  },

  notFoundScreen: {
    kicker: 'adresse inconnue',
    title: 'page introuvable',
    message: 'cette adresse ne mène à aucune page du journal.',
  },

  common: {
    close: 'fermer',
    /** ‹ et › de l'en-tête d'une fiche au téléphone (#593) : l'objet voisin de sa famille. */
    previous: 'objet précédent',
    next: 'objet suivant',
    noNation: 'sans nation',
    dash: '—',
    /** Le niveau d'un bâtiment en abrégé, là où une ligne n'a pas la place du mot entier. */
    levelShort: (level: number) => `niv ${level}`,
    level: (level: number) => `niveau ${level}`,
    /** **Ce qu'un niveau rend** (ADR 0031), sur la fiche et sur l'aperçu d'élévation :
     *  « niveau 3 : −28 % ». Le premier niveau dure ce que dit le barème. */
    levelSpeed: (level: number) =>
      levelGain(level) === 0
        ? `niveau ${level} : durée du barème`
        : `niveau ${level} : −${levelGain(level)} %`,
    /** Le « ? » qui déplie une phrase d'aide : la phrase se lit une fois, le chiffre tous les jours. */
    help: 'aide',
  },

  /**
   * **La manchette : le titre du journal, et le journal est le jeu.** « WW » est un pavé
   * d'imprimeur, « SIM » la suite en didone — un logo au trait, jamais une image : il doit vivre
   * à toutes les tailles et prendre l'encre du support sans qu'on repasse par un fichier.
   */
  masthead: {
    article: 'la',
    word: 'Manchette',
    dateline: 'le monde en jeu — édition de guerre',
    title: 'La Manchette',
  },

  /** **Les crédits** (`/credits`) : chaque ligne est justifiée par un fichier du dépôt — les
   *  générateurs de `scripts/`, `index.html`, `package.json`. Les liens de licence et de source
   *  sont ceux que les licences exigent quand elles en exigent. */
  credits: {
    title: 'Crédits',
    tagline: 'sources et licences',
    open: 'crédits',
    sources: [
      {
        name: 'Natural Earth',
        use: 'Littoraux, frontières et régions admin-1 de la carte.',
        licence: 'Domaine public.',
        attribution:
          'Made with Natural Earth. Free vector and raster map data @ naturalearthdata.com.',
      },
      {
        name: 'GeoBasis-DE / BKG',
        use: 'Découpage de la Bavière, du Bade-Wurtemberg et de la Hesse en Regierungsbezirke (VG2500).',
        licence: 'Licence de données Allemagne – attribution – version 2.0 (dl-de/by-2-0).',
        attribution: '© GeoBasis-DE / BKG (2025), données modifiées',
        licenceUrl: 'https://www.govdata.de/dl-de/by-2-0',
        sourceUrl: 'https://daten.gdz.bkg.bund.de/produkte/vg/vg2500/',
      },
      {
        name: 'NOAA NCEI — ETOPO 2022',
        use: 'Classement des régions par relief, climat, forêt (relief).',
        licence: 'Domaine public (États-Unis).',
        attribution: 'NOAA NCEI (2022), ETOPO 2022 Global Relief Model, doi:10.25921/fd45-gt74',
      },
      {
        name: 'Köppen-Geiger (Beck et al. 2023)',
        use: 'Classement des régions par relief, climat, forêt (climat).',
        licence: 'CC BY 4.0.',
        attribution:
          'Beck, H. E. et al., High-resolution (1 km) Köppen-Geiger maps for 1901–2099, Scientific Data 10, 724 (2023) ; figshare doi:10.6084/m9.figshare.21789074',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
      },
      {
        name: 'Hansen et al. 2013, agrégé par Wallace et al.',
        use: 'Classement des régions par relief, climat, forêt (couvert forestier).',
        licence: 'CC BY 4.0.',
        attribution:
          'Hansen, M. C. et al., Science 342, 850 (2013) — Hansen/UMD/Google/USGS/NASA ; agrégat : Wallace et al., doi:10.5281/zenodo.16930105',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
        sourceUrl: 'https://zenodo.org/records/16930105',
      },
      {
        name: 'Archivo Narrow, Bodoni Moda, IBM Plex Mono, Source Serif 4',
        use: 'Les caractères du journal, servis par Google Fonts.',
        licence: 'SIL Open Font License 1.1.',
      },
      {
        name: 'country-flag-icons',
        use: 'Les drapeaux des nations.',
        licence: 'MIT.',
        attribution: '© 2020 catamphetamine',
        licenceUrl: 'https://gitlab.com/catamphetamine/country-flag-icons/-/blob/master/LICENSE',
      },
      {
        name: 'i18n-iso-countries',
        use: 'Les noms des pays.',
        licence: 'MIT.',
        attribution: '© 2016 widdix GmbH',
        licenceUrl: 'https://github.com/michaelwittig/node-i18n-iso-countries/blob/master/LICENSE',
      },
    ] as {
      name: string;
      use: string;
      licence: string;
      attribution?: string;
      licenceUrl?: string;
      sourceUrl?: string;
    }[],
    software:
      'Le jeu repose sur des logiciels libres, dont three.js, React, TanStack Router et Convex.',
  },

  auth: {
    dateline: 'bureau des engagements',
    tabs: 'accès au dossier',
    haveFile: 'Se connecter',
    openFile: 'Créer un compte',
    cardTitle: 'Carte d’accréditation',
    requestTitle: 'Demande d’accréditation',
    newCorrespondent: 'nouveau correspondant',
    cardNumber: (length: number) => `n° ${length === 0 ? '····' : String(length * 731 + 1940)}`,
    portraitCaption: 'photographie non exigée',
    nicknameLabel: 'nom de guerre',
    nicknamePlaceholder: 'le pseudo que la table lira',
    nicknameNote: '3 à 16 caractères — public, il signe vos télégrammes',
    nicknameFree: 'libre à l’écriture — le serveur tranchera',
    nicknameRule: '3 à 16 caractères visibles',
    nicknameMissing: 'il manque votre nom de guerre',
    passwordMissing: 'il manque votre mot de passe',
    passwordLabel: 'mot de passe',
    passwordPlaceholder: '••••••••',
    /** **Il n'y a pas d'e-mail** (ADR 0022), donc pas de « mot de passe oublié » : la phrase
     *  le dit avant la perte, pas après. */
    passwordNote:
      'aucun e-mail : un mot de passe perdu se remet à zéro, demandez à celui qui vous a invité',
    showPassword: 'voir',
    hidePassword: 'cacher',
    /** Venu de « fonder » : la suite que la carte annonce avant le premier champ. */
    foundNext: 'Un pseudo, un mot de passe, puis vous fondez votre partie.',
    passwordRule: '8 caractères au moins',
    loginSubmit: 'entrer',
    registerSubmit: 'ouvrir le dossier',
    loginAndJoin: 'entrer et répondre présent',
    registerAndJoin: 'ouvrir le dossier et répondre présent',
    accredited: 'accrédité',
    fileOpened: 'dossier ouvert',
    pending: 'en ligne…',
    signedIn: (nickname: string) => `dossier ${ofName(nickname)}`,
    logout: 'se déconnecter',
    logoutNote:
      'la place reste au compte — on ferme un appareil, on ne rend pas son siège. Reconnectez-vous et la partie est là.',
    logoutOthers: 'déconnecter les autres appareils',
    logoutOthersNote:
      'ferme ce compte partout ailleurs et y coupe les notifications. Cet appareil reste connecté.',
    logoutOthersDone: (closed: number) =>
      closed === 0
        ? 'aucun autre appareil n’était connecté'
        : `${closed} ${plural(closed, 'session fermée', 'sessions fermées')}`,
    noBackend:
      'Aucun backend configuré (VITE_CONVEX_URL absent). Lancez la pile locale avec docker compose up — voir deploiement/README.md.',
  },
  /** **Le télégramme d'invitation** (`/rejoindre/CODE`) : qui invite, la table, l'ordre, la
   *  réponse. Les refus sont des télégrammes « regrettons » (`fr.table.refusals`). */
  invitation: {
    opening: 'Ouverture de l’invitation…',
    tagline: 'une place vous attend à la table',
    readOrder: 'lire l’ordre d’opérations complet',
    setBy: (founder: string) => `réglé par ${founder} — il peut encore changer`,
    blitzOrder: (
      theatre: string | null,
      when: string | null,
    ): ReadonlyArray<readonly [string, string]> => [
      ['mode', 'Blitz — 2 h, tous ensemble'],
      ['théâtre', theatre ?? 'tiré au sort au lancement'],
      [
        'rendez-vous',
        when === null ? 'dès que la table est complète' : `${when}, dans votre heure`,
      ],
      ['nations', 'identiques : drapeau et figurines'],
      ['victoire', 'prendre le QG adverse ; à 2 h, le plus gros revenu'],
    ],
    mondialeOrder: (
      capture: number,
      durationHours: number,
    ): ReadonlyArray<readonly [string, string]> => [
      ['mode', `Mondiale — ${clockLabel(durationHours)}, deux ou trois visites par jour`],
      ['terrain', 'le monde entier'],
      ['capture d’un QG', `${capture} heures, suspendue pendant le repos du défenseur`],
      ['vos engagements', 'une plage de repos de 7 h, publique'],
      ['nations', 'une chacune ; quatre ont un atout'],
    ],
    reply: 'répondre',
    takeSeat: (founder: string) =>
      founder === '' ? 'Prendre place à la table' : `Prendre place à la table ${ofName(founder)}`,
    alreadySeated: 'déjà à table',
    yourSeat: (others: number) =>
      others === 0
        ? 'votre place, si vous la prenez'
        : `votre place, si vous la prenez — et ${others === 1 ? 'une autre libre' : `${num(others)} autres libres`}`,
    signedIn: (nickname: string) => `Vous entrez sous le nom ${ofName(nickname)}.`,
    notYou: 'Ce n’est pas vous ?',
    join: 'répondre présent — rejoindre la table',
    resume: 'reprendre ma place',
    addRendezvous: 'ajouter le rendez-vous à l’agenda',
    toHome: 'retour à l’accueil',
    bureauAnswer: 'réponse du bureau des dépêches',
    bureau: 'bureau des dépêches',
    doorClosed: 'la porte est fermée',
    myGames: 'à mes parties',
    retype: 'ressaisir le code',
    /** Le compte est né, la place non : le salon s'est rempli entre-temps. Le dossier est gardé. */
    accountKept: 'Votre dossier est ouvert et gardé — il vous attend à l’accueil.',
  },

  /** **La une de mon édition** (`/accueil`) : mes parties en articles, triés par urgence. */
  home: {
    edition: (nickname: string) => `le monde en jeu — édition ${ofName(nickname)}`,
    onTheFront: 'à la une',
    emptyHeadline: 'Aucune partie à votre nom',
    emptyStand:
      'Composez la vôtre, ouvrez le code qu’on vous a envoyé, ou prenez place à une petite annonce.',
    adsLabel: 'petites annonces',
    adCorner: 'petite annonce',
    foundTitle: 'Fonder une partie',
    foundNote: 'Une soirée en Blitz, ou une semaine en Mondiale.',
    foundSubmit: 'fonder',
    codeLabel: 'code de partie',
    haveCode: 'j’ai un code',
    /** Les petites annonces (#654) : les Mondiales publiées qu'on peut encore rejoindre. */
    listings: {
      corner: 'petites annonces',
      title: 'Mondiales ouvertes',
      none: 'Aucune Mondiale publiée pour l’instant. Fondez-en une et publiez-la au salon.',
      by: (founder: string | null, days: number) =>
        `${founder === null ? 'Mondiale' : `chez ${founder}`} · ${fr.found.days(days)}`,
      seats: (players: number, maximum: number) =>
        `${num(players)} inscrit${plural(players, '', 's')} sur ${num(maximum)}`,
      waiting: (missing: number) =>
        `départ fixé dès ${spelled(missing)} inscrit${plural(missing, '', 's')} de plus`,
      departure: (at: number, now: number) => `départ ${rendezvousLabel(at, now)}`,
      join: 'prendre place',
      joinAria: (founder: string | null) =>
        founder === null ? 'prendre place à cette Mondiale' : `prendre place chez ${founder}`,
    },
    othersHeader: 'vos autres parties',
    othersNote: 'de la plus pressante à la plus ancienne',
    atTable: 'à table',
    freeSeats: (count: number) => (count === 1 ? 'une place libre' : `${num(count)} places libres`),
    blitzLobbyHeadline: (at: number | null, now: number, theatre: string, seats: number) =>
      at === null
        ? `La Blitz ${ofPlace(theatre)} se jouera à ${spelled(seats)}, dès que la table est complète`
        : `${upperFirst(fr.table.dayWord(at, now))} à ${fr.table.shortHour(at)}, la Blitz ${ofPlace(theatre)} se joue à ${spelled(seats)}`,
    keptForYou: (founder: string, free: number) =>
      `${founder} vous a gardé une place.${free > 0 ? ` ${upperFirst(fr.home.freeSeats(free))}.` : ''}`,
    yourTable: (free: number) =>
      free === 0
        ? 'Votre table est complète.'
        : `Vous tenez la table : ${fr.home.freeSeats(free)}.`,
    lobbyCode: (code: string) => `salon ${code}`,
    listedKicker: 'petite annonce',
    listedHeadline: (seated: number, cap: number, departureAt: number | null, now: number) =>
      departureAt === null
        ? `${upperFirst(spelled(seated))} inscrit${plural(seated, '', 's')} sur ${spelled(cap)} : le départ attend son minimum`
        : `Départ ${rendezvousLabel(departureAt, now)}, à ${spelled(seated)} sur ${spelled(cap)}`,
    lobbyHeadline: (seated: number, cap: number, ready: number, waiting: string) =>
      `${upperFirst(spelled(seated))} à table sur ${spelled(cap)}, ${ready === 0 ? 'aucun prêt' : `${spelled(ready)} prêt${plural(ready, '', 's')}`} : ${waiting}`,
    waitingNation: (blitz: boolean) =>
      blitz ? 'on attend votre drapeau' : 'on attend votre nation',
    waitingReady: 'on attend votre « prêt »',
    waitingLaunch: 'on vous attend pour lancer',
    waitingOthers: 'on attend les autres',
    blitzRunning: (theatre: string) => `La Blitz ${ofPlace(theatre)} est en cours`,
    mondialeRunning: (nation: string) => `La guerre court : ${nation} attend vos ordres`,
    observing: (nation: string) => `Défaite : vous observez la fin, depuis ${nation}`,
    endsIn: (left: string) => `fin dans ${left}`,
    dayOf: (launchedAt: number, now: number, durationHours: number) => {
      const days = Math.ceil(durationHours / 24);
      return `jour ${num(Math.min(days, Math.floor((now - launchedAt) / 86_400_000) + 1))} sur ${num(days)}`;
    },
    day: (at: number) =>
      new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' }).format(new Date(at)),
    joinTable: 'rejoindre la table',
    toLobby: 'au salon',
    resumeAs: (nation: string) => `reprendre — ${nation}`,
    observe: 'observer',
    readBack: 'relire la partie',
    concluded: 'conclue',
    concludedNoWinner: 'Saison close, sans vainqueur',
    won: (nation: string) => `${nation} l’emporte`,
    youWereDefeated: 'vous aviez déposé les armes',
    moreMenu: 'plus…',
    addToCalendar: 'ajouter à l’agenda',
    calendarTitle: (theatre: string) => `${fr.masthead.title} — Blitz ${ofPlace(theatre)}`,
    footerLeft: 'entre amis · sur invitation',
  },

  lobby: {
    preparingMap: 'L’état-major prépare la carte…',
    opening: 'Ouverture du salon…',
    quit: 'quitter',
    founder: 'fondateur',
    destroy: 'supprimer la partie',
    destroyConfirm: 'confirmer — tout est effacé, sauf l’édition finale d’une Mondiale',
    destroyCancel: 'annuler',
    destroyNote:
      'la partie disparaît pour tous les joueurs, sans retour ; en Mondiale, l’édition finale reste à chacun.',
    pace: (hours: number) =>
      hours < 72 ? `${num(hours)} heures` : `${num(Math.round(hours / 24))} jours`,
    paceNone: 'sans horloge',
  },

  /** **L'ordre d'opérations** (`/fonder`) : la fondation d'une partie, et le télégramme en face. */
  found: {
    back: '← à la une',
    title: 'Ordre d’opérations',
    headline: 'Quelle guerre fondez-vous ?',
    foundBlitz: (theatre: string, when: string) => `fonder une Blitz — ${theatre}, ${when}`,
    foundMondiale: 'fonder une Mondiale — sept jours',
    later:
      'Le reste de l’ordre — théâtre, rendez-vous, durée, capture, places — se règle au salon, jusqu’au lancement.',
    modes: {
      blitz: {
        span: 'une soirée',
        facts: [
          ['horloge', '2 h, tous présents à l’heure dite'],
          ['table', '2 à 4 joueurs, nations identiques'],
          ['terrain', 'un théâtre'],
          ['victoire', 'prendre le QG adverse ; à 2 h, le plus gros revenu'],
        ],
      },
      mondiale: {
        span: 'quelques jours',
        facts: [
          ['horloge', '3 à 14 jours, deux ou trois visites par jour'],
          ['table', '2 à 8 joueurs, une nation chacun'],
          ['terrain', 'le monde entier'],
          ['victoire', 'quatre des Sept tenus 24 h, ou tous les QG adverses'],
        ],
      },
    } satisfies Record<
      SeasonMode,
      { span: string; facts: ReadonlyArray<readonly [string, string]> }
    >,
    theatreTitle: 'Le théâtre',
    custom: 'autre heure',
    full: 'table complète',
    customLabel: 'date et heure du rendez-vous',
    hours: (hours: number) => `${num(hours)} heures`,
    days: (days: number) => `${num(days)} jours`,
    seats: (count: number) => `${num(count)} places`,
  },

  /** **La table d'état-major** (`/salon`) et ce qu'elle partage avec la une et le télégramme. */
  table: {
    you: 'vous',
    draw: 'Au sort',
    world: 'Le monde',
    world1940: 'Le monde, 1940',
    generalMap: 'carte générale',
    capital: {
      france: 'Paris',
      uk: 'Londres',
      usa: 'Washington',
      ussr: 'Moscou',
      germany: 'Berlin',
      japan: 'Tokyo',
      italy: 'Rome',
      china: 'Chongqing',
    } satisfies Record<Nation, string>,
    sheetNeighbours: 'Voisins',
    sheetNoNeighbour: 'aucun à terre',
    sheetNearPoints: 'Points proches',
    sheetNoNearPoint: 'aucun',
    classicNation: 'Nation classique',
    classicRule: 'aucune règle brisée, rien à apprendre',
    heldBy: (nick: string) => `prise par ${nick}`,
    restHint: 'Survolez un jeton : la nation se teinte, sa fiche s’écrit ici.',
    sevenLegend: 'Les Sept',
    sevenRule: 'quatre points tenus 24 h l’emportent',
    worldSheet: 'carte générale',
    theatreSheet: 'théâtre',
    staffSheet: (sheet: string) => `état-major · ${sheet}`,
    worldKm: '0 · 2500 · 5000 km',
    worldSeas: [
      ['Océan Pacifique', -104, 4, 1],
      ['Atlantique', -38, 30, 1],
      ['Océan Indien', 78, -20, 1],
    ] as ReadonlyArray<readonly [string, number, number, number]>,
    sheets: {
      europe: {
        title: 'Théâtre d’Europe',
        sheet: 'feuille I',
        km: '0 · 250 · 500 km',
        seas: [
          ['Atlantique', -7, 47, 1],
          ['mer du Nord', 3.2, 56.5, 0.8],
          ['Méditerranée', 18, 35.6, 0.8],
          ['Baltique', 19.5, 57.8, 0.7],
        ],
      },
      mediterranean: {
        title: 'Théâtre de la Méditerranée',
        sheet: 'feuille II',
        km: '0 · 200 · 400 km',
        seas: [
          ['Méditerranée', 17, 34.2, 1],
          ['mer Noire', 34, 43.3, 0.7],
          ['Atlantique', -8, 33, 0.7],
        ],
      },
      pacific: {
        title: 'Théâtre du Pacifique',
        sheet: 'feuille III',
        km: '0 · 1000 · 2000 km',
        seas: [
          ['Océan Pacifique', 185, 10, 1.1],
          ['mer de Corail', 156, -18, 0.7],
          ['mer de Chine', 114, 14, 0.7],
        ],
      },
      americas: {
        title: 'Théâtre des Amériques',
        sheet: 'feuille IV',
        km: '0 · 1000 · 2000 km',
        seas: [
          ['Atlantique', -45, 25, 1],
          ['Pacifique', -112, 2, 1],
          ['mer des Caraïbes', -76, 14.5, 0.7],
        ],
      },
    } satisfies Record<
      TheatreId,
      {
        title: string;
        sheet: string;
        km: string;
        seas: ReadonlyArray<readonly [string, number, number, number]>;
      }
    >,
    shortNation: {
      france: 'France',
      uk: 'R.-Uni',
      usa: 'É.-Unis',
      ussr: 'URSS',
      germany: 'Allemagne',
      japan: 'Japon',
      italy: 'Italie',
      china: 'Chine',
    } satisfies Record<Nation, string>,
    codeLabel: 'code de partie',
    rendezvous: 'rendez-vous',
    /** Les petites annonces au salon (#654). */
    departure: 'départ',
    departureAria: (when: string, left: string) => `Départ ${when}, dans ${left}`,
    listing: 'annonce',
    listedYes: 'aux petites annonces',
    listedNo: 'par code seulement',
    listedNote: 'part seule à son heure',
    listOn: 'publier aux petites annonces',
    listOff: 'retirer l’annonce',
    listedOn: 'salon publié aux petites annonces',
    listedOff: 'annonce retirée',
    listedLocked: 'départ fixé : l’annonce reste',
    departureWaiting: (minimum: number) => `fixé à ${spelled(minimum)} inscrits`,
    departureRule:
      'Au minimum d’inscrits, le départ se fixe à une heure ronde 24 h plus tard au moins ; salon plein, il avance à une heure ronde 1 h plus tard au moins.',
    sayListedShort: (missing: number, minimum: number) =>
      `Il manque ${spelled(missing)} inscrit${plural(missing, '', 's')} pour fixer le départ — il se fixe à ${spelled(minimum)}.`,
    sayListedAt: (when: string) => `Départ ${when}, avec les inscrits : pas de « prêt » à donner.`,
    rendezvousAria: (when: string, left: string) => `Rendez-vous ${when}, dans ${left}`,
    in: 'dans',
    whenFull: 'dès que la table est complète',
    hour: (at: number) =>
      new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(at)),
    shortHour: (at: number) => {
      const date = new Date(at);
      const minutes = date.getMinutes();
      return `${date.getHours()} h${minutes === 0 ? '' : ` ${String(minutes).padStart(2, '0')}`}`;
    },
    clock: (minutes: number) =>
      `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
    /** « ce soir », « demain », ou le jour en toutes lettres. */
    dayWord: (at: number, now: number) => {
      const day = (instant: number) => {
        const date = new Date(instant);
        return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
      };
      const gap = day(at) - day(now);
      if (gap === 0) return new Date(at).getHours() >= 18 ? 'ce soir' : 'aujourd’hui';
      if (gap === 1) return 'demain';
      return new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date(at));
    },
    /** Inviter tient en un geste : le lien part au presse-papiers, ou dans la feuille de partage
     *  du téléphone. */
    inviteNow: (finger: boolean) =>
      finger ? 'partager l’invitation' : 'copier le lien d’invitation',
    offerLink: (finger: boolean) => (finger ? 'partager le lien' : 'copier le lien'),
    linkSent: 'lien copié',
    linkCopied: 'Lien d’invitation copié : collez-le à qui vous voulez à table.',
    linkByHand: (url: string) => `Le lien ne s’est pas copié. Le voici : ${url}`,
    shareText: (founder: string) => `${founder} vous convie à sa table.`,
    full: 'table complète',
    copyCode: 'copier le code',
    copyCodeAria: (code: string) => `Code de partie ${code} : le copier`,
    codeCopied: (code: string) => `Code ${code} copié.`,
    tableLabel: 'la table',
    toChoose: (blitz: boolean) => (blitz ? 'drapeau à choisir' : 'nation à choisir'),
    atTable: 'à la table',
    away: 'absent',
    awayFor: (minutes: number) =>
      minutes < 1 ? 'vient de quitter la table' : `parti il y a ${num(minutes)} min`,
    ready: 'prêt',
    restRange: (start: number, end: number) =>
      `repos ${fr.table.clock(start)}–${fr.table.clock(end)}`,
    seatAria: (seat: {
      nickname: string;
      mine: boolean;
      founder: boolean;
      bot: boolean;
      nation: string | null;
      blitz: boolean;
      presence: string;
      ready: boolean;
    }) =>
      [
        `${seat.nickname}${seat.mine ? ' (vous)' : ''}${seat.founder ? ', fondateur' : ''}${seat.bot ? ', bot joué par le serveur' : ''}`,
        seat.nation ?? (seat.blitz ? 'sans drapeau' : 'sans nation'),
        seat.presence,
        seat.ready ? 'prêt' : 'pas prêt',
      ].join(' — '),
    /** Les bots du salon (#704) : un adversaire facile que le serveur joue. */
    addBot: 'ajouter un bot',
    addBotNote: 'un adversaire facile',
    bot: 'bot',
    removeBot: (nickname: string) => `retirer ${nickname} de la table`,
    removeBotShort: 'retirer',
    yourFlag: 'votre drapeau',
    yourNation: 'votre nation',
    takenBy: (nickname: string) => `prise par ${nickname}`,
    /** The phone registry: the button on the row shown, and the status line that goes with it. */
    take: (nation: Nation) => `Prendre ${theNation(nation)}`,
    freeSay: (nation: Nation) => `${fr.nations[nation]} : libre, à prendre.`,
    takenSay: (nation: Nation, nickname: string) =>
      `${fr.nations[nation]} : déjà prise par ${nickname}. Premier arrivé, premier servi.`,
    /** The four sheets of the phone map, the nation shown picks one (`phoneSheetOf`). */
    phoneSheets: {
      europe: 'Feuille d’Europe',
      america: 'Feuille d’Amérique',
      russia: 'Feuille de Russie',
      asia: 'Feuille d’Asie',
    },
    restFrom: 'repos dès',
    restLabel: 'début de votre plage de repos, heure locale',
    restUntil: (end: string) => `jusqu’à ${end} · publique`,
    restExplain:
      'Vos heures de sommeil : pendant ce créneau, votre QG ne peut pas être capturé. Toute la table les voit.',
    readyStamp: 'tamponner « prêt »',
    readyLift: 'lever mon « prêt »',
    /** Ce que la table attend de moi, en une phrase : ma nation, puis mon « prêt ». */
    sayNation: (blitz: boolean) =>
      blitz
        ? 'Choisissez votre drapeau : en Blitz, les nations sont identiques.'
        : 'Choisissez votre nation : premier arrivé, premier servi.',
    sayReady: 'Votre place est prise. Tamponnez « prêt » quand vous l’êtes.',
    launchBlitz: 'lancer la partie — irréversible',
    launchSeason: 'lancer la saison — irréversible',
    allReadyYou: 'Toute la table est prête : à vous de lancer.',
    allReadyFounder: (founder: string) => `Toute la table est prête : ${founder} peut lancer.`,
    waitNationOf: (nickname: string, blitz: boolean) =>
      `${blitz ? 'le drapeau' : 'la nation'} ${ofName(nickname)}`,
    waitAtTable: (nickname: string) => `${nickname} à la table`,
    waitReady: (count: number) => `${spelled(count)} « prêt »`,
    waitSecond: 'un deuxième joueur',
    waitingFor: (parts: ReadonlyArray<string>) =>
      parts.length === 0 ? '' : `On attend ${parts.join(', ')}.`,
    withoutAbsents: (hour: string) =>
      ` À ${hour}, vous pourrez lancer sans attendre les absents : ils vous rejoindront en route.`,
    hourCome: ' L’heure est passée : lancez, les absents vous rejoindront en route.',
    setAnHour: ' Fixez une heure : passée, vous lancerez sans attendre les absents.',
    orderChanged: (what: string) => `${what} : l’ordre a changé, les « prêt » sont levés.`,
    edit: 'modifier',
    done: 'terminer',
    by: (founder: string) => `par ${founder}`,
    theatre: 'théâtre',
    onTheMap: 'se choisit sur la carte',
    seatsTerm: 'places',
    seatsOf: (seated: number, cap: number) => `${num(seated)} sur ${num(cap)}`,
    seatLess: 'une place de moins',
    seatMore: 'une place de plus',
    victory: 'victoire',
    blitzVictory: 'prendre le QG adverse',
    duration: 'durée',
    durationNet: 'l’horloge sert de filet : quatre points tenus 24 h l’emportent avant',
    hqCapture: 'capture d’un QG',
    captureRest: 'suspendue pendant le repos du défenseur',
    remindShort: 'rappel 15 min avant',
    remindOn: 'Rappel 15 min avant',
    remindOff: 'Sans rappel',
    liftsReady: 'Chaque modification lève les « prêt ».',
    wholeOrder: 'tout l’ordre',
    blitzMore: [
      ['horloge', '2 h, tous ensemble'],
      ['nations', 'identiques : drapeau et figurines'],
      ['départ', 'un QG, une caserne, un fantassin chacun ; postes tirés au lancement'],
      ['à 2 h', 'le plus gros revenu l’emporte'],
      [
        'absent à l’heure',
        'le fondateur peut lancer sans l’attendre ; il garde sa place et rejoint en route',
      ],
      ['après le lancement', 'la table se ferme'],
    ] as ReadonlyArray<readonly [string, string]>,
    mondialeMore: (
      founder: string | null,
      durationHours: number,
    ): ReadonlyArray<readonly [string, string]> => [
      ['horloge', `${clockLabel(durationHours)}, deux ou trois visites par jour`],
      ['terrain', 'le monde entier'],
      ['nations', 'une chacune ; quatre ont un atout'],
      ['victoire', 'quatre des Sept tenus 24 h, ou tous les QG adverses'],
      ['après le départ', 'la table se ferme'],
      ['départ', founder === null ? 'quand vous lancez' : `quand ${founder} lance`],
    ],
    generalChannel: 'canal général',
    privateWith: (nickname: string) => `conversation privée avec ${nickname}`,
    fold: 'replier',
    foldWire: 'replier le télégraphe',
    open: 'ouvrir',
    openWire: (unread: number) =>
      unread === 0 ? 'ouvrir le télégraphe' : `ouvrir le télégraphe, ${num(unread)} non lus`,
    wireSilent: 'La ligne est muette — personne n’a encore télégraphié.',
    telegram: {
      title: 'TÉLÉGRAMME',
      number: (code: string) => `n° ${code}`,
      stop: 'STOP',
      service: 'la manchette · service des dépêches',
      label: (text: string) => `Télégramme : ${text.replace(/ STOP/g, '.')}`,
      origin: 'origine',
      words: 'mots',
      filed: 'déposé',
      link: 'lien',
      answer: 'réponse',
      none: 'aucune',
      paid: 'indications de service : réponse payée',
      regrets: 'indications de service : regrets',
      valid: 'valable jusqu’au lancement',
      file: 'à classer',
      tableOf: (founder: string) => `table ${ofName(founder)}`,
      filedAt: (at: number) =>
        new Intl.DateTimeFormat('fr-FR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
          .format(new Date(at))
          .replace('/', '·')
          .replace(' ', ' '),
      blitzLines: ({
        from,
        theatre,
        when,
        seats,
      }: {
        from: string;
        theatre: string | null;
        when: string | null;
        seats: { taken: number | null; cap: number };
      }) => [
        `${from} vous convie à sa table`,
        theatre === null
          ? 'Blitz STOP théâtre tiré au sort STOP deux heures de jeu'
          : `Blitz — ${theatre} STOP deux heures de jeu`,
        when === null ? 'Rendez-vous dès que la table est complète' : `Rendez-vous ${when}`,
        seats.taken === null
          ? `${spelled(seats.cap)} places STOP nations identiques`
          : `${spelledFeminine(seats.taken)} place${plural(seats.taken, '', 's')} prise${plural(seats.taken, '', 's')} sur ${spelled(seats.cap)}`,
        'Soyez présent à l’heure',
      ],
      mondialeLines: ({
        from,
        capture,
        days,
        seats,
      }: {
        from: string;
        capture: number;
        days: number;
        seats: { taken: number | null; cap: number };
      }) => [
        `${from} vous convie`,
        `Mondiale STOP ${spelled(days)} jours STOP le monde entier`,
        'Départ quand la table est prête',
        `Capture d’un QG en ${capture === 24 ? 'vingt-quatre' : 'douze'} heures`,
        seats.taken === null
          ? `Jusqu’à ${spelled(seats.cap)} places STOP choisissez votre nation`
          : `${spelledFeminine(seats.taken)} place${plural(seats.taken, '', 's')} prise${plural(seats.taken, '', 's')} sur ${spelled(seats.cap)}`,
      ],
    },
    /** **Chaque refus de `joinRefusalOf` a son télégramme et son issue** (choix 19). */
    refusals: {
      BLITZ_FULL: (c: RefusalContext) => ({
        title: 'Table complète',
        lines: [
          'Regrettons',
          `La table${c.founder === null ? '' : ` ${ofName(c.founder)}`} est complète`,
          `${spelled(c.maximum)} joueurs sur ${spelled(c.maximum)}`,
        ],
        paragraph:
          'Les chaises sont prises. Rien n’est perdu : composez la vôtre, avec les mêmes réglages.',
        found:
          c.theatre === null
            ? 'fonder une Blitz à mon tour'
            : `fonder une Blitz ${ofPlace(c.theatre)} à mon tour`,
      }),
      LOBBY_FULL: (c: RefusalContext) => ({
        title: 'Salon complet',
        lines: [
          'Regrettons',
          `Le salon${c.founder === null ? '' : ` ${ofName(c.founder)}`} est complet`,
          `${spelled(c.maximum)} joueurs sur ${spelled(c.maximum)}`,
        ],
        paragraph: 'Toutes les places de cette Mondiale sont prises.',
        found: 'composer une Mondiale',
      }),
      BLITZ_STARTED: (c: RefusalContext) => ({
        title: 'Partie commencée',
        lines: ['Regrettons', 'La Blitz a commencé', 'Elle ne se rejoint pas en cours'],
        paragraph:
          'Une Blitz se joue ensemble, du premier ordre au dernier : la table s’est fermée au lancement.',
        found: c.theatre === null ? 'fonder une Blitz' : `fonder une Blitz ${ofPlace(c.theatre)}`,
      }),
      REGISTRATION_CLOSED: () => ({
        title: 'Partie commencée',
        lines: ['Regrettons', 'La Mondiale a commencé', 'Elle ne se rejoint pas en cours'],
        paragraph:
          'Une Mondiale se joue entre ceux qui étaient au départ : la table s’est fermée au lancement.',
        found: 'composer une Mondiale',
      }),
      SEASON_CONCLUDED: () => ({
        title: 'Saison conclue',
        lines: ['Regrettons', 'Cette saison est conclue'],
        paragraph:
          'Elle se relit, elle ne se joue plus — et seuls ceux qui y avaient une place la relisent.',
        found: null,
      }),
      UNKNOWN_GAME_CODE: () => ({
        title: 'Code inconnu',
        lines: ['Code inconnu', 'Vérifiez les six caractères', 'Ni O ni 0 ni I ni 1'],
        paragraph:
          'Aucune partie ne porte ce code. Une faute de frappe, ou une partie mise au rebut par son fondateur.',
        found: null,
      }),
    } satisfies Record<
      Exclude<JoinRefusal, 'SEAT_TAKEN'> | 'UNKNOWN_GAME_CODE',
      (c: RefusalContext) => {
        title: string;
        lines: string[];
        paragraph: string;
        found: string | null;
      }
    >,
  },

  /** Le film de 30 s, à la demande : le cartouche de la photo de la une l'ouvre, muet. */
  film: {
    title: 'le film d’annonce',
    unavailable: 'Le film n’est pas disponible pour l’instant.',
    /** Le film est muet : ces lignes sont ses sous-titres, posés au temps de chaque plan
     *  (`FILM_SHOTS`, `src/routes/-index/film-cuts.ts`). */
    subtitles: {
      map: 'La carte du monde réel, en 1940.',
      night: 'Le soleil passe sur la table.',
      piece: 'On lève une pièce, on la pose.',
      order: 'L’ordre part. Il ne revient pas.',
      seven: `Il y a sept points, il en faut ${RACE_TO_WIN}.`,
      day: 'Tenus vingt-quatre heures, la saison est gagnée.',
      edition: 'Et le journal raconte la guerre.',
      blitz: 'Ou deux heures, sur un seul théâtre.',
    },
  },

  /** **La une** (`/` sans session) : une feuille, la carte de la situation, le coupon-réponse.
   *  On entre sur invitation (marque-1c) : un code, un compte déjà ouvert, ou un dossier à ouvrir
   *  pour fonder. */
  front: {
    date: (at: Date) =>
      new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(at),
    amongFriends: 'deux à huit joueurs, entre amis',
    onInvitation: 'sur invitation',
    headline: 'Une soirée ou sept jours pour refaire le monde',
    /** Le chapeau des maquettes (`WWS/prototypes/landing-v2.html`), tel quel. */
    standfirst:
      'Huit nations de 1940 sur la carte du monde réel, des ordres qui partent et ne reviennent pas. Deux éditions, une même table.',
    /** Les deux cartouches de la légende : le temps que dure chaque mode, et son terrain. */
    editions: [
      { name: 'Blitz', meta: '2 h · un théâtre' },
      { name: 'Mondiale', meta: '3 à 14 jours · le monde' },
    ],
    mapLabel:
      'Carte du monde en 1940 : huit nations à leur encre, sept points stratégiques cerclés, et un ordre qui part vers chacun.',
    /** La seule règle que la une énonce : c'est elle qui donne leur sens aux cercles. */
    caption: `Sept points cerclés : qui en tient ${spelled(RACE_TO_WIN)} un jour entier gagne la guerre.`,
    film: 'voir le film · 30 s',
    coupon: 'Coupon-réponse',
    codeLabel: 'Votre code d’invitation',
    noCode: 'Pas de code ?',
    found: 'Fonder une partie',
    haveFile: 'Déjà un dossier ?',
    enter: 'entrer',
    footer: 'La Manchette · fond de carte : Natural Earth',
    credits: 'crédits',
    /** Le chemin inverse, au pied de la connexion et de l'invitation. */
    back: 'retour à la une',
  },

  /** **Le champ de code** (`CodeField`), sur la une et sur l'accueil : ce qu'il dit avant le
   *  geste, jamais un bouton grisé. */
  codeField: {
    hint: 'Au sixième caractère, l’invitation s’ouvre.',
    missing: (count: number) =>
      `Il en manque ${count === 1 ? 'un' : spelled(count)} : l’invitation ne s’ouvre qu’avec les six.`,
    stray: (letter: string) =>
      `« ${letter} » n’est dans aucun code : ni O ni 0, ni I ni 1, ni accent.`,
  },

  launchSequence: {
    order: 'ORDRE DE MOBILISATION',
    sealed: 'scellé — aucun retour',
    seed: 'les cartes sont distribuées',
    season: 'EN CAMPAGNE',
    world: 'le monde',
    summary: (region: string, pace: string, players: number) =>
      `${region} · ${pace} · ${players} joueurs`,
    skip: 'passer',
  },

  board: {
    linkLost: 'liaison interrompue — dernière situation connue',
    unavailableKicker: 'plateau indisponible',
    noGameTitle: 'aucune partie en cours',
    noGameBody:
      'Le plateau ne s’ouvre qu’avec une saison rejointe. Fondez-en une ou entrez le code d’une partie existante.',
    backHome: 'retour à l’accueil',
    loading: 'Préparation du plateau…',
    /** Décor seulement : aucune règle ne lit le terrain (fiche 08, « ni grille, ni terrain »). */
    regionTerrain: (terrain: string) => `terrain : ${terrain}`,
    regionCoastal: 'côtière',
  },

  /** `?mesure` (`src/map/FrameMeterReadout.tsx`) : un relevé de mesure, pas une phrase du jeu. */
  frameMeter: {
    drawn: (perSecond: number) => `images  ${Math.round(perSecond)} /s`,
    script: (mean: number, worst: number) =>
      `script  ${mean.toFixed(1)} ms · pire ${worst.toFixed(0)} ms`,
    stalls: (count: number, gap: number) => `sautées ${count} · attente ${gap.toFixed(0)} ms`,
    load: (calls: number, triangles: number) =>
      `appels ${calls} · ${Math.round(triangles / 1000)} k triangles`,
  },

  banner: {
    home: 'retour à l’accueil — vos parties',
    unread: (count: number) =>
      `${count} dépêche${plural(count, '', 's')} non lue${plural(count, '', 's')}`,
    slotsCount: (used: number, total: number) => `${used} / ${total}`,
    /** La prochaine édition de la presse, à l'en-tête : « éd. 15:00 ». */
    edition: 'éd.',
    /** **Halifax** : ce que le compteur n'a pas retenu, dit à côté de lui. */
    halifaxSpared: 'Halifax −1',
    slotsTitle: (
      used: number,
      total: number,
      cards: ReadonlyArray<ResearchCard> = [],
      /** **Halifax** : le teneur, et s'il a un mouvement maritime en vol que le compte n'a pas retenu. */
      halifax: { readonly sparing: boolean } | null = null,
    ) =>
      `mouvements en vol : ${used} / ${total}. Deux slots au départ, un de plus par carte Transmissions.${cards.map((card) => ` ${RESEARCH_NAMES[card]} : +1.`).join('')}${
        halifax === null
          ? ''
          : halifax.sparing
            ? ' Halifax : un mouvement maritime en vol ne compte pas.'
            : ' Halifax : votre premier mouvement maritime ne prendra pas de slot.'
      }`,
    nationSheet: (nation: string) => `${nation} — fiche de nation`,
  },

  /**
   * **Le bandeau des ressources — icône, chiffre, et rien d'autre** (décision du 30/08). Ce qui
   * est rare et borne l'action vit sur une ligne permanente ; le nom, le plafond, le débit et la
   * source n'apparaissent qu'au survol, une fois, et nulle part ailleurs.
   *
   * Le diagnostic hérite des tournures du panneau Réserves qu'il remplace : la saturation nomme
   * ce qui tourne pour rien et le magasin à agrandir.
   */
  resourceBand: {
    /** Le seul endroit où le plafond et le débit se lisent — d'où les quatre champs d'un coup. */
    tooltip: (resource: string, stock: number, cap: number, perHour: number) =>
      `${resource} · ${num(stock)} / ${num(cap)} · ${perHour > 0 ? '+' : ''}${tenths(perHour)} / h`,
    source: (building: string, level: number) => `${building} MK${num(level)}`,
    fullDiagnosis: (producer: string, store: string, perHour: number) =>
      `${producer} tourne pour rien — ${tenths(perHour)} / h perdus, agrandir ${store}`,
    /** Au plafond sans rien qui la remplisse : agrandir le magasin n'y changerait rien, on le dit. */
    fullQuiet: (resource: string) => `${resource} au plafond — rien n’en produit`,
    /** L'étiquette d'une réserve à sec, seule encre rouge de la ligne, qui prend la place du débit. */
    dry: 'à sec',
    /** Au plafond : l'étiquette prend la place du débit, ce qui y tombe est perdu. */
    full: 'plein',
    /** Cinq colonnes sur un téléphone : l'étiquette tient à peu près dans la sienne. */
    drySoonShort: (hours: number) => `à sec ${num(hours)} h`,
    /** Sous la largeur d'une cellule étroite : la durée seule, « à sec » est dans le survol. */
    dryHoursShort: (hours: number) => `${num(hours)} h`,
    slots: 'mouvements',
  },

  /**
   * **Le ticket d'une réserve** (issue #121) : la production, la consommation et le solde, avec le
   * détail par catégorie. Le solde est le débit net du bandeau, jamais un second chiffre.
   */
  ledger: {
    title: (resource: string) => `Registre : ${resource}`,
    unpin: 'Décrocher',
    production: 'Production',
    consumption: 'Consommation',
    balance: 'Solde',
    perHour: (value: number) => `${value > 0 ? '+' : ''}${tenths(value)} / h`,
    dryIn: (hours: number) => `À sec dans ${Math.max(1, Math.round(hours))} h.`,
    dry: 'À sec.',
    fullIn: (hours: number) => `Plein dans ${Math.max(1, Math.round(hours))} h.`,
    steady: 'Stable.',
    /** Ce qui s'entasse au pied des exploitations : à part du solde, rien n'en est entré au stock. */
    atFoot: (amount: number, sites: number, full: number, perHour: number) =>
      `Au pied : ${amount} sur ${sites} tas${full > 0 ? `, ${full} plein${full > 1 ? 's' : ''}` : ''}` +
      `${perHour > 0 ? ` · + ${tenths(perHour)} / h s’y entasse` : ''}. Rien n’entre au stock avant qu’un transport ne le ramasse.`,
    sections: {
      buildings: 'Bâtiments',
      troops: 'Troupes',
      outposts: 'Avant-postes',
      listening: 'Vigies et écoutes',
      factory: 'Usine',
    },
    empty: {
      buildings: 'Aucun gisement exploité.',
      troops: 'Aucune troupe à nourrir.',
      outposts: 'Aucun avant-poste debout.',
      listening: 'Aucune vigie ne brûle.',
      factory: 'Aucune chaîne n’y touche.',
    },
    site: (building: string, region: string, level: number, linked: boolean, share: number) =>
      `${building} ${ofName(region)} · niv. ${level}${
        linked ? '' : share > 0 ? ` · coupé, ${percentOf(share)} % (Narvik)` : ' · coupé'
      }`,
    chain: (building: string, level: number) => `${building} · niv. ${level}`,
    ranks: (from: number, to: number, rate: number, outside: boolean) =>
      `${from === to ? `Rang ${from}` : `Rangs ${from} à ${to}`}${outside ? ', hors ancrage' : ''}` +
      ` · ${outside ? `2 × ${rate}` : rate} par troupe`,
    /** Sous les traits de l'armée : le coût de la prochaine troupe et du palier d'après. */
    tallyNote: (rate: number, nextAt: number | null, nextRate: number | null) =>
      `Un trait par troupe, plus haut à chaque palier ; hachuré, hors ancrage, ×2. Pointillé : la prochaine, ${rate} / h${
        nextAt === null || nextRate === null ? '' : `, puis ${nextRate} / h dès la ${nextAt}ᵉ`
      }.`,
    outpost: (region: string | null, level: number) =>
      `${region === null ? 'Avant-poste' : `Avant-poste ${ofName(region)}`} · niv. ${level}`,
    station: (region: string | null, outpost: boolean) =>
      `${outpost ? 'Vigie d’avant-poste' : 'Station d’écoute'}${region === null ? '' : ` ${ofName(region)}`}`,
    /** Ce qui arrête une réserve, et ce qui la répare (`ledgerNotesOf`). */
    starving:
      'À sec : les files de recrutement sont à l’arrêt. Rien n’est perdu, aucune troupe ne meurt — elles repartent dès que les vivres reviennent.',
    starvedChain: (building: string, resource: string, a: string) =>
      `${building} à sec de ${lowerFirst(resource)} — bâtissez ou élevez ${a}.`,
    listeningSilent:
      'Vigies aveugles, stations d’écoute comprises — plus de charbon. Le dépôt, la recharge et la couleur continuent. Une mine sur du charbon, ou du charbon livré, leur rendra la vue.',
    noProducer: (none: string) =>
      `${none.charAt(0).toUpperCase()}${none.slice(1)} : rien ne remplit cette réserve.`,
    allSupplied: 'Toutes ravitaillées : sol national ou rayon d’un avant-poste.',
  },

  /**
   * **La presse — le classement, à l'heure du dernier relevé** (contrat de vue 07, annexe
   * `07-presse-donnees.md`, barème `propositions/classement-bareme.md`). Les chaînes sont celles
   * de l'annexe, mot pour mot : la maquette a été validée dessus, et une reformulation ici
   * décalerait la colonne qu'elle a mesurée.
   *
   * **Aucune mention « estimations ».** Les chiffres sont exacts depuis la décision 80 ; la
   * manchette « scores relevés à » est la seule source que la page cite, et c'est elle qui porte
   * tout l'avertissement : ce n'est pas maintenant, c'est le relevé de 14 heures.
   */
  press: {
    title: 'Presse',
    /** Ce que la page dit d'elle-même au rail — la seule promesse qu'elle tient. */
    kicker: 'classement de la saison',
    capturedAt: (time: string) => `scores relevés à ${time}`,
    next: (time: string) => `prochaine édition à ${time}`,
    final: 'édition finale',
    none: 'Aucune édition n’a encore paru — la première tombe trois heures après le lancement.',
    columns: {
      rank: 'rang',
      nation: 'nation',
      pseudo: 'pseudo',
      territory: 'territoire',
      general: 'score général',
      deeds: 'faits d’armes',
    },
    /** Les mêmes titres sous 576 px, où la colonne n'a pas la place des longs. */
    columnsShort: { territory: 'territ.', general: 'score', deeds: 'faits' },
    /** Le tri est une lecture, jamais un ordre : la page n'envoie rien, et l'ordre servi reste
     *  celui du territoire — le but de la saison (79a). */
    sortBy: (column: string) => `trier par ${column}, du plus grand au plus petit`,
    leadColumn: 'premier de la colonne',
    ownRegisters: 'selon nos propres registres',
    registers: {
      title: 'nos registres',
      territory: 'territoire',
      industry: 'industrie',
      military: 'puissance militaire',
      deeds: 'faits d’armes',
      general: 'score général',
      since: (time: string) => `depuis l’édition de ${time}`,
      /** Première édition : rien à comparer, et un « +393 » depuis le néant serait une
       *  progression inventée. */
      noPrevious: 'première édition — rien à comparer',
    },
    /** **Une tendance s'écrit ▲, ▼ ou « stable »** (#607) : le sens se lit sans légende, et un mot
     *  remplace un zéro — une case vide se lirait comme une donnée manquante plutôt que comme une
     *  immobilité. */
    delta: (value: number, decimals = 0): string =>
      Math.abs(value) < 10 ** -decimals / 2
        ? 'stable'
        : `${value > 0 ? '▲' : '▼'} ${decimal(Math.abs(value), decimals)}`,
    percent: (value: number): string => `${decimal(value, 1)} %`,
    score: (value: number): string => decimal(value, 0),
    /** Le rang de la dernière édition, à la française : « 1ᵉʳ », puis « 2ᵉ ». */
    ordinal: (rank: number): string => (rank === 1 ? '1ᵉʳ' : `${rank}ᵉ`),
    /** L'exposant seul, quand le chiffre se compose à part (la vedette du téléphone, 1j). */
    ordinalSuffix: (rank: number): string => (rank === 1 ? 'ᵉʳ' : 'ᵉ'),
    /** **Sous le seuil, la prochaine édition se compte à rebours** (refonte mobile, 1j) : on
     *  ouvre la presse pour savoir où l'on en est, et quand on le saura de nouveau. */
    nextIn: (time: string, hours: number, minutes: number) =>
      `prochaine ${time} · dans ${hours > 0 ? `${hours} h ${String(minutes).padStart(2, '0')}` : `${minutes} min`}`,
    points: (value: number): string => `${decimal(value, 0)} pts`,
    deedsCount: (value: number): string =>
      `${decimal(value, 0)} fait${plural(value, '', 's')} d’armes`,
    you: 'vous',
    /** Ce que la page tient de son propre dispositif — la seule phrase d'explication qu'elle
     *  s'autorise, sous la table. */
    frozen: 'Entre deux éditions, recruter ne déplace pas un chiffre de la page.',
  },

  /**
   * **L'édition finale d'une Mondiale** (#455, maquette « La grande une ») : l'archive ne porte
   * que des faits typés (`convex/finalEdition.ts`), chaque phrase se compose ici. Une nation se
   * nomme avec son article (`theNation`), et le verbe s'accorde aux États-Unis.
   */
  finalEdition: {
    stamp: 'édition finale',
    meta: (code: string) => `Saison ${code} · Mondiale`,
    span: (from: number, to: number) => `du ${editionDay(from)} au ${editionDay(to)}`,
    concludedOn: (at: number) => `conclue ${editionWhen(at)}`,
    verdictKicker: 'le verdict',
    ahead: (hours: number) => `${hours} h`,
    aheadNote: 'avant l’horloge',
    atClock: 'à l’horloge',
    /** La phrase sous le chiffre de l'oreille : pourquoi, et quand. */
    verdictLine: (input: {
      reason: VerdictReason;
      winner: string | null;
      closedBy: string | null;
      at: number;
      clockAt: number | null;
    }): string => {
      const when = editionWhen(input.at);
      const clock =
        input.clockAt === null ? '' : `, l’horloge tombait ${editionWhen(input.clockAt)}`;
      if (input.reason === 'closed')
        return input.closedBy === null
          ? `close à la main ${when}${clock}.`
          : `close à la main par ${theNation(input.closedBy)} ${when}${clock}.`;
      if (input.reason === 'draw')
        return `conclue ${when} : heures de points et conquêtes se valent, personne ne l’emporte.`;
      /** Sous « à l'horloge », la raison ne le redit pas. */
      const why = fr.victory.verdictWhy(input.reason, null).replace(/^à l’horloge, /, '');
      return `${why}, ${when}${clock}.`;
    },
    headline: (reason: VerdictReason, winner: string | null): string =>
      reason === 'closed'
        ? 'La saison est close'
        : winner === null
          ? 'Égalité à l’horloge'
          : `${upperFirst(theNation(winner))} ${agrees(winner, 'l’emporte', 'l’emportent')}`,
    /** Le chapeau : le verdict, et les Sept que le vainqueur tient à la fin. */
    deck: (input: {
      reason: VerdictReason;
      points: ReadonlyArray<StrategicPointKey>;
      at: number;
    }) =>
      `${
        input.points.length === 0
          ? ''
          : `${andList(input.points.map((key) => fr.points.names[key]))} : ${plural(input.points.length, 'tenu', 'tenus')} à la conclusion. `
      }${input.reason === 'closed' ? 'Close' : 'Conclue'} ${editionWhen(input.at)}.`,
    mine: {
      won: 'Vous l’emportez.',
      fell: (kind: 'eliminated' | 'surrendered', at: number | null) =>
        `${kind === 'eliminated' ? 'Tombé' : 'Capitulé'}${at === null ? '' : ` ${editionWhen(at)}`}.`,
      rank: (rank: number, of: number) => `${ordinal(rank)} sur ${of}.`,
      share: (territory: number) => `${decimal(territory, 1)} % du sol.`,
      open: 'votre feuillet',
      pinned: 'votre ligne',
    },
    /** Les tampons de l'édition : une clôture à la main ne tamponne que les éliminés. */
    outcome: {
      winner: 'vainqueur',
      loser: 'vaincu',
      draw: 'égalité',
      eliminated: 'éliminé',
      surrendered: 'capitulé',
    },
    exit: (kind: 'eliminated' | 'surrendered', at: number | null) =>
      `${kind === 'eliminated' ? 'Éliminé' : 'Capitulé'}${at === null ? '' : ` ${editionWhen(at)}`}. Son sol est passé aux irréguliers ; le télégraphe lui restait.`,
    momentsTitle: (count: number) =>
      `La saison en ${spelled(count)} moment${plural(count, '', 's')}`,
    when: (at: number) => editionWhen(at),
    moment: {
      contact: (a: string, b: string, place: string) => ({
        title: 'Premier contact',
        text: `${upperFirst(theNation(a))} ${agrees(a, 'frappe', 'frappent')} ${theNation(b)} ${near(place)} : la première passe de résolution entre deux nations.`,
      }),
      battle: (input: {
        winner: string;
        engaged: number;
        destroyed: number;
        lost: number;
        place: string;
      }) => ({
        title: 'La plus grande bataille',
        text: `${pieces(input.engaged, 'engagée')} ${near(input.place)}. ${upperFirst(theNation(input.winner))} ${agrees(input.winner, 'l’emporte', 'l’emportent')} : ${pieces(input.destroyed, 'détruite')} contre ${decimal(input.lost, 0)}.`,
      }),
      hqTaken: (by: string | null, fallen: string, place: string) => ({
        title: `Le quartier général ${ofTheNation(fallen)} tombe`,
        text: `${by === null ? 'Il est capturé' : `${upperFirst(theNation(by))} le ${agrees(by, 'capture', 'capturent')}`} ${near(place)} : ${theNation(fallen)} ${agrees(fallen, 'sort', 'sortent')} de la course.`,
      }),
      race: (nation: string, key: StrategicPointKey) => ({
        title: `${upperFirst(theNation(nation))} dans la course`,
        text: `${fr.points.names[key]} : quatre des Sept tenus, le compte de vingt-quatre heures commence.`,
      }),
      verdict: (reason: VerdictReason, winner: string | null) => ({
        title: reason === 'closed' ? 'La saison est close' : 'La saison est conclue',
        text:
          reason === 'closed'
            ? 'Close à la main : personne n’est vainqueur ni vaincu.'
            : winner === null
              ? 'À l’horloge, heures de points et conquêtes se valent : personne ne l’emporte.'
              : `${upperFirst(theNation(winner))} ${agrees(winner, 'l’emporte', 'l’emportent')} : ${fr.victory.verdictWhy(reason, null)}.`,
      }),
    },
    /** Le plus beau coup d'une nation, ou la phrase de repli. */
    finest: {
      hqTaken: (fallen: string, at: number) => ({
        title: `Le quartier général ${ofTheNation(fallen)}`,
        text: `${upperFirst(`pris ${editionWhen(at)}`)}.`,
      }),
      pointTaken: (key: StrategicPointKey, from: string | null, at: number) => ({
        title: fr.points.names[key],
        text: `${upperFirst(`pris ${from === null ? 'au neutre' : `à ${theNation(from)}`} ${editionWhen(at)}`)}.`,
      }),
      pass: (place: string, destroyed: number, lost: number, at: number) => ({
        title: upperFirst(near(place)),
        text: `${upperFirst(editionWhen(at))} : ${pieces(destroyed, 'détruite')} contre ${decimal(lost, 0)}.`,
      }),
      none: 'Aucun engagement gagné contre une nation.',
    },
    line: {
      gains: 'prises',
      losses: 'pertes',
      finest: 'plus beau coup',
      pointGained: (key: StrategicPointKey, from: string | null, at: number) =>
        `${fr.points.names[key]}, ${from === null ? 'au neutre' : `sur ${theNation(from)}`}, ${editionDay(at)}`,
      hqGained: (nation: string) => `le quartier général ${ofTheNation(nation)}`,
      outpostsCaptured: (count: number) =>
        `${decimal(count, 0)} avant-poste${plural(count, '', 's')} capturé${plural(count, '', 's')}`,
      destroyed: (count: number) => `${pieces(count, 'adverse', 'détruite')}`,
      pointLost: (key: StrategicPointKey, to: string | null, at: number) =>
        `${fr.points.names[key]}, ${to === null ? 'rendu au neutre' : `à ${theNation(to)}`}, ${editionDay(at)}`,
      hqLost: (at: number) => `le quartier général, ${editionWhen(at)}`,
      outpostsLost: (count: number) =>
        `${decimal(count, 0)} avant-poste${plural(count, '', 's')} pris`,
      lost: (count: number) => `${pieces(count, 'perdue')}`,
      worstPass: (lost: number, place: string, at: number) =>
        `la pire passe : ${pieces(lost)} ${near(place)}, ${editionDay(at)}`,
      nothing: 'rien',
    },
    map: {
      title: 'La carte de la fin · sans brouillard',
      caption:
        'Chaque région à l’encre de qui la tenait à la conclusion, irréguliers en gris ; les Sept, carrés, à l’encre du dernier teneur.',
      irregular: 'irréguliers',
      neutral: 'neutre',
      sept: 'les Sept, à l’encre du teneur',
    },
    palmares: 'Le palmarès des Sept · le plus long tenu',
    neverHeld: 'jamais tenu',
    band: 'Les Sept de main en main',
    ranking: 'Le classement final',
    rankingCaption: 'Rang au territoire, comme toute édition ; dessous, le général.',
    you: 'vous',
    points: (value: number) => `${decimal(value, 0)} pts`,
    percent: (value: number) => `${decimal(value, 1)} %`,
    carnet: (count: number) => `Le carnet des ${spelled(count)} nations`,
    carnetKicker: 'Le brouillard est tombé : chacun lit les chiffres et la ligne de tous',
    columns: {
      territory: 'Terr.',
      general: 'Général',
      industry: 'Indus.',
      military: 'Milit.',
      deeds: 'Faits',
      destroyed: 'Détruit',
      lost: 'Perdu',
      pointHeld: 'H. points',
      dispatches: 'Dépêches',
    },
    hours: (ms: number) => `${decimal(Math.round(ms / 3_600_000), 0)} h`,
    carnetCaption:
      'Terr. : part du sol à la conclusion. H. points : heures de points stratégiques tenus. Dépêches : le canal général seul. En rouge, le meilleur de la colonne.',
    feuillet: {
      own: 'Votre feuillet',
      of: (nation: string) => `Le feuillet ${ofTheNation(nation)}`,
      season: 'prises, pertes, plus beau coup',
      curve: 'Le territoire, édition par édition',
      others: 'Les feuillets des autres',
      back: 'revenir à la une',
    },
    une: {
      open: 'Enregistrer la une',
      openShort: 'La une',
      kicker: 'La une, en image',
      title: 'Enregistrer la une pour la partager',
      note: 'L’image est la une de l’édition finale, au format d’une page de journal (1080 × 1350). Le brouillard est tombé : la carte et le classement sont ceux de tout le monde.',
      foot: 'En pied de page',
      mine: 'Ma saison',
      neutral: 'Rien de moi',
      mineNote:
        '« Ma saison » ajoute votre nation, votre rang et votre plus beau coup en pied de page.',
      save: 'Enregistrer l’image',
      close: 'Fermer',
      saved: (file: string) => `Enregistrée : ${file}`,
      file: (code: string) => `la-manchette-saison-${code.toLowerCase()}-une.png`,
      neutralFoot: () => `Une partie de ${fr.masthead.title}, le monde en jeu.`,
      mineHead: (nation: string, nickname: string) =>
        `MA SAISON · ${nationLabel(nation).toUpperCase()} · ${nickname.toUpperCase()}`,
      rankingHead: 'LE CLASSEMENT FINAL · PART DU SOL TENUE',
      players: (count: number) => `${count} NATIONS`,
    },
    home: 'Accueil',
    close: 'Fermer',
    /** La page de presse d'une Mondiale conclue, quand l'archive manque. */
    pending: 'L’édition finale s’imprime : elle paraît ici dans quelques minutes.',
    absent:
      'Pas d’édition finale pour cette saison : elle s’est conclue avant l’archive, ou l’impression a échoué. Voici la dernière édition ordinaire.',
    recent: {
      title: 'Les dernières éditions finales',
      note: 'gardées après la saison',
      kicker: (code: string, at: number) => `Mondiale · saison ${code} · ${editionDay(at)}`,
      line: (nation: string, rank: number, of: number) =>
        `${nationLabel(nation)}, ${ordinal(rank)} sur ${of}`,
      read: 'lire l’édition',
    },
  },

  rail: {
    /** L'onglet « prod. » est mort avec la fenêtre Production (59a) ; l'abaque prend sa place
     *  parce qu'il est la seule lecture des unités qui ne demande de posséder rien (contrat 06). */
    gunnery: { title: 'Abaque de tir — qui bat qui', label: 'abaque' },
    research: { title: 'Centre de recherche — l’arbre des cartes' },
    nation: { title: 'Ma nation — fiche de lecture', label: 'nation' },
    press: { title: 'Presse — le classement au dernier relevé', label: 'presse' },
    telegraph: { title: 'Télégraphe — canal général de la saison', label: 'télég.' },
    journal: { title: 'Journal d’événements', label: 'journal' },
    todo: 'à faire',
    settings: 'Réglages',
    settingsShort: 'régl.',
    seasonEnd: (season: number, hours: number, minutes: string) =>
      `saison ${season} — fin dans ${hours} h ${minutes}`,
    /** Une saison sans horloge ne compte rien à rebours : le rail le dit en un mot plutôt que
     *  d'afficher un « 0 h 00 » qui se lirait comme une fin imminente. */
    seasonNoClock: (season: number) => `saison ${season} — sans horloge`,
    seasonShort: (season: number) => `S.${season}`,
    telegraphUnread: (count: number) =>
      `${count} message${plural(count, '', 's')} non lu${plural(count, '', 's')} au télégraphe`,
  },

  /** Les entrées du téléphone, que portait la barre de pied. */
  foot: {
    works: 'chantiers',
    journal: 'journal',
    todo: 'à faire',
    press: 'presse',
    layersTitle: 'Calques de la carte',
  },

  /**
   * **La barre basse du téléphone** (#179) : les réserves, le plateau qu'on tire, et à droite la
   * clé — « à faire » avec son compte, qui ouvre le menu des surfaces, puis « carte » qui en
   * ramène. Les noms du menu sont des mots entiers : il y a la place, et un menu ne se devine pas.
   */
  footBar: {
    label: 'barre du plateau',
    /** La clé, fermée : son compte, puis ce qu'elle ouvre. */
    openMenu: (waiting: number) =>
      `${waiting > 0 ? `${num(waiting)} à faire — ` : ''}ouvrir le menu des surfaces`,
    map: 'carte',
    backToMap: 'revenir à la carte',
    menuLabel: 'surfaces',
    menu: {
      todo: 'À faire',
      nation: 'Nation',
      research: 'Recherche',
      gunnery: 'Abaque',
      journal: 'Journal',
      press: 'Presse',
      telegraph: 'Télégraphe',
    },
    /** Le bouton de l'étage des tuiles : replié sur sa barre, ou au rang. */
    grip: {
      open: 'déplier le plateau personnel',
      fold: 'replier le plateau personnel',
    },
  },

  /**
   * **La colonne « En cours »** (refonte mobile, 1a) : chaque compte à rebours du joueur, du plus
   * proche au plus lointain. Les libellés sont en capitales par la feuille de style.
   */
  underway: {
    /** Son QG désactivé (ADR 0046 §8) : le chantier attend, son reste ne décompte pas. */
    frozen: (label: string) => `${label} · figé`,
    header: 'en cours',
    fold: 'replier la colonne « en cours »',
    unfold: 'déplier la colonne « en cours »',
    locate: (label: string) => `${label} — recentrer la carte`,
    movement: (type: string, destination: string) => `${type} → ${destination}`,
    construction: (building: string, level: number) => `${building} → niveau ${num(level)}`,
    raise: (level: number, specialty?: string) =>
      `avant-poste → niveau ${num(level)}${specialty === undefined ? '' : `, ${specialty}`}`,
    respecialize: (specialty: string) => `avant-poste → ${specialty}`,
    foundation: (country: string) => `fondation · ${country}`,
    recruitment: (region: string) => `recrutement · ${region}`,
    lot: (ordered: number, resource: string) => `lot · ${num(ordered)} ${resource}`,
    /** **Le refus des slots** (ADR 0015), dit dans la ligne des mouvements du tableau de marche. */
    slotsRefusal: {
      /** « Les deux slots sont engagés » : le nombre suit la vue, deux au départ. */
      allEngaged: (total: number) =>
        `${total === 2 ? 'Les deux' : `Les ${num(total)}`} slots sont engagés`,
      /** Suivie du temps qui reste, puis d'un point. */
      freesAt: (total: number, label: string) =>
        `${total === 2 ? 'Les deux' : `Les ${num(total)}`} slots sont engagés : le prochain mouvement part quand « ${label} » arrive, dans `,
    },
  },

  /**
   * **Le tableau de marche** (#733) : l'onglet de la réglette et la feuille des échéances sur douze
   * heures. Ce que le titre du compteur de slots disait au survol se lit en clair dans la ligne
   * des mouvements (`banner.slotsTitle`).
   */
  march: {
    tab: 'Tableau de marche',
    tabShort: 'Marche',
    /** L'onglet déplié : combien d'échéances la feuille place. */
    count: (count: number) => `${count} échéance${plural(count, '', 's')}`,
    none: 'rien en cours',
    /** Des lignes existent, mais aucune ne tombe dans les douze heures. */
    nothingSoon: 'rien avant 12 h',
    /** Joueur vaincu ou saison conclue : l'onglet reste, et le dit. */
    over: 'plus rien ne court',
    more: (count: number) => `+${count}`,
    now: 'maintenant',
    sheet: 'Tableau de marche — les échéances des douze prochaines heures',
    ruler: 'Dans',
    movements: 'Mouvements',
    works: 'Chantiers',
    stocks: 'Stocks',
    other: 'Autres',
    /** Sous le nom d'une ligne : ce qui tombe après l'horizon, compté et non placé. */
    beyond: (count: number) => `+${count} après 12 h`,
    edition: (time: string) => `Édition ${time}`,
    /** L'heure où le joueur sans QG peut le relever (ADR 0048), dans la famille des autres. */
    hqRaise: 'relève du QG',
    /** La prochaine édition dans l'onglet replié. */
    editionDue: 'édition de la presse',
    queueEmpty: (time: string) => `file vide à ${time}`,
    dry: (resource: string) => `${resource} à sec`,
    perHour: (amount: string) => `${amount} par heure`,
    dryIn: (span: string) => `à sec dans ${span}`,
    minutes: (count: number) => `${count} min`,
    hours: (count: number) => `${count} h`,
  },

  /**
   * **Le dossier de la nation, sous le drapeau du bandeau** (refonte mobile, 1s) : tout ce qu'on
   * cherche à froid, une ligne par porte, et la phrase sous chacune dit ce qu'on y trouve.
   */
  dossier: {
    open: (nation: string) => `${nation} — ouvrir le dossier de la nation`,
    seasonDay: (season: number, day: number) => `saison ${season}, jour ${day}`,
    rank: (ordinal: string) => `${ordinal} au classement`,
    nation: 'Fiche de nation',
    nationNote: (troops: number) =>
      `${num(troops)} troupe${plural(troops, '', 's')}, nos registres, entretien`,
    gunnery: 'Abaque de tir',
    gunneryNote: 'qui bat qui — tout le matériel du jeu',
    layers: 'Calques de la carte',
    layersNote: (lit: number, total: number) =>
      `${lit} sur ${total} allumé${plural(lit, '', 's')} — aussi sur la carte`,
    settings: 'Réglages',
    settingsNote: 'son, notifications, échelle',
    briefingNote: 'les gestes, le terrain, vos bureaux',
  },

  /** **Les kilomètres du compas d'un avant-poste** (#375), au survol et en main seulement. */
  outpostZones: {
    reach: (km: number) => `${km} km`,
    lookout: (km: number) => `vigie ${km} km`,
    whole: 'vigie au rayon entier',
  },

  /** Les calques de la carte (#604) : « hors champ » allume ensemble les jetons au bord de
   *  l'écran qui ne changent rien sur la carte. */
  layers: {
    buildings: 'bâtiments',
    deposits: 'gisements',
    objectives: 'objectifs neutres',
    'outpost-zones': 'zones et liaisons des avant-postes',
    inbound: 'cap sur moi',
    race: 'points du meneur',
    offscreen: 'hors champ',
    'city-names': 'noms des villes',
    'tour-ink': 'tracé des tournées',
  },

  edgeIndicators: {
    held: "Revenir à l'objet sélectionné",
    groupTitle: (count: number, nature: string) => `${count} ${nature} hors champ`,
    singleTitle: (nature: string) => `${nature} — hors champ`,
    natures: {
      buildings: 'bâtiments',
      deposits: 'gisements',
      outposts: 'avant-postes',
      objectives: 'objectifs neutres',
      constructions: 'chantiers',
      forces: 'forces',
      'my-movements': 'mouvements',
      inbound: 'mouvements cap sur moi',
      intel: 'contacts',
      strategic: 'points tenus par le meneur',
    },
  },

  /**
   * **Une passe de résolution se raconte en hommes et en machines**, jamais en pourcentage
   * (ADR 0014) : « 2 troupes contre 1, j'en perds 16, il en perd 22 » se comprend sans manuel,
   * et c'est la seule qualité qu'on demande à cette phrase.
   */
  combat: {
    dispatch: ({
      where,
      cause,
      attacking,
      won,
      mine,
      theirs,
      outpostDisabled,
      shock = false,
      defence = false,
      faced,
      atSea = false,
    }: {
      where: string;
      cause: 'arrival' | 'interception' | 'bombardment';
      attacking: boolean;
      won: boolean;
      mine: { troops: number; lost: number; routed: number; destroyed: number };
      theirs: { troops: number; lost: number; routed: number; destroyed: number };
      outpostDisabled: boolean;
      shock?: boolean;
      defence?: boolean;
      faced?: Faced | undefined;
      atSea?: boolean;
    }) => {
      /** **Un bombardement** (B20) : une frappe à distance, sans riposte possible. La salve bornée
       *  (ADR 0028 §6) dit combien de troupes elle touche ; la cible ne sait pas d'où elle vient. */
      if (cause === 'bombardment') {
        const { lost, troops, destroyed } = attacking ? theirs : mine;
        const salvo = troops > 1;
        const target = attacking ? 'cible' : 'unité';
        const fell =
          destroyed === 0
            ? ''
            : salvo
              ? ` · ${destroyed} détruite${destroyed > 1 ? 's' : ''}`
              : ` · ${target} détruite`;
        if (attacking)
          return `bombardement ${where} — ${faced ? `sur ${facedWords(faced)}, ` : ''}${salvo ? `notre salve touche ${troops} troupes et en abat` : 'notre tir en abat'} ${lost}, sans riposte possible${fell}`;
        return `bombardés ${where} — ${salvo ? `une salve venue d’on ne sait où touche ${troops} de nos troupes et en abat` : 'leur tir en abat'} ${lost}, aucune riposte possible${fell}`;
      }
      const opening =
        cause === 'interception'
          ? attacking
            ? `interception ${where}`
            : `colonne interceptée ${where}`
          : attacking
            ? `engagement ${where}`
            : `attaque reçue ${where}`;
      const forces = `${mine.troops} contre ${theirs.troops}${faced ? ` — en face, ${facedWords(faced)} —` : ','}`;
      const toll = combatBeats(attacking, mine.lost, theirs.lost, shock, defence);
      const after = [
        atSea ? (won ? 'eaux tenues' : 'eaux perdues') : won ? 'terrain tenu' : 'terrain perdu',
        mine.routed > 0 ? `${mine.routed} déroute${plural(mine.routed, '', 's')} chez moi` : null,
        theirs.routed > 0
          ? `${theirs.routed} déroute${plural(theirs.routed, '', 's')} en face`
          : null,
        outpostDisabled ? 'avant-poste désactivé' : null,
      ].filter((piece): piece is string => piece !== null);
      return `${opening} — ${forces} ${toll} · ${after.join(' · ')}`;
    },
    beats: combatBeats,
    faced: facedWords,
    facedNation,
  },

  /** **Comment une saison se gagne** : quatre des Sept tenus 24 h, tous les QG, ou l'horloge. */
  victory: {
    concluded: (nation: string) => `LA SAISON EST CONCLUE — ${nation} l’emporte`,
    /** **La fin d'une partie dit pourquoi** (B10, B11, M1, M12) : le journal et l'édition finale. */
    verdictConcluded: (reason: VerdictReason, nation: string | null, perMinute: number | null) =>
      reason === 'closed'
        ? 'LA SAISON EST CLOSE'
        : reason === 'draw'
          ? perMinute === null
            ? 'LA SAISON EST CONCLUE À L’HORLOGE — égalité : heures de points et conquêtes se valent, personne ne l’emporte'
            : 'LA BLITZ EST CONCLUE À DEUX HEURES — égalité : revenu et caisse se valent, personne ne l’emporte'
          : `LA PARTIE EST CONCLUE — ${nation ?? '?'} l’emporte : ${fr.victory.verdictWhy(reason, perMinute)}`,
    verdictWhy: (reason: VerdictReason, perMinute: number | null) =>
      reason === 'hqTaken'
        ? 'son infanterie a capturé le dernier quartier général adverse'
        : reason === 'lastStanding'
          ? 'seul belligérant encore debout'
          : reason === 'income'
            ? `le plus gros revenu à deux heures, ${num(perMinute ?? 0)} fonds par minute`
            : reason === 'points'
              ? 'quatre des Sept tenus vingt-quatre heures d’affilée'
              : reason === 'clock'
                ? 'à l’horloge, le plus d’heures de points stratégiques tenus'
                : reason === 'territory'
                  ? 'à l’horloge, à heures égales, le plus de régions conquises'
                  : 'revenu et caisse se valent',
  },

  /**
   * **Ce qu'un tampon dit, et il ne dit qu'une chose** (`shell/Stamp.tsx`). Un mot, deux au plus :
   * un cachet qui a besoin d'une phrase n'est pas un cachet, c'est une note. La casse haute et le
   * crènelage sont posés par le composant — écrire les majuscules ici doublerait la règle.
   */
  stamps: {
    /** La sorte de chaque dépêche, tamponnée dans la marge du journal. */
    dispatches: {
      seasonConcluded: 'saison close',
      pointTaken: 'point stratégique',
      depotBurned: 'dépôt brûlé',
      assault: 'assaut mené',
      attacked: 'attaque subie',
      construction: 'chantier',
      delivery: 'livraison',
      column: 'colonne',
      stalled: 'arrivée retenue',
      outpostFounded: 'avant-poste fondé',
      outpostStands: 'avant-poste debout',
      foundationLost: 'fondation perdue',
      outpostRaised: 'avant-poste élevé',
      outpostRespecialized: 'avant-poste spécialisé',
      outpostDismantled: 'avant-poste démantelé',
      outpostDisabled: 'avant-poste désactivé',
      drownedAtSea: 'coulés en mer',
      sighting: 'relevé',
      campSighted: 'camp relevé',
      firedDry: 'tir à sec',
      supply: 'ravitaillement',
      supplyDelivered: 'ravitaillement livré',
      airdrop: 'largage',
      research: 'recherche',
      foundNothing: 'bredouille',
      surrender: 'capitulation',
      elimination: 'QG tombé',
      /** Distinct de l'élimination : le QG est perdu, la guerre continue. */
      hqFallen: 'QG perdu',
      hqRaised: 'QG relevé',
      hqRaiseOpen: 'relève ouverte',
      command: 'commandement',
      edition: 'édition',
      productionCut: 'production coupée',
      captureStarted: 'capture engagée',
      captureThreat: 'capture en cours',
      captured: 'capturé',
      siteLost: 'site perdu',
      captureCancelled: 'capture levée',
      productionRestored: 'production rétablie',
      lootTaken: 'butin pris',
      sitePlundered: 'site pillé',
      siteSabotaged: 'site saboté',
      buildingStruck: 'bâtiment frappé',
      strikeDelivered: 'frappe',
      lootLost: 'charge perdue',
      lootRecovered: 'charge reprise',
      lootCollected: 'caisse ramassée',
      lootDelivered: 'butin livré',
      objectiveRevealed: 'réserve signalée',
      objectiveGap: 'aucune réserve',
      objectiveTaken: 'réserve épuisée',
    } satisfies Record<DispatchKind, string>,
    /** Un avant-poste mis hors service par un raid. **Désactivé, jamais pris** (ADR 0004) — et
     *  pas de tampon « détruit » tant que rien sur le plateau ne compte les raids vers elle. */
    outpostDisabled: 'désactivé',
    /** Le point n'existe pas encore : il ne tient rien, n'atteint rien, ne détecte rien. Rouge
     *  parce que c'est la fenêtre où un voisin peut réagir (révision du 15/09). */
    outpostUnderConstruction: 'en chantier',
    /** Un point debout, qui sert : le tampon de sa fiche au téléphone (#588). */
    outpostStanding: 'debout',
    /** **Un état, jamais une action** (ADR 0020 §6) : le bâtiment est debout, entier, et il ne
     *  rend rien parce que sa région a changé de couleur. Rien à cliquer sur le site. */
    unlinked: 'hors réseau',
    /** **Un bâtiment frappé** (ADR 0046), à son propriétaire : le tampon, puis ce que l'état change. */
    struck: { damaged: 'endommagé', disabled: 'désactivé' },
    struckWhy: (integrity: 'damaged' | 'disabled', back: string, key: BuildingKey) =>
      integrity === 'disabled'
        ? `hors service : ${disabledLossOf(key)} jusqu’à ${back}`
        : `fonctionne encore ; un second coup le désactiverait — intact vers ${back}`,
    /** Le teneur de Narvik : coupé, le site produit encore une part (`outputShareOf`) ; zéro, le
     *  tampon commun. La seule lecture : site, affiche. */
    unlinkedBy: (share: number) =>
      share > 0 ? `hors réseau · ${percentOf(share)} %` : fr.stamps.unlinked,
    /** **Les cachets de la carte** (table d'état-major) : posés à plat à côté de la pièce, à la
     *  dépêche que le joueur reçoit déjà, et effacés trois secondes plus tard. */
    arrived: 'arrivé',
    /** Un paquet descendu sous parachute (4.8). */
    airdropped: 'largué',
    /** Un largage où rien n'est descendu : le dépôt plein, l'escouade partie ou déjà pleine. */
    airdropRefused: 'refusé',
    /** **Les échanges de la Mondiale**, tamponnés à la réponse du serveur ou à la dépêche. */
    exchange: {
      built: 'bâti',
      raised: 'élevé',
      delivered: 'livré',
      full: 'plein',
    },
    engaged: 'engagé',
    shelled: 'bombardé',
    /** Un site qui change de main, chez ses deux tenants (14/10). */
    captured: 'capturé',
    /** **Un QG pris** (#442) : chez son preneur, au lieu de « capturé » ; chez l'éliminé et qui
     *  l'avait relevé, en noir. */
    hqTaken: 'QG pris',
    hqFallen: 'QG tombé',
    /** **La course aux Sept** (#442) : le meneur a perdu un de ses quatre, en noir sur ce point. */
    raceBroken: 'compte rompu',
    /** Un chantier à moi qui s'achève sous les yeux du joueur : l'échafaudage tombe, le tampon. */
    finished: 'achevé',
    /** En tête du journal quand la saison est prise : elle se relit, elle ne se joue plus. */
    seasonClosed: 'saison close',
    /** Au bandeau, pour celui qui a déposé les armes. À l'encre du support et non au rouge : la
     *  défaite est grave mais acquise, et le rouge est réservé à ce qui exige un geste. */
    defeated: 'défaite',
  },

  journal: {
    editionOf: (time: string) => `édition de ${time}`,
    /** Une entrée de la file annulée à son tour : le droit avait disparu entre la mise en file
     *  et le démarrage. La dépêche dit la restitution, sinon le joueur cherche sa matière. */
    constructionCancelled: (
      building: string,
      region: string,
      reason?: 'depositTaken' | 'tooClose',
    ) =>
      reason === 'depositTaken'
        ? `Chantier abandonné : ${lowerFirst(building)} en ${region} — un autre exploitait déjà ce gisement ; son tenant est relevé. Matières remboursées.`
        : reason === 'tooClose'
          ? `Chantier abandonné : ${lowerFirst(building)} en ${region} — un de vos bâtiments se tient désormais trop près. Matières remboursées.`
          : `Chantier abandonné : ${lowerFirst(building)} en ${region} — le droit d’y bâtir a disparu avant son tour. Matières remboursées.`,
    seasonDay: (season: number, day: number, total: number) =>
      `saison ${season} — jour ${day} sur ${total}`,
    seasonDayNoClock: (season: number, day: number) => `saison ${season} — jour ${day}`,
    title: 'Journal',
    none: 'Aucune dépêche pour l’instant.',
    dispatchLabel: 'dépêche',
    sheetKicker: (time: string, rank: number, total: number) =>
      `dépêche · ${time} · ${rank} sur ${total}`,
    previous: 'dépêche précédente',
    next: 'dépêche suivante',
    severities: { critical: 'critique', notable: 'notable', routine: 'routine' },
    atWaking: 'au réveil',
    stalledResolution: '. Résolution à ',
    noneStalled: 'Aucun mouvement immobilisé par une plage de repos.',
    slotsEngaged: 'slots engagés',
    resolutionAt: (time: string) => `résolution à ${time}`,
    /** **Cinq cases égales, le compte au-dessus du mot** : le même télex sous 390 px et en marge
     *  du bureau, sans défilement latéral. */
    filters: {
      all: 'tout',
      unread: 'non lues',
      critical: 'alertes',
      notable: 'notables',
      routine: 'routine',
    },
    noneFiltered: 'Aucune dépêche de cette sorte.',
    /** **La liasse** (`groupJournal`) : le décompte de ses dépêches, et l'heure de la plus ancienne. */
    bundleCount: (count: number) => `× ${count}`,
    bundleSince: (time: string) => `depuis ${time}`,
    showOnMap: 'voir sur la carte',
    /** Les éditions plus anciennes que la dernière, que le journal ne liste plus (`journalLines`). */
    earlierEditions: (count: number) =>
      `et ${count} édition${plural(count, '', 's')} précédente${plural(count, '', 's')}`,
    worldEvents: {
      title: 'événements mondiaux',
      note: 'signalements publics',
      loading: 'Les correspondances arrivent…',
      empty: 'Aucun signalement mondial publié.',
      published: (date: string) => `publié le ${date}`,
      states: {
        active: 'recherche en cours',
        ended: 'signalement terminé',
      },
      report: 'Du matériel abandonné a été signalé dans cette zone.',
      locate: 'ouvrir la zone de recherche sur la carte',
      dismiss: 'retirer la zone de recherche de la carte',
    },
    /**
     * **Une phrase entière par sorte, à la manière presse.** Le relevé ne nomme jamais la nation
     * ni le type : la notice ne les porte pas (`convex/validators.ts`), et la phrase ne pourrait
     * pas les dire même si elle essayait — c'est tout ce que la fiche 04 accorde à un relevé.
     */
    notices: {
      seasonClosed:
        'LA SAISON EST CLOSE — son fondateur y a mis fin. Elle se relit, elle ne se joue plus.',
      playerSurrendered: (nation: string) =>
        `${nation.toUpperCase()} CAPITULE — ses armes sont déposées. Ses positions tiennent, ses colonnes ne partiront plus.`,
      commandTransferred: (nation: string) => `${nation} prend la direction de la partie.`,
      playerEliminatedAside: (nation: string, irregulars = false) =>
        `${nation.toUpperCase()} HORS DE COMBAT — son quartier général est tombé.${irregulars ? ' Ce qu’il tenait passe aux irréguliers : chacun peut le prendre ou le piller.' : ''}`,
      playerEliminated: (nation: string, by: string, irregulars = false) =>
        irregulars
          ? `${nation.toUpperCase()} HORS DE COMBAT — son quartier général est tombé aux mains de ${by}, avec ses réserves au-dessus du seuil scellé. Le reste passe aux irréguliers : chacun peut le prendre ou le piller.`
          : `${nation.toUpperCase()} HORS DE COMBAT — son quartier général est tombé aux mains de ${by}. Ses bâtiments passent au vainqueur, ses troupes sont dissoutes.`,
      /** **Un QG tombé en Mondiale** (ADR 0048) : son joueur reste en guerre. Au tombé, l'heure de
       *  la relève ; au preneur, ce qu'il a pris ; aux autres, le fait seul. */
      hqFallen: (nation: string, by: string | null, raiseAt: number | null) =>
        raiseAt !== null
          ? `VOTRE QUARTIER GÉNÉRAL EST TOMBÉ${by === null ? '' : ` aux mains de ${by}`}, avec vos réserves au-dessus du seuil scellé. Vos troupes et vos avant-postes tiennent : vous le relevez sur votre sol à partir de ${HOUR_MINUTE.format(new Date(raiseAt))}.`
          : by !== null
            ? `${nation.toUpperCase()} PERD SON QUARTIER GÉNÉRAL — pris par ${by}, avec ses réserves au-dessus du seuil scellé. Ses troupes tiennent : il le relèvera.`
            : `${nation.toUpperCase()} PERD SON QUARTIER GÉNÉRAL — ses troupes tiennent : il le relèvera.`,
      hqRaised:
        'VOTRE QUARTIER GÉNÉRAL EST RELEVÉ — au niveau 1. Vos chantiers, vos lots et votre recherche reprennent.',
      hqRaiseOpen: (homeHeld: boolean) =>
        homeHeld
          ? 'La relève de votre quartier général est ouverte, mais tout votre sol est tenu par d’autres : reprenez-en une région.'
          : 'La relève de votre quartier général est ouverte : posez-le sur une région libre de votre sol, sans frais.',
      /** Le rendez-vous de la table, à l'heure dite. Le rang, jamais un score : la page de
       *  presse est la lecture, cette ligne n'est que la convocation. */
      editionPublished: (time: string, rank: number) =>
        `Édition de ${time} — vous êtes ${ordinal(rank)} au classement.`,
      lootTaken: (building: string, region: string, loot: string) =>
        loot === 'rien'
          ? `${building} de ${region} neutralisé — rien à prendre.`
          : `${building} de ${region} neutralisé — charge embarquée : ${loot}.`,
      sitePlundered: (
        building: string,
        region: string,
        taken: string,
        storageLost: string,
        spared?: number,
      ) =>
        `${building} de ${region} pillé — ${taken} emporté ; ${storageLost} perdu faute de place.` +
        (spared === undefined ? '' : ` ${sparedAtDakarWords(spared)}.`),
      /** **Le tas d'une exploitation pillé** (ADR 0041 §4), dit au propriétaire puis au pilleur : ce que
       *  la colonne a pu porter, le reste demeure au pied. */
      heapPlundered: (building: string, region: string, taken: string) =>
        taken === 'rien'
          ? `Tas pillé — ${building} de ${region} : le tas était vide, rien emporté. L’exploitation s’arrête quelques heures.`
          : `Tas pillé — ${building} de ${region} : ${taken} emporté au pied de l’exploitation, qui s’arrête quelques heures. Ce que la colonne n’a pu porter y reste.`,
      /** **Le tas d'une exploitation est plein** (#555), au propriétaire : elle s'arrête, rien ne se
       *  perd. Le genre du bâtiment accorde « arrêtée » (la ferme, mais le puits). */
      heapFull: (building: BuildingKey, region: string, amount: string) =>
        `${fr.buildings[building]} de ${region} arrêté${fr.buildingGender[building] === 'f' ? 'e' : ''} : son tas est plein, ${amount}. Rien ne se perd. Une tournée qui ramasse le tas remet l’exploitation en marche.`,
      heapLooted: (building: string, region: string, loot: string) =>
        loot === 'rien'
          ? `Tas neutralisé — ${building} de ${region} : rien à prendre au pied.`
          : `Tas pillé — ${building} de ${region} : charge embarquée, ${loot}.`,
      siteSabotaged: (building: string, region: string) =>
        `${building} de ${region} saboté — production interrompue.`,
      /** Le relevé datait : l'ordre est parti sur sa foi, et c'est le terrain qui répond. */
      expeditionFoundNothing: (
        building: string,
        region: string,
        reason: 'gone' | 'disabled' | 'sealed',
      ) =>
        reason === 'gone'
          ? `Expédition bredouille — ${region} : ${building} relevé n’est plus debout. La colonne rentre à vide.`
          : reason === 'sealed'
            ? `Expédition bredouille — ${region} : ${building} était scellé par Dakar (ancienne règle). La colonne rentre à vide.`
            : `Expédition bredouille — ${region} : ${building} était déjà à l’arrêt. La colonne rentre à vide.`,
      /** **La frappe** (ADR 0046 §7). */
      buildingStruck: (
        building: BuildingKey,
        region: string,
        integrity: 'damaged' | 'disabled',
      ) => {
        const e = fr.buildingGender[building] === 'f' ? 'e' : '';
        return integrity === 'disabled'
          ? `${fr.buildings[building]} de ${region} frappé${e} — désactivé${e} : ${disabledLossOf(building)} jusqu’à son rétablissement.`
          : `${fr.buildings[building]} de ${region} frappé${e} — endommagé${e} : un second coup le désactiverait.`;
      },
      strikeDelivered: (
        building: BuildingKey,
        region: string,
        notch: 'damaged' | 'disabled' | null,
        destroyed: number,
      ) => {
        const e = fr.buildingGender[building] === 'f' ? 'e' : '';
        const losses =
          destroyed === 0 ? '' : ` Pertes : ${destroyed} troupe${destroyed > 1 ? 's' : ''}.`;
        return notch === null
          ? `Frappe repoussée — ${fr.buildings[building]} de ${region} : aucun bombardier n’a passé la garnison.${losses}`
          : `Frappe portée — ${fr.buildings[building]} de ${region} ${notch === 'disabled' ? `désactivé${e}` : `endommagé${e}`}.${losses}`;
      },
      strikeFoundNothing: (
        building: BuildingKey,
        region: string,
        reason: 'gone' | 'disabled' | 'immune',
      ) => {
        const e = fr.buildingGender[building] === 'f' ? 'e' : '';
        return `Frappe sans objet — ${region} : ${fr.buildings[building]} ${
          reason === 'gone'
            ? 'n’est plus là'
            : reason === 'disabled'
              ? `était déjà désactivé${e}`
              : 'venait de se rétablir et reste à l’abri'
        }. Les bombardiers rentrent.`;
      },
      lootLost: (loot: string) => `Charge perdue : ${loot}.`,
      lootRecovered: (country: string, loot: string) =>
        `Charge récupérée après combat — ${country} : ${loot}.`,
      lootCollected: (country: string, loot: string) => `Caisse ramassée — ${country} : ${loot}.`,
      lootCrateGone: (country: string) =>
        `Caisse introuvable — ${country} : la colonne rentre à vide.`,
      lootDelivered: (region: string, delivered: string, lost: string) =>
        delivered === 'rien'
          ? `Livraison impossible en ${region} — charge perdue : ${lost}.`
          : lost === 'rien'
            ? `Charge livrée en ${region} : ${delivered}.`
            : `Charge livrée en ${region} : ${delivered} ; ${lost} perdu faute de place.`,
      /** **Le lieu et le nom, jamais la garnison** : on sait où aller, pas ce qu'on y trouvera. */
      objectiveRevealed: (objective: string, region: string, country: string) =>
        `${objective} — ${region}, ${country}.`,
      /** Personne n'est nommé : qui l'a vidée est de l'information de position (ADR 0005). */
      objectiveTaken: (objective: string, country: string) =>
        `${objective} — ${country} : le dépôt est épuisé.`,
      objectiveGap: (nations: ReadonlyArray<string>) =>
        `Aucune réserve signalée entre ${nations[0] ?? '—'} et ${nations[1] ?? '—'}.`,
      constructionFinished: (building: string, region: string, level: number) =>
        level <= 1
          ? `${building} en ${region} entre en service.`
          : `${building} en ${region} passe au niveau ${level}.`,
      /** Rasé sur ordre : la phrase dit le niveau, parce que c'est ce qui est parti — et rien
       *  ne revient (décision 5a du 15/09). */
      buildingDemolished: (building: string, region: string, level: number, kept?: number) =>
        kept === undefined
          ? `${building} en ${region} a été rasé — niveau ${level} perdu, rien n’est rendu.`
          : kept > level
            ? `${building} en ${region} a été évacué — réserve inchangée, niveau ${kept}.`
            : `${building} en ${region} a été évacué — niveau ${level} gardé en réserve.`,
      delivered: (building: string, region: string, role: string) =>
        `${building} en ${region} a livré une compagnie — ${role}.`,
      deliveredHome: (role: string) =>
        `Une compagnie — ${role} — a rejoint le pays : son site n’était plus debout.`,
      columnArrived: (movementType: 'march' | 'return', troops: number, country: string) => {
        const column = `${troops} troupe${plural(troops, '', 's')}`;
        if (movementType === 'return')
          return `Une colonne de ${column} a reflué sur ses arrières — ${country}.`;
        return `Une colonne de ${column} a pris position — ${country}.`;
      },
      /** **Le cap changé** (ADR 0039 §4) : une fois, et la dépêche le rappelle. */
      courseChanged: (country: string, arrival: string) =>
        `La flotte a changé de cap vers ${country} — arrivée à ${arrival}. C’était l’unique fois.`,
      /** **La seconde jambe d'une Guerre éclair** (ADR 0039 §6) : partie, tombée, ou restée,
       *  et pourquoi (`reason`, le texte du refus). */
      blitzkrieg: (
        outcome: 'onward' | 'lost' | 'halted',
        first: string,
        then: string,
        arrival: string | null,
        reason: string | null,
      ) =>
        outcome === 'onward'
          ? `${first} : terrain tenu. La colonne file sur ${then}${arrival === null ? '' : ` — arrivée à ${arrival}`}.`
          : outcome === 'lost'
            ? `${first} : terrain perdu. ${then} tombe : les survivants rentrent.`
            : `${first} : terrain tenu, mais la colonne ne file pas sur ${then} — ${reason ?? '…'}. Elle reste sur place.`,
      /** **Le Magasin traversé** (ADR 0037 §4) : ce qu'il a versé, ou pourquoi rien. */
      storeResupplied: (
        outcome: 'served' | 'short' | 'captured' | 'closed',
        rounds: number,
        fuel: number,
        country: string,
      ) => {
        const taken = resupplyWords(rounds, fuel);
        if (outcome === 'served')
          return `Le Magasin — ${country} a ravitaillé la colonne au passage : ${taken}.`;
        if (outcome === 'short')
          return taken === null
            ? `Le Magasin — ${country} était à sec : la colonne n’y a rien repris.`
            : `Le Magasin — ${country} s’est vidé : la colonne n’y a repris que ${taken}.`;
        return outcome === 'captured'
          ? `Le Magasin — ${country} a été capturé pendant la marche : la colonne n’y a rien repris.`
          : `Le Magasin — ${country} était hors service au passage : la colonne n’y a rien repris.`;
      },
      /** **Le Fort adverse retient sans bloquer** (ADR 0037 §6) : l'attaquant sait où il est
       *  entré et quand il arrivera, jamais où se tient le Fort. */
      fortSlowed: (country: string, arrival: string) =>
        `Une colonne a été ralentie par un fort — ${country} : arrivée repoussée à ${arrival}.`,
      /** **Notre Fort a retenu une colonne** : le relevé de l'entrée, et l'heure rechiffrée. */
      fortHeld: (country: string, cardinal: string, arrival: string) =>
        `Notre fort a retenu une colonne inconnue — ${country}, cap ${cardinal} : arrivée estimée à ${arrival}.`,
      /** L'adresse en toutes lettres (décision 64b) : « a pris position — France » ne dirait
       *  pas quel port tient maintenant l'infanterie que le cargo attend. */
      garrisonEntered: (troops: number, building: string, region: string) =>
        `Une colonne de ${troops} troupe${plural(troops, '', 's')} est entrée en garnison à ${building} · ${region}.`,
      movementStalled: (country: string) =>
        `Une colonne attend à la frontière — ${country} : la plage de repos y interdit toute arrivée.`,
      outpostFounded: (country: string) => `Un avant-poste a été mis en chantier — ${country}.`,
      outpostStands: (country: string) =>
        `Notre avant-poste est debout — ${country} : le sol autour prend nos couleurs.`,
      /** La phrase dit la cause, parce que c'est la seule chose que le joueur peut corriger la
       *  prochaine fois : un chantier tient tant que sa garnison tient. */
      foundationLost: (country: string) =>
        `Notre avant-poste en chantier est perdu — ${country} : sa garnison n’y est plus, rien n’est remboursé.`,
      outpostDisabled: (country: string) =>
        `Notre avant-poste a été désactivé par un raid — ${country}.`,
      /**
       * **Le prix de rester en mer** (règle 4 du 18/09). La phrase dit la cause parce que c'est
       * la seule perte du jeu qu'aucun tir n'explique : on ne lit nulle part ailleurs qu'une
       * cargaison n'a pas de place où se replier. Les hommes et les machines se comptent à part
       * (ADR 0014) et la place se nomme en degrés — au large, il n'y a pas de pays.
       */
      drownedAtSea: (men: number, machines: number, place: string) => {
        const lost = [
          men === 0 ? null : `${num(men)} homme${plural(men, '', 's')}`,
          machines === 0 ? null : `${num(machines)} machine${plural(machines, '', 's')}`,
        ].filter((part): part is string => part !== null);
        return `${lost.join(' et ')} ont coulé avec leur transport — ${place} : une cargaison n’a pas d’où se replier.`;
      },
      /** Le lieu est la région quand on la connaît, le pays sinon — un point d'avant le champ de
       *  région n'a que lui. La phrase dit ce que le niveau ouvre, qui est ce qu'on a payé. */
      outpostRaised: (level: number, place: string, specialty?: string) =>
        `Notre avant-poste est passé au niveau ${num(level)} — ${place} : ${num(OUTPOST_REACH_KM_BY_LEVEL[level] ?? 0)} km de portée${specialty === undefined ? '' : `, devenu ${specialty}`}.`,
      outpostRespecialized: (specialty: string, place: string) =>
        `Notre avant-poste a changé de spécialisation — ${place} : le voici ${specialty}.`,
      /**
       * **Le point qu'on a démonté soi-même** (décision du 16/09) — la seule fin d'un avant-poste
       * que personne ne subit, donc la seule qui n'ait pas besoin d'encre rouge. La phrase compte
       * les mâts emportés parce que c'est ce qu'on peut avoir sous-estimé en cliquant.
       */
      outpostDismantled: (level: number, country: string, buildings: number) =>
        `Notre avant-poste de niveau ${num(level)} a été démantelé — ${country}${
          buildings === 0
            ? '.'
            : ` : ${num(buildings)} bâtiment${plural(buildings, '', 's')} tombé${plural(buildings, '', 's')} avec lui.`
        }`,
      /**
       * **La production reliée, quand elle mord** (ADR 0020 §6). Elle est déposée chez le seul
       * propriétaire : l'adversaire qui vient de couper la frontière le lit sur la carte, et une
       * dépêche chez lui lui dirait ce que son renseignement n'a pas payé.
       */
      /**
       * **La capture** (14/10). Le défenseur ne lit jamais qui capture : il lit le site, et
       * l'heure où il le perdra si rien ne change — c'est la décision qu'on lui demande.
       */
      captureStarted: (site: string, until: string) =>
        `Notre infanterie tient ${site} : capture vers ${until}.`,
      captureThreat: (site: string, until: string) =>
        `${upperFirst(site)} est en cours de capture : perdu vers ${until} si personne ne l’en chasse.`,
      /** Sa chute élimine en Blitz (B10) ; en Mondiale elle laisse douze heures sans QG avant sa
       *  relève (ADR 0048). */
      hqThreat: (site: string, until: string, blitz = false) =>
        `${upperFirst(site)} est en cours de capture : QG perdu vers ${until}, ${blitz ? 'et sa chute nous élimine' : 'puis douze heures sans QG avant sa relève'}. Chassez l’infanterie qui le tient.`,
      captured: (site: string) => `${upperFirst(site)} est à nous : capture achevée.`,
      siteLost: (site: string) => `${upperFirst(site)} a été capturé — il n’est plus à nous.`,
      captureAbandoned: (site: string) =>
        `Capture ${ofSite(site)} abandonnée : plus aucune infanterie à nous sur place.`,
      captureStarved: (site: string) =>
        `Capture ${ofSite(site)} levée : l’armée a faim, elle est rentrée sans prendre le site.`,
      captureLifted: (site: string) => `La capture ${ofSite(site)} est levée.`,
      captureVoid: (site: string) =>
        `Capture ${ofSite(site)} sans objet : le site n’est plus à celui qu’on visait.`,
      productionCut: (sites: number, country: string, narvik: boolean) =>
        `${sites} site${plural(sites, '', 's')} hors réseau — ${country} : la région ne porte plus nos couleurs.${
          narvik ? ` Narvik en garde ${percentOf(NARVIK_UNLINKED_SHARE)} % du débit.` : ''
        }`,
      productionRestored: (sites: number, country: string) =>
        `${sites} site${plural(sites, '', 's')} de nouveau relié${plural(sites, '', 's')} — ${country}.`,
      /**
       * **Nos guetteurs, jamais celui qu'on a vu.** Le pays nommé est celui d'où l'on a regardé :
       * la notice ne porte pas la nation de la colonne, et la phrase ne doit pas laisser croire
       * qu'elle la donne (fiche 04).
       */
      movementSighted: (detector: string, country: string, cardinal: string) =>
        `${detector} a relevé une colonne inconnue — ${country}, cap ${cardinal}.`,
      /** Le sol n'a pas de guetteur : personne n'a relevé, quelque chose est passé. */
      soilCrossed: (country: string, cardinal: string) =>
        `Une colonne inconnue a traversé notre sol — ${country}, cap ${cardinal}.`,
      /** La station est le seul détecteur que le joueur puisse montrer du doigt sur sa carte. */
      stationSighted: (region: string, country: string, cardinal: string) =>
        `Notre station d’écoute de ${region} a relevé une colonne inconnue — ${country}, cap ${cardinal}.`,
      /**
       * **Un camp relevé dans la portée** (ADR 0024 §1). Le même contrat que la colonne : le pays
       * est celui d'où l'on regarde, et rien ici ne dit ce que le camp est.
       */
      campSighted: (detector: string, country: string) =>
        `${detector} a relevé un camp inconnu — ${country}.`,
      campOnOurSoil: (country: string) => `Un camp inconnu se tient sur notre sol — ${country}.`,
      stationCampSighted: (region: string, country: string) =>
        `Notre station d’écoute de ${region} a relevé un camp inconnu — ${country}.`,
      pursuitLost: (country: string) =>
        `Cible perdue de vue — ${country} : notre unité s’arrête à sa dernière position connue.`,
      tourWaiting: (role: string, why: 'stock' | 'full' | 'road', resource: string) =>
        why === 'stock'
          ? `Tournée en attente — ${role} : il manque ${resource} au chargement pour sa consigne. Elle repart quand il y en a.`
          : why === 'full'
            ? `Tournée en attente — ${role} : rien à livrer ni à ramasser, dépôts pleins ou tas vides. Elle repart dès qu’un dépôt se vide ou qu’un tas se remplit.`
            : `Tournée en attente — ${role} : sa route est refusée, le plein manque au chargement.`,
      tourCrawling: (role: string) =>
        `Tournée au pas — ${role} : le plein manque, il roule deux fois plus lentement sans rien payer, et reprend son allure dès qu’un plein l’attend.`,
      tourEnded: (role: string, why: TourEnd) =>
        why === 'recalled'
          ? `Tournée arrêtée — ${role} : rappelé, il reste au chargement.`
          : why === 'road'
            ? `Route refusée, tournée arrêtée — ${role} : le plein manque au chargement ; il rentre seul.`
            : `Tournée coupée — ${role} : chargement ou dépôts perdus, ou repli ; il rentre seul.`,
      patrolEnded: (role: string, why: PatrolEnd, country: string) =>
        why === 'recalled'
          ? `Ronde arrêtée — ${role} : rappelée, elle s’arrête où elle est, ${country}.`
          : why === 'lost'
            ? `Ronde coupée — ${role} : un bout de sa liaison est pris ou désactivé ; elle s’arrête où elle est, ${country}.`
            : why === 'withdrawn'
              ? `Ronde coupée — ${role} : liaison retirée du tracé ; elle s’arrête en garnison, ${country}.`
              : why === 'routed'
                ? `Ronde coupée — ${role} : en déroute, ${country}.`
                : why === 'irregular'
                  ? `Ronde perdue — ${role} : votre QG est tombé, elle passe aux irréguliers, ${country}.`
                  : `Route refusée, ronde arrêtée — ${role} : le plein manque ; elle reste en garnison, ${country}.`,
      harvestReturned: (delivered: string, kept: string, skipped: number) =>
        `${
          delivered === ''
            ? 'Récolte rapportée sans place — l’entrepôt est plein'
            : `Récolte rapportée — ${delivered} au stock`
        }${kept === '' ? '' : `, ${kept} encore à bord faute de place`}${
          skipped === 0
            ? ''
            : ` ; ${skipped} exploitation${plural(skipped, ' sautée', 's sautées')} (perdue${plural(skipped, '', 's')} ou désactivée${plural(skipped, '', 's')})`
        }.`,
      harvestCommissioned: `Nouvelle règle — la récolte se rapporte : chaque exploitation entasse sa production à son pied, et un transport en tournée la ramasse pour la verser au stock. Les exploitations de fondation versent seules le débit de leurs niveaux, jusqu’au niveau ${FOUNDATION_NATIONAL_LEVELS}.`,
      supplyDelivered: (country: string, delivered: string, kept: string) =>
        delivered === ''
          ? `Livraison sans place — ${country} : le dépôt était plein, ${kept} encore à bord. Le transport rentre.`
          : `Livré — ${country} : ${delivered} au dépôt${kept === '' ? '' : `, ${kept} à bord faute de place`}. Le transport rentre.`,
      lendLeaseDelivered: (country: string, delivered: string, kept: string) =>
        delivered === ''
          ? `Prêt-bail sans livraison — ${country} : le dépôt n’a rien pu prendre, ${kept} encore à bord. Le convoi rentre.`
          : `Prêt-bail livré — ${country} : ${delivered} au dépôt${kept === '' ? '' : `, ${kept} à bord faute de place`}. Le convoi rentre.`,
      lendLeaseReceived: (nation: string, delivered: string, country: string) =>
        `Prêt-bail reçu — ${nation} : ${delivered} à votre dépôt, ${country}.`,
      researchDone: (card: ResearchCard) =>
        `Recherche achevée — ${cardName(card)} : ${RESEARCH_UNLOCKS[card]}, désormais à vous.`,
      airdropped: (country: string, delivered: string, kept: string, squad: boolean) =>
        delivered === ''
          ? `Largué pour rien — ${country} : ${squad ? 'l’escouade n’avait rien à reprendre, ou n’était plus là' : 'le dépôt était plein'}, ${kept} encore à bord. L’avion rentre.`
          : `Largué — ${country} : ${delivered} ${squad ? 'repris par l’escouade' : 'au dépôt'}${kept === '' ? '' : `, ${kept} à bord`}. L’avion rentre.`,
      firedDry: (country: string, troops: number) =>
        `${troops === 1 ? 'Une de nos troupes était à sec' : `${troops} de nos troupes étaient à sec`} — ${country} : sans coups, ni frappe ni riposte. Elles se rechargent à l’ancre.`,
      /**
       * **Le seul événement du jeu qui ne laissait aucune trace.** Pas d'engagement, donc pas de
       * compte rendu : sans cette ligne, la plus longue marche d'une saison se lit « rien à
       * signaler ».
       */
      columnFoundNothing: (
        movementType: 'attack' | 'raid',
        troops: number,
        country: string,
        /**
         * **Ce qui est debout sur place, et par où on l'atteint** (retours du 11/09, ligne 5).
         * Une attaque vise un point ou une pile, jamais un bâtiment : le joueur venu saboter une
         * mine lisait « n'a trouvé personne » et repartait sans savoir que l'ordre existait.
         * `null` dès qu'aucun ordre ne porte sur ce qui est là, et la dépêche ne change pas.
         */
        site: { readonly key: BuildingKey; readonly effect: 'loot' | 'sabotage' } | null = null,
      ) => {
        const column = `${troops} troupe${plural(troops, '', 's')}`;
        const found =
          movementType === 'raid'
            ? `Notre raid est arrivé — ${country} — et n’a trouvé personne à l’avant-poste.`
            : `Notre colonne de ${column} est arrivée — ${country} — et n’a trouvé personne.`;
        if (site === null) return found;
        const order = site.effect === 'loot' ? fr.compass.plunder : fr.compass.sabotage;
        return `${found} ${upperFirst(theBuilding(site.key))} y est debout : un ordre « ${order} » pris sur son marqueur l’atteint.`;
      },
    },
  },

  /**
   * **Ce qu'on dit d'une troupe, et plus jamais d'un inventaire.** Le widget de troupes est
   * mort avec la couche permanente (décision Pierre, 30/08) : ce qui a une position se lit sur
   * la carte, et ce qui reste ici est ce qu'on écrit *à côté* d'une troupe — son adresse, son
   * effectif, ce qu'elle mange, et le cartouche qui la désigne.
   */
  /** **Coups et plein** (ADR 0028 §3) : une cartouche et un jerrican, en crans. */
  supplies: {
    rounds: 'coups',
    fuel: 'plein',
    roundsTitle: (held: number, full: number) =>
      `Coups : ${held} sur ${full} — un cran par passe tirée ; à sec, ni attaque ni riposte`,
    fuelTitle: (held: number, full: number, km: number, coal: boolean) =>
      `Plein : ${held} sur ${full} crans de ${coal ? 'charbon' : 'pétrole'}, ≈ ${km} km de route — payé au départ`,
    formed: 'Part pleine, coups et plein.',
    /** **Bakou** : le prochain cran de plein d'une troupe à l'arrêt hors de toute ancre. */
    refuelIn: (ms: number) => {
      const minutes = Math.max(1, Math.ceil(ms / 60_000));
      return minutes < 60
        ? `${minutes} min`
        : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
    },
    refuelTitle: (when: string) =>
      `Bakou : un cran de plein repris toutes les ${BAKU_REFUEL_MS / 3_600_000} h hors ancre — le prochain dans ${when}`,
    /** **Singapour** : le plein des camions et des cargos de la colonne, réduit de 20 %. */
    easedBySingapore: (from: number, to: number) =>
      `Singapour −${SINGAPORE_FUEL_DISCOUNT_PCT} % : ${to} cran${plural(to, '', 's')} au lieu de ${from}`,
    /** **La jauge sous la main** (#250) : ce que la route mange du plus petit plein. */
    gauge: (held: number, eaten: number, roundTrip: boolean) =>
      `plein : ${roundTrip ? 'l’aller-retour' : 'la route'} mange ${eaten} cran${plural(eaten, '', 's')} sur ${held}`,
    roundTrip: 'aller-retour',
    /** Un plein ne descend pas sous zéro : ce qui manque se dit à part. */
    lacking: (steps: number) => `manque ${steps}`,
    spared: (steps: number) => `Singapour épargne ${steps} cran${plural(steps, '', 's')}`,
  },
  /** **La logistique** (ADR 0028 §4) : dépôts, charge des transports, livraisons, tournées. */
  logistics: {
    chargeTitle: (said: string, total: number, capacity: number) =>
      `${said === '' ? 'Vide' : said} — ${total} sur ${capacity}, une seule charge partagée`,
    dropOnTransport: 'Lâchez les jetons sur un camion, un cargo ou un avion de transport',
    fromDepot: 'À un avant-poste, le transport se charge à son dépôt : glissez depuis le dépôt',
    atThisDepot: 'Ce dépôt charge les transports qui se tiennent à son point',
    loaded: (amount: number, resource: string) => `${amount} ${resource} à bord`,
    grab: 'Glisser sur un transport : tout le bac, puis on règle la charge dans sa jauge',
    gaugeLoad: (amount: number) => (amount === 0 ? 'Rien' : `Charger ${amount}`),
    gaugeAfter: (after: number, capacity: number) => `${after} sur ${capacity}`,
    gaugeWord: (word: 'full' | 'whole' | null, board: boolean) =>
      word === null ? null : word === 'full' ? 'plein' : board ? 'tout le bac' : 'tout le dépôt',
    gaugeZero: 'Lâcher ici ne charge rien : les jetons rentrent',
    gaugeFine: 'plus haut : pas fin',
    gaugeFineOn: 'pas fin',
    tourLine: (tour: TagTour): string =>
      `${fr.logistics.tourState(tour)}${tour.veiled === true ? ' · relevée à mi-portée, Rangoun' : ''}`,
    tourState: ({ state, stops, waiting }: TagTour): string =>
      state === 'recalled'
        ? 'tournée rappelée · finit au chargement'
        : waiting === null
          ? `tournée · ${stops} arrêt${plural(stops, '', 's')}`
          : `tournée · attend : ${
              waiting.why === 'full'
                ? 'dépôts pleins'
                : waiting.why === 'road'
                  ? 'route refusée'
                  : `${waiting.resource === undefined ? 'stock' : fr.resources[waiting.resource]} à sec au chargement`
            }`,
    recall: 'rappeler',
    tourStarted: 'Tournée lancée',
  },
  /** **La feuille de route d'un transport** (ADR 0041, #551) : ses cartes, ses raisons, ses sommes. */
  tourSheet: {
    open: 'feuille de route',
    openTitle: 'Ouvrir la feuille de route de ce transport',
    close: 'fermer',
    eyebrow: (role: string, from: string) =>
      `Feuille de route · ${role}${from === '' ? '' : ` · ${from}`}`,
    /** Un camion posé à la caserne : il en part, mais boucle depuis le QG ou l'entrepôt. */
    setsOut: (from: string, base: string) => `part de ${from}, boucle depuis ${base}`,
    titleTracing: (stops: number) => `Tournée à tracer · ${stops} arrêt${plural(stops, '', 's')}`,
    titleRunning: (stops: number) => `En tournée · ${stops} arrêt${plural(stops, '', 's')}`,
    hintTracing: (touch: boolean) =>
      `▼ donne, ▲ prend ; ${touch ? 'un appui long saisit une carte' : 'glissez une carte par ses ⋮⋮'} pour changer l’ordre, tout se recalcule.`,
    hintRunning: 'En tournée : rappelez-le pour retracer sa feuille.',
    hintReading: '▼ donne, ▲ prend ; la tournée tourne, sa feuille se lit.',
    grip: 'glisser pour réordonner',
    remove: 'ôter cet arrêt',
    loads: (said: string) => `charge la consigne : ${said}`,
    loadsNothing: 'part à vide',
    returnTo: (name: string) => `Retour · ${name}`,
    banks: (said: string) => `verse au stock : ${said}`,
    banksNothing: 'rien',
    keptAboard: (said: string) => `l’entrepôt est plein : ${said} restent à bord`,
    aboard: 'à bord',
    gives: (amount: number) => `▼ donne ${amount}`,
    takes: (amount: number, resource: string) => `▲ prend ${amount} ${resource}`,
    depotAfter: (before: number, after: number, capacity: number) =>
      `dépôt ${before} → ${after} sur ${capacity}`,
    heapAfter: (before: number, after: number, restarts: boolean) =>
      `tas ${before} → ${after}${restarts ? ' · la remet en marche' : ''}`,
    skipped: (earlier: number, kind: 'depot' | 'site') =>
      `la tournée le saute : ${kind === 'depot' ? 'rien à y donner' : 'rien à y prendre'} ici${
        earlier > 0
          ? ` — plus tôt dans la boucle, ${kind === 'depot' ? 'il recevrait' : 'il prendrait'} ${earlier}`
          : ''
      }`,
    placed: (at: number, from: number, to: number) =>
      `posé en ${at}, là où le rendement monte le plus : ${from} → ${to} / h`,
    add: '+ ajouter un arrêt',
    full: (max: number) => `Une tournée compte ${max} arrêts au plus : ôtez-en un pour en ajouter.`,
    pickTitle: (rank: number) => `Arrêt ${rank} · à choisir`,
    cancel: 'annuler',
    pickHint: (rate: number) =>
      `Touchez une ligne, ou un arrêt allumé sur la carte. Classés par ce qu’ils font gagner au rendement de la boucle (déplacé par heure, aujourd’hui ${rate} / h).`,
    pickUseless:
      'Le transport repart déjà plein : un arrêt de plus ne rapporte rien à cette boucle. Ôtez-en un, ou tracez une seconde tournée.',
    pickLoading: 'Les exploitations se lisent…',
    pickNone: 'Aucun arrêt possible.',
    refusedGroup: 'Ne s’ajoutent pas',
    slot: (at: number, km: number, gain: number) =>
      `en ${at} · ${km >= 0 ? '+' : '−'}${Math.abs(km)} km · ${gain >= 0 ? '+' : '−'}${Math.abs(gain)} / h`,
    reason: (reason: Offered['reason']): string => {
      switch (reason.code) {
        case 'heapFilling':
          return `tas ${reason.heap} sur ${reason.cap} · plein dans ${hoursText(reason.hoursToFull)}`;
        case 'siteDisabled':
          return 'hors service ou coupée du réseau : son tas ne se prend pas';
        case 'siteStopped':
          return `arrêtée depuis ${hoursText(reason.hours)} : perd ${Math.round(reason.lostPerHour)} / h`;
        case 'heapEmpty':
          return `tas vide à cette heure · ${Math.round(reason.perHour)} / h`;
        case 'noHeap':
          return `fondation : verse seule ses niveaux au stock jusqu’au niveau ${FOUNDATION_NATIONAL_LEVELS}, rien ne s’y entasse`;
        case 'heapStill':
          return `tas ${reason.heap} sur ${reason.cap} · ne grossit plus`;
        case 'aboardFull':
          return `prendrait 0 sur ${reason.heap} : le transport repart déjà plein`;
        case 'depotRoom':
          return `dépôt ${reason.depot} sur ${reason.capacity}${reason.emptiest ? ', le plus vide' : ''}`;
        case 'depotGivesNothing':
          return 'ne recevrait rien : la consigne est toute donnée avant';
      }
    },
    loopLabel: 'La boucle',
    loop: (km: number, minutes: number) => `${km} km · ${spanText(minutes)}, puis recommence`,
    rateLabel: 'Rendement',
    rate: (rate: number) => `${rate} déplacés / h`,
    peakLabel: 'Au plus fort',
    peak: (peak: number, capacity: number) => `${peak} / ${capacity} à bord`,
    bankedLabel: 'Au stock, par boucle',
    slotLabel: 'Slot de mouvement',
    slotFree: 'aucun : elle reste au pays',
    slotHeld: 'un : un point hors du sol national',
    orderSame: (km: number) => `Ordre déjà au mieux : ${km} km, rien de perdu.`,
    orderMoves: (after: number, before: number) =>
      `Un autre ordre rapporte plus : ${after} déplacés au lieu de ${before}.`,
    orderShorter: (after: number, before: number) =>
      `Plus court : ${after} km au lieu de ${before}.`,
    order: 'ordonner au mieux',
    propose: 'proposer',
    proposeAsk: 'Une tournée toute faite, à partir des tas et des dépôts.',
    proposeNone: 'Rien à proposer : aucun arrêt ne fait gagner le rendement.',
    proposed: 'Tournée proposée : rien ne part sans « lancer ». Glissez, ôtez, remplacez.',
    launch: 'lancer la tournée',
    clear: 'effacer',
    recall: 'rappeler',
    unavailable: 'Ce transport n’est plus là.',
  },
  /** **La ronde** (ADR 0037 §10, #376) : la ligne de la fiche, « En cours », la notification. */
  patrol: {
    title: 'Ronde',
    toward: (other: string) => `liaison vers ${other}`,
    launchRound: 'lancer la ronde',
    recall: 'rappeler',
    recalledOnLabel: 'ronde rappelée',
    started: 'Ronde lancée',
    state: ({
      to,
      here,
      haltUntil,
      recalled,
      waiting,
    }: {
      readonly to: string;
      readonly here: string | null;
      readonly haltUntil: number | null;
      readonly recalled: boolean;
      readonly waiting: 'road' | null;
    }): string => {
      if (recalled) return `ronde rappelée · finit à ${to}`;
      if (haltUntil === null || here === null) return `ronde → ${to}`;
      const at = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(
        new Date(haltUntil),
      );
      return waiting === 'road'
        ? `attend sa route à ${here} · nouvel essai à ${at}`
        : `halte à ${here} jusqu’à ${at}`;
    },
    /** Sa ligne dans la garnison de son point : la halte s'y lit, le point va de soi. */
    inGarrison: ({
      haltUntil,
      waiting,
    }: {
      readonly haltUntil: number | null;
      readonly waiting: 'road' | null;
    }): string => {
      if (haltUntil === null) return 'en ronde';
      const at = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(
        new Date(haltUntil),
      );
      return waiting === 'road'
        ? `en ronde · attend sa route · nouvel essai à ${at}`
        : `en ronde · halte jusqu’à ${at}`;
    },
  },
  troops: {
    atHome: 'à domicile',
    /** The host arrives as an `adm0_a3`; the naming happens here so that no caller can print
     *  a code by forgetting to ask for a name. */
    garrisonAt: (adm0: string) => `garnison — ${countryLabel(adm0)}`,
    /** A column left standing on the map (ADR 0019 §3), named the same way. */
    postedAt: (adm0: string) => `en campagne — ${countryLabel(adm0)}`,
    postedAtSea: 'en campagne — en mer',
    /** Le lieu seul, pour une ligne qui dit déjà de quoi elle parle : « 1 troupe sans ordre —
     *  en mer », où « en campagne — en mer » dirait deux fois la même chose. */
    atSea: 'en mer',
    strength: (current: number, nominal: number) => `effectif ${current} / ${nominal}`,
    /**
     * **Ce que la troupe mange, lu sur la troupe** (ADR 0019 §4). Le bandeau sert un débit net
     * et le plateau personnel le décompose par nation ; ici c'est la ligne d'une seule troupe —
     * le seul endroit où le surcoût du hors-ravitaillement se lit à côté de qui le paie.
     */
    upkeepRate: (perHour: number) => `entretien ${tenths(perHour)} vivres / h`,
    upkeepRaised: (perHour: number, factor: number) =>
      `entretien ${tenths(perHour)} vivres / h — hors ravitaillement ×${factor}`,
    /**
     * **La punition doit se voir là où le joueur regarde la troupe** (ADR 0019 §4). Un surcoût
     * qu'on ne lit que sur un écran de comptabilité est une punition invisible, exactement ce
     * que D3 refusait pour l'attrition.
     */
    unsupplied: (factor: number) => `hors ravitaillement — entretien ×${factor}`,
    /** Ce que la pile est, d'un coup d'œil (prototype de la table) : le compte, ou la troupe seule
     *  et si elle est entamée. */
    sheetKicker: (troops: number, worn: boolean) =>
      troops > 1 ? `pile · ${troops} troupes` : worn ? 'troupe seule · entamée' : 'troupe seule',
    sheetHealth: (health: number) => `${health} / 100`,
    sheetCount: (troops: number) => `×${troops}`,
    /** Le jeton d'un transport chargé (15/10) : ses passagers ne se dessinent pas. */
  },

  /**
   * **La pièce en main** (ADR 0026 §6) : la fiche posée au bord pendant qu'on cherche où poser, et
   * l'heure que la route du serveur rend quand le pointeur s'arrête. Le bouton qui lève et pose
   * est le gauche, qu'aucun mappage ne déplace.
   */
  /** **Une grappe d'épingles, ouverte** (#234, maquette « épingles ») : ce qu'elle compte, jamais
   *  ce qu'est un relevé. */
  cluster: {
    mine: (count: number) => `grappe · ${count} pièce${plural(count, '', 's')} à vous`,
    seen: (count: number) => `grappe · ${count} relevé${plural(count, '', 's')}`,
    piles: (count: number) =>
      `${count} pile${plural(count, '', 's')} posée${plural(count, '', 's')}`,
    buildings: (count: number) => `${count} bâtiment${plural(count, '', 's')}`,
    outposts: (count: number) => `${count} avant-poste${plural(count, '', 's')}`,
    forces: (count: number) =>
      `${count} force${plural(count, '', 's')} relevée${plural(count, '', 's')}`,
    sites: (count: number) =>
      `${count} bâtiment${plural(count, '', 's')} relevé${plural(count, '', 's')}`,
    note: 'On ne lève pas une grappe : on approche, et elle s’ouvre en figurines.',
    approach: 'approcher',
  },

  /** **Les accrochages** (#441) : là où mes forces touchent ce que j'ai relevé, nommés d'après
   *  la ville la plus proche. */
  contacts: {
    before: (city: string) => `devant ${city}`,
    /** Du nord, puis dans le sens des aiguilles d'une montre, par huitièmes. */
    toward: (direction: number, city: string) =>
      `${['au nord', 'au nord-est', 'à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest'][direction]} ${ofCity(city)}`,
    offshore: (city: string) => `au large ${ofCity(city)}`,
    title: (number: number, name: string) => `${number} · ${name}`,
    mine: (troops: number) => `${troops} à vous`,
    seen: (count: number) => `${count} relevé${plural(count, '', 's')}`,
    edge: (numbers: string) => `Accrochage ${numbers} hors champ : y aller`,
  },

  hand: {
    kicker: (place: string) => `en main · ${place}`,
    hint: 'clic gauche sur la carte, ou glisser : poser · sur un transport : embarquer · échap : reposer',
    /** La même aide sur une ligne, au pied de la fiche bornée du bureau (#619). */
    hintShort: 'clic ou glisser : poser · transport : embarquer · échap : reposer',
    /** **La visée au téléphone** (#586) : « Envoyer » donne l'ordre, « Annuler » retire la visée et
     *  laisse la pièce en main. */
    send: 'Envoyer',
    cancelAim: 'Annuler',
    /** Ce que la feuille dit tant que rien n'est visé : le compte, et le geste qui suit. */
    pickedAim: (count: number) =>
      `${count} troupe${plural(count, '', 's')} cochée${plural(count, '', 's')} — touchez la carte pour viser, la pièce pour la reposer — appui long pour la porter`,
    pickedNone: 'aucune troupe cochée — rien à envoyer',
    found: 'fonder un avant-poste ici',
    /** Au téléphone, les ordres de la fiche tiennent en verbes courts (#585). */
    foundShort: 'fonder',
    /** « Aucune » ne ferme pas la fiche : elle dit ce qu'elle tient, c'est-à-dire rien. */
    nothingToSend: 'rien à envoyer',
    othersStay: 'les autres restent sur place',
    /** Le second toucher de « dissoudre » : le bouton lui-même dit ce que l'escouade perd. */
    confirm: (loses: string | null) => (loses === null ? 'confirmer' : `confirmer · ${loses}`),
    /** Les onglets de la pile ; les trois autres sont les rubriques de `fr.stats`. */
    troopsTab: 'troupes',
    /** Au loin, la pile levée n'est qu'une épingle : on descend la voir (#234). */
    approach: 'approcher',
    aboard: 'à bord',
    disembark: 'débarquer',
    /** Au bureau, les jauges de la pile en main sont repliées derrière ce bouton (#619). */
    gauges: 'détails des jauges',
    pieces: (count: number) => `${count} pièce${plural(count, '', 's')}`,
  },

  /**
   * **« À faire maintenant » — la carte qui a remplacé l'inventaire** (décision Pierre, 30/08).
   * Une ligne par chose qui attend le joueur, jamais une ligne par chose qu'il possède. Le
   * vocabulaire est celui d'une dépêche : ce qui manque, où, et rien d'autre — la ligne mène au
   * geste, elle ne l'explique pas.
   */
  /** **Les premiers pas** (ADR 0027 §2) : l'ordre de route d'une première Mondiale. */
  firstSteps: {
    header: 'premiers pas',
    progress: (done: number, total: number) => `${done} / ${total}`,
    skip: 'passer',
    doneLabel: 'fait :',
    resume: 'Reprendre les premiers pas',
    resumeNote: 'Six gestes, dans la vraie partie : la liste revient en tête de « à faire ».',
    steps: {
      hq: 'Poser le quartier général : sa tuile, du plateau à la carte',
      move: 'Lever une pièce et la poser plus loin : l’ordre part au lâcher',
      harvest: 'Bâtir une ferme, puis envoyer le camion du QG ramasser son tas',
      form: 'Former une pièce : cliquer une caserne, puis sa carte dans la bande',
      research: 'Bâtir un Centre de recherche, puis y poser une carte',
      deliver: 'Charger un camion, puis le lâcher sur un avant-poste',
      /** Le même pas, tant qu'aucun avant-poste n'est à vous : on le fonde d'abord. */
      outpost: 'Fonder un avant-poste, puis y livrer un camion chargé',
    },
    /** **La consigne courte** de la pastille du bureau (#713) : l'intitulé du pas allumé, la phrase
     *  entière au `title`. */
    short: {
      hq: 'Poser le quartier général',
      move: 'Déplacer une pièce',
      harvest: 'Bâtir une ferme',
      form: 'Former une pièce',
      research: 'Bâtir un Centre de recherche',
      deliver: 'Livrer un camion',
      outpost: 'Fonder un avant-poste',
    },
    /** Ce que dit la bulle, là où le geste se fait. */
    cue: {
      hq: 'Cliquez la tuile du QG, puis votre sol',
      tiles: 'D’abord une caserne : sa tuile sur la carte',
      pieces: 'Cliquez ce site : ses troupes viennent dans la bande',
      center: 'D’abord un Centre de recherche : sa tuile sur la carte',
      research: 'Ouvrez l’arbre : une carte sur le Centre',
      move: 'Levez-la, posez-la plus loin',
      truck: 'Cliquez la caserne, puis la carte du camion',
      load: 'Des jetons du plateau sur lui, lui sur un avant-poste',
      outpost: 'Envoyez-la fonder un avant-poste',
      exploitation:
        'D’abord une ferme de plus : elle entasse à son pied, et seul un camion la rapporte au stock',
      /** Le camion se lève de sa pile par son étiquette, pendue au-dessus du site que la bulle
       *  désigne : un clic sur elle ouvre sa feuille de route. */
      harvest:
        'Cliquez l’étiquette du camion, juste au-dessus : sa feuille de route s’ouvre. Proposer, puis lancer',
      toLoading: 'Levez le camion, posez-le sur le QG : une tournée part de là',
    },
  },

  nextActions: {
    header: 'à faire maintenant',
    count: (count: number) => `${count} en attente`,
    /** La pastille des lignes que la rangée n'a pas la place de dire : elle déplie la liste. */
    more: (count: number) => `${count} autre${plural(count, '', 's')} à faire : voir la liste`,
    moreWord: 'à faire',
    toMap: 'carte',
    toPersonalBoard: 'économie',
    toSite: 'au site',
    foundation: (count: number) =>
      `${count} pose${plural(count, '', 's')} de fondation offerte${plural(count, '', 's')}`,
    idleSite: 'chantier libre — rien en file',
    /** **La relève du QG tombé** (ADR 0048 §3) : son heure et ce qu'il en reste, puis le geste. */
    hqRaiseAt: (hour: string, left: string) => `Relève du QG à ${hour} — dans ${left}`,
    hqRaiseOpen: 'Relevez votre QG : sa tuile, sur une région libre de votre sol, sans frais',
    hqRaiseHomeHeld: 'Relève du QG : tout votre sol est tenu — reprenez-en une région',
    siteUnderCapture: (site: string, hour: string) =>
      `${site} : capture en cours, perdue vers ${hour}`,
    siteConcluding: (site: string) => `${site} : capture en cours de conclusion`,
    sitesUnderCapture: (count: number) => `${count} sites en cours de capture`,
    captureStopped: (site: string) => `Capture de ${site} arrêtée : plus d’infanterie sur place`,
    capturesStopped: (count: number) => `${count} captures arrêtées`,
    unlinkedSites: (count: number) => `${count} site${plural(count, '', 's')} hors réseau`,
    /** Les tas sans tournée (ADR 0041) : le chiffre seul ne dit pas qu'un camion manque. */
    unharvested: (count: number, full: number) =>
      `${count} tas sans tournée${full > 0 ? `, ${full} plein${plural(full, '', 's')}` : ''} — un camion les rapporte au stock`,
    idleProjection: (building: string, place: string) => `${building} sans recrutement — ${place}`,
    idleProjections: (count: number) => `${count} bâtiments sans recrutement`,
    neutralCities: (count: number) =>
      count > 1 ? `${count} villes neutres à prendre` : 'une ville neutre à prendre',
    /** **Une ligne par sorte** (décision Pierre, 05/10) : le lieu n'est dit qu'à une seule
     *  adresse, le total seul quand il y en a plusieurs. */
    troopWithoutOrder: (count: number, place: string | null) =>
      `${count} troupe${plural(count, '', 's')} sans ordre${place === null ? '' : ` — ${place}`}`,
    unsupplied: (count: number, place: string | null) =>
      `${count} troupe${plural(count, '', 's')} hors ravitaillement${place === null ? '' : ` — ${place}`}`,
    /** **Le libellé court d'une pastille du bureau** (#713), après son chiffre : « 6 troupes sans
     *  ordre ». Une entrée par sorte de ligne, au nombre que la ligne compte. */
    chip: {
      siteUnderCapture: (count: number) => `site${plural(count, '', 's')} en capture`,
      captureStopped: (count: number) =>
        `capture${plural(count, '', 's')} arrêtée${plural(count, '', 's')}`,
      foundation: (count: number) =>
        `pose${plural(count, '', 's')} offerte${plural(count, '', 's')}`,
      idleSite: () => 'chantier libre',
      hqRaise: () => 'relève du QG',
      idleProjection: (count: number) => `bâtiment${plural(count, '', 's')} sans recrutement`,
      unlinkedSites: (count: number) => `site${plural(count, '', 's')} hors réseau`,
      unharvested: () => 'tas sans tournée',
      troopWithoutOrder: (count: number) => `troupe${plural(count, '', 's')} sans ordre`,
      unsupplied: (count: number) => `troupe${plural(count, '', 's')} hors ravitaillement`,
      neutralCity: (count: number) =>
        `ville${plural(count, '', 's')} neutre${plural(count, '', 's')}`,
    },
    /** Où le prochain clic mène, parmi les occurrences d'une même sorte. */
    rank: (word: string, rank: number, total: number) => `${word} ${rank} / ${total}`,
    toOutpost: 'à l’avant-poste',
    unfold: 'déplier',
    fold: 'replier',
    /** La feuille s'ouvre même vide, puisque l'entrée reste au pied : elle le dit en un mot. */
    nothing: 'Rien n’attend.',
  },

  /**
   * **Le panneau de garnison** : on y coche des troupes discrètes, jamais de compteurs +/− —
   * elles sont 24 au plus (brief « flux de mouvement en carte »).
   */
  garrison: {
    kicker: 'garnison',
    home: 'à domicile',
    projection: 'bâtiment de projection',
    troopCount: (count: number) => `${count} troupe${plural(count, '', 's')}`,
    empty: 'Aucune troupe ne stationne ici.',
    /** **Sur téléphone, les cartes ne s'indentent pas** : le passager dit sa coque en toutes
     *  lettres, ce que le retrait sous elle dit au bureau (`stackRows`). */
    aboard: (carrier: string) => `à bord · ${carrier}`,
    /** **L'en-tête d'un avant-poste** : le sol qu'il tient d'office (précision du 04/09) et son
     *  niveau, qui décide de sa portée comme de ses emplacements. Le mât dit déjà les deux, et
     *  le panneau qu'on vient d'ouvrir dessus ne doit pas en dire moins. Sans région nommée —
     *  un point d'avant le champ que le repli ne place pas — il reste le niveau. */
    outpostGround: (level: number, region: string | null) =>
      `${region === null ? '' : `${region} · `}niveau ${level}`,
    /** L'heure du lever, en clair : un chantier se lit sur une échéance, pas sur un décompte
     *  qu'il faudrait regarder tourner. */
    standsAt: (time: string) => `debout à ${time}`,
    /** Les onglets de la fiche d'un avant-poste au téléphone (#588). */
    tabs: { garrison: 'garnison', raise: 'élévation', lookout: 'vigie', point: 'point' },
    depot: 'dépôt',
    depotEmpty: 'vide',
    /** **Le cachet dit l'état, cette ligne dit combien de temps encore.** Un tampon « désactivé »
     *  seul laissait le joueur sans la seule chose qu'il ait à décider ici : attendre ou non. */
    disabledFor: (hours: number, minutes: string) => `hors service — encore ${hours} h ${minutes}`,
    foundationHeld:
      'La garnison tient le chantier. Elle part entière ou elle tombe, il est perdu — rien n’est remboursé.',
    column: (count: number, slot = true) =>
      `pile : ${count} troupe${plural(count, '', 's')}${slot ? ' · 1 slot' : ''}`,
    /**
     * **Les places, dès qu'un transport est coché** (note « le transport terrestre et l'allure »).
     * Le joueur voyait « 2 troupes · 1 slot » et composait à l'aveugle : ni ce que ses transports
     * offrent, ni ce que sa pile demande. Un transport sans capacité n'affiche rien — le jour où
     * l'allure en donne une au camion, le compteur suit sans une ligne de plus.
     */
    seats: (needed: number, offered: number) =>
      `${needed} place${plural(needed, '', 's')} demandée${plural(needed, '', 's')} sur ${offered} offerte${plural(offered, '', 's')}`,
    lootCapacity: (capacity: number) => `capacité de butin : ${num(capacity)}`,
    /**
     * **L'allure se lit en composant, pas à l'arrivée de l'aperçu.** Le compteur de places dit
     * l'embarquement — traverser un milieu qui n'est pas le sien — et il ne dit rien du sol :
     * les places d'un camion sont une autre question, celle de qui roule et qui marche.
     *
     * Phrases entières plutôt que `colonne ${'${fr.aim.paces[…]}'}` : le mot de la visée qualifie un
     * trajet et s'accorde au masculin, celui-ci qualifie une colonne. Composer les deux écrivait
     * « colonne motorisé ».
     */
    paces: { motorized: 'colonne motorisée', foot: 'colonne à pied' } satisfies Record<
      LandPace,
      string
    >,
    noColumn: 'pile : aucune troupe cochée',
    /** La ligne au-dessus du bouton, sous le seuil (A7) : ce qui est coché, sans le slot — la
     *  feuille de visée le dit au moment où il se paie. */
    picked: (count: number) =>
      count === 0
        ? 'pile : aucune troupe cochée'
        : `pile : ${count} troupe${plural(count, '', 's')} cochée${plural(count, '', 's')}`,
    lootShort: (capacity: number) => `butin : ${num(capacity)}`,
    seatsShort: (needed: number, offered: number) => `places ${needed}/${offered}`,
    /** Les raccourcis de la composition sous le seuil (refonte mobile, 1e). */
    pickAll: 'tout',
    pickNone: 'aucune',
    pickRole: (role: string, count: number) => `${role} ×${count}`,
    prepare: 'préparer un mouvement',
    specialty: 'spécialisation',
    /** **Tout avant-poste guette** (ADR 0037 §2) : le rayon et le prix, les deux seuls chiffres
     *  qui décident où on le plante. */
    lookout: (km: number, coalPerHour: number) =>
      `Vigie à ${num(km)} km : relève ce qui passe dans ce rayon · ${num(coalPerHour)} charbon/h, pris au stock national.`,
    /** **Les liaisons** (ADR 0037 §8) : jamais « route », qui est le chemin ; jamais « relié ». */
    liaisons: (count: number, multiplier: number) =>
      count === 0
        ? `Aucune liaison : un autre de vos points dont le rayon touche le sien accélérerait vos colonnes de ×${decimal(multiplier, 1)}.`
        : `En liaison avec ${count} de vos points : vos colonnes vont ×${decimal(multiplier, 1)} plus vite dans son rayon, à terre et en mer.`,
    /** Désactivé par un raid, le point ne guette pas et n'est en liaison avec rien. */
    lookoutCut:
      'Désactivé : sa vigie et ses liaisons sont coupées jusqu’à la fin de la désactivation.',
    /** À court de charbon, toutes les vigies d'un coup — et rien d'autre ne s'arrête. */
    blind:
      'Toutes vos vigies sont aveugles, stations d’écoute comprises — plus de charbon. Le dépôt, la recharge et la couleur continuent.',
    // A garrison abroad has no barracks to leave from: the server only marches from a
    // projection building (ADR 0013), and saying so beats a refusal after the click.
    /** La seule adresse d'où rien ne part : le bâtiment qui logeait ces troupes n'est plus là,
     *  le jeu ne sait plus où elles se tiennent, donc il ne sait pas les router (ADR 0019 §1). */
    unplaceable: 'Ces troupes n’ont plus d’adresse sur la carte — rien ne peut partir d’ici.',
    /**
     * **Monter le point** (précision du 15/09 de l'ADR 0020 §10). La phrase dit ce qu'on achète —
     * un emplacement, un rayon — parce que c'est exactement ce que le refus « avant-poste plein »
     * promettait sans porte pour y aller.
     */
    raiseHeader: 'élévation',
    /** Le nom que la ligne de file porte : elle n'est dans aucune table de bâtiments. */
    raiseWork: 'élévation d’avant-poste',
    raiseWorkAs: (specialty: string) => `élévation d’avant-poste · ${specialty}`,
    /** Le choix fait à l'élévation, lu dès la mise en file (ADR 0037 §3). */
    raiseQueuedAs: (specialty: string) =>
      `Élévation en file : il deviendra ${specialty} au niveau 2.`,
    raiseAction: 'monter',
    raiseToLevel: (level: number) => `au niveau ${level}`,
    raiseTitle: (level: number) => `monter cet avant-poste au niveau ${level}`,
    raiseCarries: (reachKm: number) => `rayon ${num(reachKm)} km`,
    raiseAtMaximum: (maximum: number) => `Niveau maximal atteint (${num(maximum)}).`,
    raiseDisabled: 'Hors service : on ne monte pas un avant-poste sous le feu.',
    raiseQueued: 'Un chantier de ce point est déjà en file — il se lit au plateau personnel.',
    /** **L'élévation au niveau 2 porte le choix** (ADR 0037 §3) : un geste, un chantier. */
    raiseChoose: 'Au niveau 2, il choisit sa spécialisation — un geste, un chantier.',
    raiseAs: (specialty: string) => `monter · ${specialty}`,
    /** **Le point d'avant la refonte** (ADR 0037 §11) choisit une fois, gratuitement. */
    chooseFree:
      'Il a déjà payé son élévation : il choisit sa spécialisation une fois, sans chantier ni acier. Jusque-là, il agit en généraliste.',
    chooseAs: (specialty: string) => `choisir · ${specialty}`,
    /** **Changer, c'est un chantier** (ADR 0037 §7) : la durée et l'acier se lisent avant le geste. */
    changeHeader: 'changer de spécialisation',
    changeAs: (specialty: string) => `devenir ${specialty}`,
    changeConsequence:
      'Ouvre un chantier dans la file du QG : pendant ce temps, le point agit en généraliste.',
    /** Le nom de la ligne de file : un changement, pas une élévation. */
    respecializeWork: (specialty: string) => `changement d’avant-poste → ${specialty}`,
    changing: (specialty: string) =>
      `En chantier pour devenir ${specialty} : il agit en généraliste jusqu’à la fin.`,
    /** Un changement ne doit rien brûler (ADR 0037 §7, 01/11). */
    storeSurplus:
      'Son dépôt garde ce qu’il porte au-delà de la capacité simple, et ne reçoit rien tant qu’il dépasse.',
  },

  /** **L'ordre transmis** (refonte mobile, 1d) : la feuille s'est refermée, la boucle se dit. */
  /** Blitz (B19) : après une frappe, une unité bouge mais n'attaque pas encore. */
  reload: {
    label: 'rechargement',
    prefix: 'rechargement ',
  },
  /** **La mise en batterie** (B20) : l'artillerie immobile ne tire qu'au bout de son attente. */
  battery: {
    label: 'en batterie dans',
    prefix: 'en batterie dans ',
  },

  sent: {
    stamp: 'transmis',
    title: (order: string, destination: string) => `${order} — ${destination}`,
    line: (time: string, used: number, total: number) =>
      `arrivée ${time} · mouvements ${used} / ${total}`,
    arrival: (time: string) => `arrivée ${time}`,
    follow: 'suivre',
  },

  /**
   * **La dépêche d'un combat, ouverte depuis sa notification** (lot mobile-3, §6). Elle dit ce
   * que le journal dit déjà, en lignes — et ne nomme pas l'assaillant : le compte rendu ne le
   * nomme pas (ADR 0005).
   */
  dispatchSheet: {
    kicker: (time: string) => `dépêche · ${time}`,
    title: (
      attacking: boolean,
      cause: 'arrival' | 'interception' | 'bombardment',
      where: string,
    ) =>
      cause === 'bombardment'
        ? attacking
          ? `Bombardement — ${where}`
          : `Bombardés — ${where}`
        : cause === 'interception'
          ? attacking
            ? `Interception — ${where}`
            : `Colonne interceptée — ${where}`
          : attacking
            ? `Engagement — ${where}`
            : `Attaque subie — ${where}`,
    engaged: 'engagées',
    engagedValue: (mine: number, theirs: number) => `${mine} contre ${theirs}`,
    losses: 'nos pertes',
    lossesValue: (lost: number, destroyed: number, routed: number) =>
      [
        `${lost} homme${plural(lost, '', 's')}`,
        destroyed > 0 ? `${destroyed} détruite${plural(destroyed, '', 's')}` : null,
        routed > 0 ? `${routed} en déroute` : null,
      ]
        .filter((piece): piece is string => piece !== null)
        .join(' · '),
    faced: 'au feu',
    theirs: 'en face',
    theirsValue: (lost: number) =>
      `${lost} homme${plural(lost, '', 's')} perdu${plural(lost, '', 's')}`,
    pass: 'la passe',
    dry: 'à sec',
    /** **Une troupe à sec ne tire pas** (ADR 0028 §1), des deux côtés : la nôtre n'a pas pu
     *  répondre, la leur n'a pas riposté — la dépêche le dit, sinon la passe se lit en défaite. */
    dryValue: (mine: number, theirs: number, attacking: boolean) =>
      [
        mine > 0
          ? `${mine} des nôtres sans coups, ${plural(mine, 'n’a', 'n’ont')} pas ${attacking ? 'frappé' : 'riposté'}`
          : null,
        theirs > 0
          ? `${theirs} des leurs sans coups, ${plural(theirs, 'n’a', 'n’ont')} pas ${attacking ? 'riposté' : 'frappé'}`
          : null,
      ]
        .filter((piece): piece is string => piece !== null)
        .join(' · '),
    ground: 'le terrain',
    held: 'tenu',
    lost: 'perdu',
    /** Les mêmes, d'un combat en mer (#324). */
    sea: { ground: 'les eaux', held: 'tenues', lost: 'perdues' },
    outpost: 'avant-poste',
    outpostDisabled: 'désactivé',
    openGarrison: 'ouvrir la garnison',
    openJournal: 'voir le journal',
    later: 'plus tard',
  },

  /** **Les grands moments de la Mondiale** (#442) : le grand tampon de la fin, sur la carte. */
  moments: {
    won: 'Victoire',
    closed: 'Saison close',
    byPoints: 'quatre des Sept, vingt-quatre heures',
    takes: (nation: string) => `${nation} prend la saison`,
    draw: 'égalité',
  },
  /**
   * **Le rejeu d'absence** (#439, la maquette « la tournée ») : la bande au bas de la carte, un
   * texte par moment. « Rejeu » seul est la vue rapprochée d'un combat (`replay`).
   */
  absenceTour: {
    eyebrow: 'Pendant votre absence',
    /** `since` est l'heure de la dernière lecture du journal, `null` s'il ne s'est jamais fermé. */
    intro: (fresh: number, since: string | null, placed: number) =>
      `${fresh} dépêche${plural(fresh, '', 's')}${since === null ? '' : ` depuis ${since}`}. ` +
      (placed > 1
        ? `La carte rejoue les ${placed} qui ont un lieu ; touchez-la pour l’arrêter.`
        : 'La carte rejoue celle qui a un lieu ; touchez-la pour l’arrêter.'),
    stop: (index: number, count: number) => `Pendant votre absence · ${index} sur ${count}`,
    endEyebrow: 'Fin du rejeu',
    end: (leftOut: number) =>
      leftOut === 0
        ? 'Le journal garde les dépêches rejouées.'
        : `${leftOut === 1 ? 'Une autre dépêche' : `${leftOut} autres dépêches`}, sans lieu ou plus ancienne${plural(leftOut, '', 's')}, se ${plural(leftOut, 'lit', 'lisent')} au journal.`,
    stoppedEyebrow: 'Rejeu arrêté',
    stopped: (fresh: number) =>
      fresh > 1
        ? `La carte est à vous. Les ${fresh} dépêches restent au journal.`
        : 'La carte est à vous. La dépêche reste au journal.',
  },
  /**
   * **Le rejeu d'un combat** (surface 4.7, ADR 0026 §7) : lancé depuis sa dépêche, une dizaine de
   * secondes, et un cartouche à la fin — chez nous par rôle, en face par rôle sous sa nation (F1),
   * ou des totaux sur un compte rendu d'avant le 14/10.
   */
  replay: {
    play: 'rejouer',
    kicker: 'rejeu',
    steps: {
      voyage: 'en route vers le lieu',
      pose: 'mise en place',
      frappe: 'la frappe',
      riposte: 'la riposte',
      deroute: 'la déroute',
      'compte-rendu': 'compte rendu',
    } satisfies Record<ReplayStep, string>,
    pause: 'pause',
    resume: 'lecture',
    previous: 'étape précédente',
    next: 'étape suivante',
    leave: 'quitter',
    leaveQuestion: 'quitter le rejeu ?',
    leaveNote: 'la carte revient où elle était',
    stay: 'rester',
    held: 'terrain tenu',
    /** « Terrain tenu » d'un combat en mer (#324). */
    heldAtSea: 'eaux tenues',
    lost: 'terrain perdu',
    lostAtSea: 'eaux perdues',
    mine: 'chez nous',
    theirs: 'en face',
    columns: { troops: 'troupes', lost: 'pertes', routed: 'déroutées', destroyed: 'détruites' },
    /** Qui tire, accolé à « la frappe » et « la riposte » : l'étape se lit depuis son camp. */
    whose: (ours: boolean) => (ours ? 'la nôtre' : 'la leur'),
    /** **Le tampon du compte-rendu sur la carte** (#327), lu depuis le camp du lecteur. */
    report: {
      attacker: { won: 'position enlevée', lost: 'attaque repoussée' },
      defender: { won: 'position tenue', lost: 'position perdue' },
      /** En mer (#324), on ne tient ni ne prend de position. */
      sea: { won: 'engagement gagné', lost: 'engagement perdu' },
      /** Un bombardement (#325) : personne n'y prend ni ne tient rien. */
      bombardment: { attacker: 'coup au but', defender: 'pilonnés' },
      /** **Le naufrage** (#514) : la cargaison perdue (#513) prend le tampon, chez le seul camp qui la perd. */
      drowned: 'coulés en mer',
      /** Les pièces que le large a prises sur les nôtres, dans la ligne du tampon (#514). */
      drownedPieces: (n: number) => `${n} coulée${n > 1 ? 's' : ''} en mer`,
      ours: 'nos pièces',
      noLoss: 'aucune perte',
      destroyed: (n: number) => `${n} détruite${n > 1 ? 's' : ''}`,
      routed: (n: number) => `${n} en déroute`,
      open: 'ouvrir le rejeu',
    },
  },

  /** **Le combat qui arrive pendant qu'on regarde la carte** (ADR 0026 §7) : la phrase de la
   *  dépêche, « rejouer » (`fr.replay.play`) et « voir ». */
  combatToast: {
    show: 'voir',
    close: 'fermer',
  },

  /** La visée en carte : ce qui remplace la modale d’envoi. */
  aim: {
    /** A place has no name: the degrees are the name, to one decimal — the precision a click
     *  carries, past which the figure says more than the gesture did. */
    /**
     * **L'allure, à côté du milieu.** Une colonne dont l'infanterie tient dans ses transports
     * roule (note « le transport terrestre et l'allure ») : c'est le seul effet du transport
     * terrestre, et la seule façon de le voir avant de payer.
     */
    paces: { motorized: 'motorisé', foot: 'à pied' } satisfies Record<LandPace, string>,
    noRoute: 'Aucune route terrestre vers cette destination.',
    restBite: (time: string) => `mord la fenêtre de repos — libre à ${time}`,
    /** **Dakar** : ce que le pillage laisse par ressource chez son teneur. */
    sparedAtDakar: sparedAtDakarWords,
    pointAt: (lon: number, lat: number) =>
      `${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'} · ${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'E' : 'O'}`,
    arrival: (time: string) => `arrivée ${time}`,
    /** **L'étiquette de la visée** (#586), posée près de la destination : le verbe de la pastille
     *  et le lieu, que les notes de la visée (`dropNotes`) suivent. */
    label: (verb: string, place: string) => `${verb} → ${place}`,
    /** « près de Kiev » : le lieu qu'une visée du doigt prend à l'aperçu au lieu de ses degrés. */
    near,
    /** **La longueur de la route**, en kilomètres du serveur (#302) : la durée si elle est datée,
     *  la part de mer quand le trajet en a une. */
    distance: (km: number, span: string) => `≈ ${km} km · ${span}`,
    distanceSea: (km: number) => `dont ${km} km de mer`,
    /** **Pourquoi la durée est doublée** (ADR 0044) : une armée affamée marche au pas. */
    starvingPace: 'au pas : l’armée a faim',
    pursuit: 'poursuite',
    /**
     * **Ce que les liaisons ont pris sur le trajet** (ADR 0037 §8). Une route plus courte que
     * prévu sans rien à l'écran pour l'expliquer se lit comme une panne, pas comme une récompense.
     */
    relayed: (multiplier: number, span: string) =>
      `×${decimal(multiplier, 1)} dans le rayon de vos liaisons — ${span} de gagné`,
    /** **Ce que ses Magasins verseront en route** (ADR 0037 §4), à l'estimation du départ. */
    storeResupply: (rounds: number, fuel: number) =>
      `vos Magasins en route : ${resupplyWords(rounds, fuel) ?? ''}`,
    /** Une estimation depuis le relevé possédé, jamais un stock adverse : la caisse a pu bouger,
     *  et c'est le sujet. */
    /** L'initiative (B16), en tête du bloc qui dit ce que la cible rendra. */
    initiative: 'vous frappez en premier',
    /** Ce que la cible encaissera, selon ce qu'on vise : le seul avantage de la défense est un
     *  mur (C1), et il protège sans tirer. */
    cover: {
      sheltered: (taken: number) =>
        `En garnison : elle encaisse moins — ×${factor(taken)} de vos coups — et riposte avec ce qui lui reste.`,
      open: () => 'À découvert : elle encaisse tout, et riposte avec ce qui lui reste.',
      point: (taken: number) =>
        `La garnison riposte avec ce qui lui reste ; elle encaisse ×${factor(taken)} de vos coups si le point est debout et en service.`,
      either: (taken: number) =>
        `La cible riposte avec ce qui lui reste ; en garnison d’un bâtiment, elle encaisse ×${factor(taken)} de vos coups.`,
    } satisfies Record<'sheltered' | 'open' | 'point' | 'either', (taken: number) => string>,
    /**
     * **Le milieu du trajet, lu sur les tronçons** (fiche 04). Il se lit à côté de la durée
     * parce que c'est la même question : ce que le joueur s'apprête à payer. Le mot du code est
     * `medium` ; à l'écran on dit par où l'on passe.
     */
    /**
     * **L'allure, à côté du milieu.** Une colonne dont l'infanterie tient dans ses transports
     * roule (note « le transport terrestre et l'allure ») : c'est le seul effet du transport
     * terrestre, et la seule façon de le voir avant de payer.
     */
    /**
     * **This label promises nothing** (ADR 0019 §6). It does not say an adversary is there, and
     * above all it does not say recognised ground would be safe — a posted force is invisible
     * everywhere, at home included. It says one thing, and the note underneath repeats it so it
     * cannot be read the other way round: nothing of yours watches this ground.
     */
    submit: 'envoyer — irréversible',
  },

  /**
   * **L'abaque de tir** (ADR 0018 §4) — la table de chiffrage, enfin imprimée. Elle existait,
   * unique et testée, et le joueur recrutait sans l'avoir jamais vue.
   *
   * Le vocabulaire est celui d'un manuel de 1940 : une *pièce* tire, un *contre* est franc, une
   * *frappe* est faible. Jamais « DPS », jamais « ratio » — et jamais « tour de combat » : ce
   * que la case chiffre est une **passe de résolution** (`WWS/CONTEXT.md`).
   */
  /**
   * **Le bloc de statistiques** (#191) : une ligne par statistique, un nom, une réglette graduée
   * sur toutes les pièces du jeu, une valeur. Les phrases du survol ne portent aucun chiffre :
   * les nombres viennent des constantes du jeu (`src/domain/stat-sheet.ts`), jamais d'ici.
   */
  stats: {
    scaleKey: {
      low: 'le moins',
      range: 'toutes les pièces',
      levels: (max: number) => `jusqu’au niveau ${max}`,
      high: 'le plus',
    },
    rubrics: {
      move: 'mouvement',
      fight: 'combat',
      carry: 'transport',
      form: 'formation',
      site: 'bâtiment',
    },
    names: {
      strength: 'effectif',
      pace: 'allure',
      fuel: 'plein',
      detection: 'détection',
      rounds: 'coups',
      reach: 'portée',
      reload: 'recharge',
      seats: 'places',
      boarding: 'à bord',
      load: 'charge',
      loot: 'butin',
      cost: 'coût',
      training: 'formation',
      upkeep: 'entretien',
      levelGain: 'niveau',
      production: 'production',
      heap: 'au tas',
      storage: 'stock',
      listening: 'écoute',
      consumption: 'consomme',
      protection: 'protection',
      capture: 'capture',
      garrison: 'garnison',
      forms: 'forme',
      raise: 'niveau suivant',
    } satisfies Record<StatKey, string>,
    notes: {
      strength:
        'La vie de la troupe : la part de l’abaque se prend sur elle, et une troupe entamée tire au prorata de ce qui lui reste.',
      pace: 'Le temps d’un mouvement de 1 000 km. Une pile va au pas de son élément le plus lent ; les liaisons de vos avant-postes l’accélèrent, à terre et en mer.',
      fuel: 'Les crans de plein : ce que ses moteurs couvrent encore. Un cran couvre une part de route et se refait à l’ancre.',
      detection:
        'Ce que la troupe relève autour d’elle. Une pile voit aussi loin que son meilleur détecteur, jamais la somme.',
      rounds: 'Les passes de résolution qu’elle peut encore tirer avant de se réarmer.',
      reach:
        'Hors artillerie, une troupe ne frappe qu’au contact, le même pour toutes. L’artillerie frappe de loin une unité en vue, sauf dans sa zone morte.',
      reload: 'Le délai sans attaquer après une frappe ; la riposte ne le déclenche pas.',
      seats:
        'Ce qu’il assoit. Une troupe s’assoit dans un seul transport : les places ne s’additionnent pas.',
      boarding:
        'Les places qu’elle prend à bord d’un cargo, d’un porte-avions ou d’un transport aérien.',
      load: 'Ce qu’il emporte en tournée vers les dépôts : munitions, pétrole et charbon, partagés librement.',
      loot: 'Ce qu’elle rapporte d’un pillage ou d’une caisse, au prorata de son effectif.',
      cost: 'Payé à la pose du lot, rendu si on l’annule.',
      training:
        'Le temps de la chaîne à la livrer, au niveau 1 du site qui la forme ; chaque niveau en retire une part.',
      upkeep:
        'Ce que la pile mange par heure : chaque troupe paie le taux de son rang dans l’armée, plus cher hors de toute ancre.',
      levelGain: 'Chaque niveau retire une part de la durée de ce que le bâtiment fait.',
      production: 'Ce que le site verse par heure au stock, au niveau où il est.',
      heap: 'Ce que le site entasse par heure à son pied : un transport en tournée le ramasse pour le verser au stock.',
      storage: 'Ce que le niveau ajoute au plafond de chaque ressource.',
      listening: 'Il entend ce qui bouge dans ce rayon, il n’attrape rien.',
      consumption: 'Il brûle ce charbon tant qu’il écoute.',
      protection: 'La part des coups qu’une garnison encaisse : le bâtiment la protège.',
      capture: 'Le temps qu’une infanterie à plein effectif met à le prendre.',
      garrison: 'Les troupes qui y entrent en garnison.',
      forms: 'Les troupes qu’on y forme.',
      raise:
        'Le prix et la durée du niveau suivant. Un bâtiment ne passe jamais le niveau du quartier général.',
    } satisfies Record<StatKey, string>,
    km: (value: number) => `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`,
    range: (from: number, to: number) => `${from}–${to} km`,
    count: (value: number) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 }),
    of: (held: number, ceiling: number) => `${held} / ${ceiling}`,
    crans: (held: number, ceiling: number | undefined) =>
      ceiling === undefined ? `${held} crans` : `${held} / ${ceiling} crans`,
    passes: (held: number, ceiling?: number) =>
      `${ceiling === undefined ? held : `${held} / ${ceiling}`} passe${plural(ceiling ?? held, '', 's')}`,
    places: (held: number, ceiling?: number) =>
      `${ceiling === undefined ? held : `${held} / ${ceiling}`} place${plural(ceiling ?? held, '', 's')}`,
    perHour: (value: string, resource?: ResourceKey) =>
      `${value}${resource === undefined ? '' : ` ${fr.resources[resource]}`} / h`,
    foodPerHour: (value: number) => `${value} vivres / h`,
    coalPerHour: (value: number) => `${value} charbon / h`,
    percent: (value: number) => `${value} %`,
    gainOfLevel: (value: number) => `−${value} %`,
    words: {
      /** Le contact est le même pour tous : le tableau le dit sans le chiffre (`short`). */
      contact: (km?: number) => (km === undefined ? 'au contact' : `au contact · ${km} km`),
      walks: 'marche',
      noFire: 'ne tire pas',
      cappedByHq: 'après le quartier général',
    } satisfies Record<string, string | ((km?: number) => string)>,
    foggedPierced: 'Les types sont classés à l’abaque.',
    toGunnery: 'Ce que valent les types du jeu se lit à l’abaque.',
    seeGunnery: 'les types, à l’abaque',
    siteHeader: 'fiche du site',
  },

  gunnery: {
    header: 'abaque de tir',
    /** Le bouton qui l'ouvre, là où l'information sert : au recrutement, et sur la popin de
     *  troupe. Pas d'entrée de rail — il en a déjà trop (audit du 25/08 §3). */
    open: 'abaque de tir — qui bat qui',
    /** Le libellé court à côté du pictogramme, dans l'en-tête d'une feuille. */
    openShort: 'abaque',
    /** Le garde-fou du projet, imprimé : c'est ce que la table garantit, et c'est ce qu'un
     *  joueur doit lire avant de chercher l'arme absolue qui n'existe pas. */
    guarantee: 'Aucune arme ne bat tout, aucune n’est battue par tout.',
    lead: 'Part de l’effectif nominal du défenseur qu’une pièce à plein effectif détruit en une passe de résolution.',
    before: (garrisonDamageTaken: number, blitz: boolean) =>
      `L’attaquant frappe en premier, le défenseur riposte avec ce qui lui reste — au moins un abattu s’il touche ; une garnison n’encaisse que ×${factor(garrisonDamageTaken)} des coups.${blitz ? '' : ' Chaque passe tirée coûte un cran de coups : une troupe à sec n’attaque ni ne riposte.'}`,
    piece: 'la pièce',
    pieces: 'les pièces',
    /** **La barre place la pièce entre la pire et la meilleure du jeu**, et un titre trie : la
     *  seule chose à apprendre, dite une fois. */
    rankingLead:
      'La barre place chaque pièce entre la pire et la meilleure du jeu. Touchez un titre de colonne pour classer, la meilleure en haut ; pliez une ligne pour la fiche de la pièce.',
    rankingLeadPhone:
      'Choisissez une statistique : les pièces s’alignent en barres, la meilleure en haut. Touchez une ligne pour sa fiche.',
    sortMenu: 'statistique à classer',
    sortBy: (name: string) => `classer par : ${name}`,
    whoBeatsWho: 'qui bat qui',
    whoBeatsWhoNote: 'part détruite en une passe',
    /** **L'entretien est le même pour toutes les pièces** : il se lit par rang dans l'armée, pas par
     *  rôle, donc ici une fois plutôt qu'en colonne. */
    upkeepNote: (
      steps: ReadonlyArray<{ readonly rate: number; readonly upTo: number | null }>,
      unsupplied: number,
    ) =>
      `Entretien, le même pour toutes : ${steps
        .map(({ rate, upTo }) =>
          upTo === null
            ? `${rate} vivres/h au-delà`
            : `${rate} vivres/h jusqu’à la ${upTo}ᵉ troupe`,
        )
        .join(', ')}, ×${unsupplied} hors ancre.`,
    /** Les trois transports ne sont pas des trous de la grille : ils sont des cibles, et le
     *  dire vaut mieux qu'une colonne muette qui a l'air d'une panne. */
    transports: (names: string) =>
      `${names} : victimes par conception — ils portent, ils ne combattent pas.`,
    outOfReach: '—',
    /** L'avion de transport se recrute et ne tire sur rien : sa ligne le dit, parce qu'une ligne
     *  absente et une ligne de onze tirets se liraient toutes deux comme une panne. */
    firesNothing: 'ne tire sur rien — il porte, il ne combat pas.',
    bands: {
      strong: 'fort contre',
      even: 'échange',
      weak: 'faible contre',
      none: 'hors de portée',
    } satisfies Record<'strong' | 'even' | 'weak' | 'none', string>,
    reading: 'lecture',
    /** **Une seule fois, en tête, jamais par rôle** : le contact est une constante du jeu et non
     *  une qualité de la pièce — le mettre sur chaque fiche en ferait une statistique de rôle. */
    contactRange: (km: number) =>
      `Portée de contact : ${num(km)} km — ce qu’un ordre trouve debout là où il arrive, quel que soit le rôle.`,
    share: (value: number) => value.toFixed(2).replace('.', ','),
    shot: (attacker: string, defender: string, share: string) =>
      `${attacker} sur ${defender} — ${share} de l’effectif nominal par passe`,
    noShot: (attacker: string, defender: string) => `${attacker} n’atteint pas ${defender}`,
  },

  production: {
    opening: 'Ouverture du site…',
    domains: { land: 'terre', air: 'air', sea: 'mer' },
    queueHeader: 'files de production',
    /**
     * **La feuille d'un site sur téléphone** (refonte mobile, 2a à 2c) : un seul gabarit pour la
     * caserne, le port et l'aérodrome — former, la file, la garnison en onglets, le décompte collé
     * sous eux. Ce qu'une carte de recherche tient encore descend dessous avec elle.
     */
    sheet: {
      tabs: { form: 'former', queue: 'file', garrison: 'garnison', site: 'fiche' },
      capLine: (inService: number, queued: number) => `${inService} en service · ${queued} en file`,
      siteKicker: (level: number) => `le site · niveau ${level}`,
      formHeader: 'former ici',
      formNote: 'un toucher, une troupe',
      lockedHeader: 'Derrière une carte',
      lockedNote: 'la recherche se pose sur le Centre de recherche',
      /** La raison à la place du bouton, jamais un bouton grisé (ADR 0015). */
      queueFull: 'File pleine.',
      short: (missing: number, resource: string) => `Il manque ${missing} ${resource}.`,
      running: 'en chaîne',
      remaining: 'restant',
      deliveredAround: (time: string) => `livrée vers ${time}`,
      waitingHeader: 'en attente',
      waitingNote: 'payé d’avance · remboursé si annulé',
      rank: (rank: number) => `${rank}ᵉ`,
      plusOne: '+1 troupe',
      queueNote: (aSecond: string) =>
        `Les files continuent pendant la plage de repos, comme les chantiers. Chaque bâtiment tient sa propre file : ${aSecond} forme en parallèle.`,
      garrisonEmpty: {
        land: 'Personne au quartier.',
        sea: 'Rien n’est à quai.',
        air: 'Rien n’est au parc.',
      },
      garrisonEmptyNote: 'Ce que le site forme s’y tient jusqu’au premier mouvement.',
      /** Une troupe en tête de file a commencé : le cartouche le dit, sans offrir un « annuler »
       *  qui mentirait. */
      toastRunning: (name: string, time: string) => `${name} — en chaîne · vers ${time}`,
      toastQueued: (name: string, rank: number, time: string) =>
        `${name} — ${rank}ᵉ en file · vers ${time}`,
      toastRunningNote: 'commencée aussitôt : une troupe commencée ne s’annule plus',
      toastQueuedNote: 'payé d’avance — remboursé intégralement si annulé',
    },
    /** La modale ne parle que d'un site : le nom du bâtiment, sa région et son niveau sont son
     *  kicker, et le bandeau de garnison compte ce qui s'y tient. */
    siteLevel: (level: number) => `niveau ${level}`,
    /** Aucun plafond affiché (ADR 0027 §5) : la borne de la file ne se dit qu'au refus. */
    queueOf: (region: string, count: number) =>
      `${region} — ${count} lot${plural(count, '', 's')} en file`,
    /** La seconde phrase envoyait vers le sélecteur de site, mort avec l'onglet (59a) : dans une
     *  modale de site il n'y a plus qu'un site, et les rôles sont juste au-dessus. */
    queueEmpty: 'Aucune troupe en chaîne. Enfilez un rôle ci-dessus.',
    atWaking: 'au réveil',
    wakingNote:
      'Les files continuent pendant la plage de repos, comme les chantiers. Chaque bâtiment tient sa propre file : une seconde caserne forme en parallèle. Une troupe déjà commencée ne s’annule plus ; les suivantes sont remboursées intégralement.',
    inService: 'en service',
    inQueue: 'en file',
    /** The two halves of a card's ledger. Kept as eyebrows, never as sentences. */
    costLabel: 'coût',
    trainingLabel: 'formation',
    strongAgainst: 'fort contre',
    weakAgainst: 'faible contre',
    supportNote: 'Ne combat pas, mais peut se faire détruire ou intercepter.',
    /** **Derrière sa carte** (ADR 0028 §5) : dit avant le clic, la carte nommée. */
    /** **La condition en toutes lettres, et la même dans les deux cadres** (contrats 03 et 06) :
     *  l'abaque la dit sans rien posséder, la modale de site la dit sur la carte qu'elle laisse
     *  affichée. */
    formsIn: (building: string) => `se forme dans ${building}`,
    tierLabel: (tier: number) => `palier ${tier}`,
    enqueueTitle: (role: string, tier: string, site: string) => `enfiler ${role} ${tier} — ${site}`,
    enqueue: '+ 1 troupe',
    inChain: 'en chaîne',
    /** Son site désactivé ou son QG tombé (ADR 0046 §8, 0048 §2) : le lot garde son reste. */
    frozen: 'figé — reprend avec son site et son QG',
    pending: 'en attente',
    cancelStarted: 'une troupe commencée ne s’annule plus',
    cancelRefund: 'annuler et rembourser',
    cancel: 'annuler',
  },

  /** **La ligne d'élévation d'un site au téléphone** (`RaiseControl`) : son bouton et sa facture. */
  works: {
    raise: (level: number, duration: string) => `▲ niv ${level} · ${duration}`,
    raiseTitle: (name: string, level: number) =>
      `mettre ${lowerFirst(name)} en file pour le niveau ${level}`,
    underway: (time: string) => `en chantier · ${time}`,
    /** Son QG désactivé (ADR 0046 §8) : le chantier attend son retour. */
    frozen: (time: string, fallen = false) =>
      `figé, QG ${fallen ? 'tombé' : 'désactivé'} · reste ${time}`,
    queued: (rank: number) => `en file · ${rank}ᵉ`,
    lacking: (amount: number, resource: string) => `il manque ${num(amount)} ${resource}`,
  },

  /** **La fiche d'un bâtiment debout** (#671), au bureau : ce qu'il rend, ce que rendra le niveau
   *  suivant. Les chiffres viennent de `buildingSheetOf` ; ici seulement les phrases. */
  buildingSheet: {
    kicker: (region: string) => `site · ${region}`,
    title: (name: string, level: number) => `${name}, niv. ${level}`,
    captured: 'capturé',
    garrison: (units: number) => `Garnison · ${units} ${units > 1 ? 'unités' : 'unité'}`,
    yieldsToStock: (perHour: number, resource: ResourceKey) =>
      `+${perHour} ${fr.resources[resource]} / h au stock`,
    yieldsToHeap: (perHour: number, resource: ResourceKey) =>
      `+${perHour} ${fr.resources[resource]} / h au tas`,
    yieldsAlone: (perHour: number, resource: ResourceKey) =>
      `${fr.heap.aloneBeside(perHour)} · ${fr.resources[resource]}`,
    heap: (amount: number, cap: number, resource: ResourceKey) =>
      `tas de ${fr.resources[resource]} : ${amount} sur ${cap}`,
    fullIn: (ms: number) => `plein dans ${countdownLabel(ms)}`,
    storage: (amount: number) => `tient ${amount} de chaque matière`,
    levelGain: (percent: number) => `−${percent} % de durée sur les chantiers`,
    listening: (radiusKm: number, coalPerHour: number) =>
      `relève à ${radiusKm} km · brûle ${coalPerHour} charbon / h`,
    listeningSilent: 'muette, faute de charbon',
    next: (level: number) => `niveau ${level}`,
    gainPerHour: (amount: number, resource: ResourceKey) =>
      `+${amount} ${fr.resources[resource]} / h`,
    gainSpeed: (percent: number) => `−${percent} % de durée`,
    gainStorage: (amount: number) => `+${amount} de capacité`,
    underWork: (rank: number, left: string | null) =>
      rank <= 1
        ? `élévation en cours${left === null ? '' : ` · reste ${left}`}`
        : `en file · ${rank}ᵉ`,
  },

  upgrade: {
    action: 'améliorer',
    title: (name: string, level: number) => `passer ${name} au niveau ${level}`,
    toLevel: (level: number) => `→ niveau ${level}`,
    /**
     * A refusal that names its cause beats a refusal that counts (brief §5). "Il faut 72 de
     * charbon (0 disponibles)" is a wall; "disponible dans 4 h 20" is a plan, and when nothing
     * produces the matter at all, the only useful sentence names the building to raise.
     */
    availableIn: (time: string) => `disponible dans ${time}`,
    never: (none: string) => `jamais : ${none}`,
    /** The matter is produced; the bill is above what the stock can hold, and a warehouse
     *  lifts the ceiling of all five. */
    overCap: (cap: number, resource: string, warehouse: string) =>
      `le stock s’arrête à ${num(cap)} ${resource} : ${warehouse} relève ce plafond`,
    neverOnDeposit: (none: string, deposit: string) => `jamais : ${none} de ${deposit}`,
    neverNote: (a: string) => `bâtissez ${a}, rien d’autre ne débloque cette amélioration`,
    /** Une seule entrée par région, en cours ou en file — le refus que le serveur oppose. */
    alreadyQueued: 'un chantier vise déjà ce bâtiment — annulez-le ou attendez son tour',
  },

  /**
   * **Le plateau personnel** (ADR 0028 §7) : un panneau à soi, sous la table au bureau, en tiroir
   * au téléphone. Toujours nommé en entier — « le plateau » seul désigne la table.
   */
  /** **Le tas au pied d'une exploitation** (ADR 0041, #548) : sur la carte, au plateau personnel,
   *  dans la fiche. Une exploitation de fondation verse seule ses premiers niveaux (ADR 0041 §3). */
  heap: {
    full: 'PLEIN · ARRÊTÉE',
    since: (span: string) => `depuis ${span}`,
    aloneAtOne: (perHour: number, resource: ResourceKey) =>
      `rapporte seule · ${perHour} ${fr.resources[resource]} / h`,
    aloneBeside: (perHour: number) => `+ ${perHour} / h seul`,
    seal: 'F',
    sealTitle: `Exploitation de fondation : ses niveaux versent seuls au stock jusqu’au niveau ${FOUNDATION_NATIONAL_LEVELS}`,
    title: (resource: ResourceKey, amount: number, cap: number) =>
      `Tas de ${fr.resources[resource]} au pied : ${amount} sur ${cap}`,
    board: {
      atFoot: 'au pied',
      atFootShort: 'tas',
      /** L'heure est celle de l'étape, pas de l'arrivée au stock : le mot le dit. */
      legEnds: (countdown: string) => `étape ${countdown}`,
      foundationOnly: 'fondation seule',
      fromArsenal: 'sort de l’arsenal',
      onTheRoad: 'En route',
      overflow: 'Débordent',
      noTour: 'aucune tournée',
      noOverflow: 'aucun tas plein',
      /** La ligne d'un stock dans le volet (#580), quand rien n'attend au pied. */
      noHeap: 'aucun tas',
      stoppedFor: (span: string) => `arrêtée ${span}`,
    },
  },

  personalBoard: {
    /** La tuile d'une exploitation levée (ADR 0041) : ce qu'elle rend ne vient pas seul. */
    tileHeaps: 'Hors fondation, s’entasse au pied : un camion la rapporte au stock.',
    /** La poignée de la barre debout (#579) : son geste, le titre restant son nom. */
    unfold: 'déplier',
    fold: 'replier',
    header: 'Plateau personnel',
    previous: 'précédentes',
    next: 'suivantes',
    /** Le débit d'une réserve sur la barre : cinq colonnes sur un téléphone, sans espaces. */
    rateShort: (perHour: number) => `${perHour >= 0 ? '+' : '−'}${tenths(Math.abs(perHour))}/h`,
    harvest: (hours: number) =>
      hours < 1
        ? 'Récolte depuis que vous avez quitté le plateau personnel'
        : `Récolte · ${num(hours)} h depuis que vous avez quitté le plateau personnel`,
    harvestNone: 'Rien n’est entré ni sorti depuis votre dernière visite.',
    harvestFirst: 'Ce qui entre se lira ici à votre prochaine visite.',
    /** La récolte pliée dans la bande : depuis quand, puis l'écart de chaque bac. */
    harvestSince: (hours: number) => (hours < 1 ? 'depuis peu' : `depuis ${num(hours)} h`),
    harvestReplay: 'revoir la récolte',
    harvestHeader: 'récolte',
    lost: (amount: number) => `${num(amount)} perdus : bac plein`,
    /** Ce que dit un bac plein à la pastille en trop, un instant. */
    spilled: 'perdu',
    delta: (amount: number) => `${amount > 0 ? '+' : '−'}${num(Math.abs(amount))}`,
    tilesNote: 'survolez une tuile, cliquez-la puis la carte',
    /** Au téléphone rien ne se survole : la tuile se touche, puis la carte. */
    tilesNotePhone: 'touchez la carte pour bâtir, sa pareille pour l’élever',
    /** Le feuillet d'une tuile refusée : sa fermeture. */
    refusalClose: 'fermer le refus',
    refusalOf: (name: string) => `refus : ${name}`,
    tileCount: (count: number) => `×${count}`,
    /** La réserve de l'Évacuation sur la tuile : la prochaine pose sort à ce niveau. */
    tileKept: (kept: number, stands: number) =>
      stands < kept ? `réserve ${kept} → niv.\u00a0${stands}` : `réserve niv.\u00a0${kept}`,
    /** **Le site sélectionné** (#163) : la bande montre ce qu'il forme. */
    siteCards: (building: string) => `Troupes que forme ${lowerFirst(building)}`,
    siteSheet: 'fiche du site',
    siteLeave: 'bâtiments',
    siteLeaveTitle: 'Revenir aux tuiles de bâtiments (Échap)',
    siteQueue: 'en formation',
    siteQueueEmpty: 'Rien en formation : choisissez une troupe à former.',
    /** Ce que dit la main au-dessus d'une cible. */
    raise: (building: string, level: number) => `Élever ${lowerFirst(building)} au niveau ${level}`,
    /** Un bâtiment qu'un niveau accélère dit ce que le suivant rend (ADR 0031). */
    raiseSped: (building: string, level: number) =>
      `Élever ${lowerFirst(building)} — ${fr.common.levelSpeed(level)}`,
    dropBack: 'Relâchée ici, elle rentre',
    formed: (role: string) => `${role} en file de formation`,
    raised: (building: string, level: number) => `${building} : niveau ${level} en file`,
    worksHeader: 'chantiers',
    /** Les onglets de l'étage des tuiles au téléphone (#590) : les colonnes du volet du bureau. */
    tabs: { works: 'chantiers', reserves: 'stocks', heaps: 'tas', lots: 'lots' },
    /** Ce que le QG rend aux chantiers, dit sous la file (ADR 0031). */
    hqSpeed: (line: string) => `QG ${line} sur chaque chantier`,
    /** **Le volet du bureau** (#580) : sous la file, ce que coûte un « annuler ». */
    refundNote: 'Un chantier en file s’annule et se rembourse ; commencé, il ne s’annule plus.',
    /** La fiche d’un chantier (#587) : ce qu’il ne forme pas encore, et son rang. */
    workSiteNothing: 'en chantier : rien ne s’y forme encore',
    workSiteHead: 'en cours',
    workSiteRank: (rank: number) => `${rank}ᵉ en file`,
    cancelWork: (work: string) => `Annuler ${work} : remboursé`,
    lotsHeader: 'arsenal · lots',
    noLots: 'aucun lot',
    noWorks: 'aucun chantier',
    /** Le chantier en tête, plié en une ligne : son nom, son lieu, ce qui lui reste, la file. */
    work: (name: string, level: number) => `${name} niv. ${level}`,
    workAt: (name: string, level: number, region: string) => `${name} niv. ${level} · ${region}`,
    workTail: (time: string, queued: number) =>
      ` · reste ${time}${queued > 0 ? ` · ${queued} en file` : ''}`,
    /** Le rang d'un chantier dans la file : « 1. Caserne niv. 2 ». */
    workRank: (rank: number, work: string) => `${rank}. ${work}`,
    /** Le volet coupe la région, jamais la durée : ce qui suit le lieu, seul. */
    runningTail: (time: string) => ` · reste ${time}`,
    frozenTail: (time: string) => ` · figé, reste ${time}`,
    queuedTail: (time: string) => ` · ${time}`,
    /** Une tuile dont la pareille est debout : elle l'élève, au prix de l'élévation. */
    raiseTo: (from: number, to: number) => `niv.\u00a0${from} → ${to}`,
    starvedChain: (building: string, resource: string) =>
      `${building} à sec de ${lowerFirst(resource)}`,
  },

  /** **Les cartes de recherche** (ADR 0028 §5) : dans l'arbre, sur le Centre de recherche. */
  research: {
    /** Les deux onglets de la fiche du Centre au téléphone (#587). */
    tabs: { post: 'poste', tree: 'arbre' },
    header: 'recherche',
    /** **La fenêtre de l'arbre** (#123, variante A « l'éventail ») : le Centre, ses postes en
     *  marge, l'arbre de haut en bas. */
    title: 'Centre de recherche',
    /** Au téléphone, la feuille n'a pas la place du titre entier (#607). */
    titlePhone: 'Recherche',
    subtitle: (place: string, level: number) =>
      `${place} · niveau ${level} · trois cartes d’avance`,
    noCenter: 'aucun Centre de recherche — sa tuile est sur le plateau personnel',
    captured:
      'un Centre pris à un autre ne cherche pas pour vous — la carte attend un Centre à vous',
    names: RESEARCH_NAMES,
    unlocks: RESEARCH_UNLOCKS,
    branches: { land: 'terre', sea: 'mer', air: 'air', industry: 'industrie' },
    /** La colonne des cartes qui ouvrent un slot, à part de l'industrie. */
    transmissions: 'transmissions',
    transmissionsShort: 'transm.',
    benchesHeader: 'le poste du centre',
    bench: 'poste 1',
    waitingRank: (rank: number) => `file · carte ${rank}`,
    inQueue: (rank: number) => `en file · carte ${rank}`,
    expectedEnd: (time: string) => `fin prévue ${time}`,
    remove: 'retirer',
    removeTitle: (card: string) => `Retirer ${card} de la file — remboursée en entier`,
    removed: (card: string) => `${card} retirée de la file, remboursée`,
    enqueue: 'mettre en file',
    benchFree: 'libre — posez une carte de l’arbre',
    benchNone: 'bâtissez un Centre de recherche pour l’ouvrir',
    benchMore: 'trois cartes au plus : celle qui court et deux qui attendent',
    levelHeader: 'ce que donne le niveau',
    hours: (hours: number) => `${num(hours)} h`,
    /** « 6 h 05 » : ce qui reste à une carte, à la minute. */
    time: (ms: number) => {
      const minutes = Math.max(0, Math.ceil(ms / 60_000));
      return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
    },
    running: (percent: number, time: string) => `en cours · ${percent} % · reste ${time}`,
    waiting: 'attend un Centre de recherche',
    waitingAt: (percent: number) => `${percent} % · attend un Centre de recherche`,
    /** Son Centre désactivé (ADR 0046 §8) : la carte reprend à son retour. */
    waitingBack: (percent: number, back: string) =>
      `${percent} % · Centre désactivé, reprend vers ${back}`,
    /** QG tombé (ADR 0048 §2) : la carte suivante attend qu'il soit relevé. */
    waitingRaise: (percent: number) => `${percent} % · attend la relève du QG`,
    left: (time: string) => `reste ${time}`,
    missing: (cards: string) => `il manque ${cards}`,
    inProgress: ' (en cours)',
    and: ' et ',
    counters: (cards: string) => `contre ${cards}`,
    counteredBy: (cards: string) => `son contre : ${cards}`,
    /** Un contre qu'on forme sans carte : `l'infanterie, au départ`. */
    atStart: (role: UnitRole) => `${fr.roles[role].one}, au départ`,
    done: 'acquise',
    search: 'chercher',
    searchTitle: (card: string, time: string) => `${card} — ${time}, payée à la pose`,
    started: (card: string) => `${card} posée sur le Centre de recherche`,
    legendDone: '— trait plein : après une carte acquise',
    legendAhead: '- - pointillé : après une carte à venir',
    legendHow: 'Une carte se paie à la pose, même en file ; elle avance en heures de jeu.',
    /** La ligne du mât du Centre de recherche, et celle de « en cours ». */
    onCenter: (card: string) => `recherche ${card}`,
  },

  economy: {
    constructionNone:
      'Aucun chantier. La file est illimitée et se paie à la mise en file — le niveau du QG raccourcit chaque chantier.',

    queueCancel: 'annuler',
    queueCancelTitle: 'annuler et rembourser intégralement',

    /** La condition d'un maillon manquant — jamais un texte en dur : elle sort de la règle de
     *  placement que le serveur refuse avec (`placementOf`). */
    condition: {
      foundation: 'pose de fondation offerte',
      locked: (card: ResearchCard | null) =>
        card === null
          ? 'posez d’abord votre quartier général'
          : `demande la recherche ${cardName(card)}`,
      /** Le plus proche des libres, depuis le QG (#239), à dix kilomètres près. */
      deposit: (
        deposits: ReadonlyArray<string>,
        nearest: { readonly place: string; readonly km: number } | null = null,
      ) =>
        `demande un gisement libre de ${deposits.join(' ou ')} sur votre sol ou dans vos rayons${
          nearest === null
            ? ''
            : ` — le plus proche : ${nearest.place}, ${Math.round(nearest.km / 10) * 10} km`
        }`,
    },

    /** The lot, in its four readings: awaiting an order, being sized, running, delivered. */
    lot: {
      keepsAvailable: (resource: string) =>
        `${startsWithVowel(resource) ? 'L’' : 'Le '}${resource} reste disponible pour les bâtiments et les troupes.`,
      commandsItself: 'se commande',
      line: 'ligne',
      activeLine: 'ligne active',
      /** `− 3 charbon / + 1 pétrole` : ce que la ligne prend pour un de ce qu'elle rend. */
      flow: (inputs: ReadonlyArray<{ resource: string; quantity: number }>, output: string) =>
        `${inputs.map(({ resource, quantity }) => `− ${quantity} ${resource}`).join(' ')} / + 1 ${output}`,
      order: 'commander un lot',
      launch: 'lancer le lot',
      empty: 'un lot de zéro ne se lance pas — tirez la réglette',
      cancel: 'annuler le lot',
      close: 'refermer',
      maxOf: (maximum: number, resource: string) => `max ${maximum} — le stock d’${resource}`,
      costs: 'coûte',
      costOf: (quantity: number, resource: string) => `${quantity} ${resource}`,
      duration: 'durée',
      ends: 'fin',
      coversNight: 'couvre la nuit',
      coversYes: 'oui, et au-delà',
      coversNo: (hours: string) => `non — ${hours} seulement`,
      coversNone: 'aucun lot',
      once: 'Une fois, exactement cette quantité. La chaîne s’arrête ensuite.',
      impossible: (resource: string) => `lot impossible : aucun ${resource} en réserve`,
      bottleneck: (a: string, resource: string) =>
        `Le goulot nommé : bâtissez ${a}, elle seule fait de l’${resource}.`,
      progress: (made: number, ordered: number, output: string) =>
        `${made} sur ${ordered} ${output}`,
      remaining: (time: string) => `reste ${time}`,
      remainingUnknown: 'à l’arrêt — la chaîne ne produit rien',
      endsAt: (time: string) => `fin ${time}`,
      cancelNote:
        'L’annulation ne rembourse rien parce que rien n’a été pris d’avance : la matière est consommée au fil des heures. Ce qui n’est pas converti reste en réserve.',
      delivered: (quantity: number, output: string) => `${quantity} ${output} livrées`,
      done: 'lot terminé',
      doneNote: (building: string, resource: string) =>
        `${building} se tait et rend l’${resource} au reste de la nation.`,
    },

    /** A listening post with no coal left, said on the piece with what mends it. */
    listeningSilent: 'muette — plus de charbon',
    listeningSilentFix:
      'Une mine sur du charbon, ou du charbon livré, la fera entendre de nouveau.',

    cappedByHq: 'plafonné par le QG',
    inRegion: (region: string) => `en ${region}`,
  },

  /**
   * **La fondation** — la dette du format, rendue visible. Le jeu répond toujours à « et
   * maintenant ? » sans tutoriel : la ligne se retire d'elle-même quand la fondation est
   * soldée, et ne revient jamais. Son en-tête est passé à `nextActions`, qui la porte
   * désormais ; ce qui reste ici est ce qu'on lit **dans** le dépli.
   */
  mobilization: {
    pick: 'Choisissez une clé, puis visez un lieu.',
    aim: 'visez un lieu',
    chooseRegion: (condition: string) => `Visez un lieu — ${condition}`,
    highlighted:
      'Le fantôme suit le pointeur et s’aimante sur un gisement libre ; cliquez pour poser.',
    cancel: 'annuler la sélection de clé',
    /** **Une dette de socle est un couple** : deux mines dues se liraient sinon comme deux fois
     *  la même ligne, alors que l'une ne s'acquitte que sur du fer et l'autre que sur du
     *  charbon. */
    onDeposit: (building: string, deposit: string) => `${building} — ${deposit}`,
    /** **La dette que le sol ne nomme pas** : le quartier général (décision 1b du 13/09). La
     *  ligne dit l'absence de condition plutôt qu'un gisement vide — c'est la liberté qui est
     *  l'information. */
    anywhereAtHome: (building: string) => `${building} — à poser sur votre sol`,
    /** Ce que la clé demande à une région — dit avant même qu'elle soit choisie, jamais après
     *  coup : rien d'affiché sans sa condition. */
    wants: {
      deposit: (deposits: ReadonlyArray<string>) => `gisement de ${deposits.join(' ou ')} requis`,
      home: 'n’importe où sur votre sol',
    },
  },

  /**
   * What a troop's strength is counted in — its hit points are read in men and machines
   * (ADR 0014), never in a percentage.
   */
  strengthUnits: {
    infantry: 'soldats',
    armor: 'chars',
    landTransport: 'camions',
    artillery: 'pièces',
    fighter: 'appareils',
    bomber: 'appareils',
    airTransport: 'appareils',
    escort: 'navires',
    cargo: 'navires',
    carrier: 'appareils embarqués',
  } satisfies Record<UnitRole, string>,

  /**
   * **Ce que Nation est devenue : une fiche de lecture.** Le recensement, le budget
   * d'emplacements et le quartier général sont partis dans Économie — le playtest a montré
   * trois fenêtres ouvertes en cascade pour suivre une seule pose, et le recensement sert une
   * décision qui se prend là-bas (`ordre-de-mobilisation-et-fenetre-economie.md` §2). Elle ne
   * gère plus rien ; elle se lit, et elle ne porte aucun bouton.
   */
  nationSheet: {
    kicker: 'fiche de nation',
    readOnly:
      'Fiche de lecture — rien ne s’y commande. Ce qui se pose et ce qui coule est dans le plateau personnel.',
    assetHeader: 'atout national',
    /**
     * The counterpart of the power, and it belongs beside it: the ADR 0015 gap is a design
     * decision, not an accident of the map, and today a player only discovers it by searching
     * his own ground in vain for a season.
     */
    gapHeader: 'manque national',
    gapNone: 'Aucun manque : les cinq gisements sont chez soi.',
    gap: (deposits: ReadonlyArray<string>) =>
      `Aucun gisement de ${andList(deposits)} sur son sol. Ce qui manque se prend ailleurs.`,
    armyHeader: 'armée',
    present: 'présente',
    inTransit: 'en transit',
    /**
     * **La liste des troupes a atterri ici** avec la mort du widget (décision Pierre, 30/08) :
     * la fiche disait déjà ce que l'armée pèse, il lui manquait de dire où elle est. Cliquer une
     * ligne recentre la carte — la fiche ne commande toujours rien, elle désigne.
     */
    standingHeader: 'où elle se tient',
    standingNone: 'Aucune troupe posée : tout est en route ou rien n’est formé.',
    /** **Le recensement** : le QG et ce qu'il porte, puis chaque bâtiment debout et ce qu'il fait. */
    censusHeader: 'recensement',
    hqLine: (level: number, maximum: number) =>
      `${fr.common.levelSpeed(level)} sur les chantiers · niveau maximal ${maximum}`,
    hqMissing: 'Aucun quartier général debout — rien d’autre ne peut se bâtir.',
    /** **Son QG tombé** (ADR 0048 §3) : l'heure de la relève, puis la pose offerte, ou le sol tenu. */
    hqRaiseAt: (hour: string, left: string) =>
      `Quartier général tombé — relève à ${hour}, dans ${left}. Rien d’autre ne se bâtit d’ici là.`,
    hqRaiseOpen:
      'Quartier général tombé — relevez-le sur une région libre de votre sol, sans frais : sa tuile, au plateau.',
    hqRaiseHomeHeld:
      'Quartier général tombé — tout votre sol est tenu : reprenez-en une région pour le relever.',
    listeningUnfigured: 'rayon de révélation non chiffré',
    listeningTemporary:
      'La station d’écoute est ici en attendant l’espionnage : un jalon inerte serait pire.',
    overflowing: 'débordé — bac plein',
    locate: (station: string) => `recentrer la carte sur ${station}`,
    restHeader: 'plage de repos déclarée',
    restNote:
      'Publique : vos adversaires la voient. Un mouvement qui arriverait pendant est immobilisé à la frontière jusqu’à sa fin.',
    restFrozen: 'Scellée au lancement — elle se déclarait au salon.',
    /**
     * **Une ligne, et seulement près du seuil** (`convex/constants.ts`,
     * `FOUNDER_ABSENCE_NOTICE_HOURS`). Elle ne nomme personne et ne dit aucune heure de
     * connexion : une durée d'absence et l'heure d'ouverture de la porte, parce que c'est une
     * règle publique et pas un relevé de présence.
     */
    founderHeader: 'commandement',
    founderAbsent: (since: string, at: string) =>
      `Le fondateur est absent depuis ${since} — la saison pourra être close par le doyen des belligérants à partir du ${at}.`,
    founderAbsentOpen: (since: string) =>
      `Le fondateur est absent depuis ${since} — la saison peut être close par le doyen des belligérants.`,
  },

  /**
   * **Le télégraphe, et pas « chat » ni « dépêches »** : le second mot appartient au journal, et
   * deux vocabulaires pour deux fils qu'on lit à trente centimètres l'un de l'autre est une
   * collision qu'on ne rattrape plus (`WWS/CONTEXT.md`).
   */
  telegraph: {
    header: 'télégraphe',
    channel: 'canal général',
    lobbyChannel: 'canal du salon — effacé au lancement',
    general: 'Général',
    privateChannel: (nickname: string) => `conversation privée avec ${nickname}`,
    empty: 'La ligne est muette — personne n’a encore télégraphié.',
    placeholder: 'télégraphier…',
    send: 'envoyer',
    /** Le décompte ne paraît qu'à l'approche de la borne : un compteur permanent transforme une
     *  conversation en formulaire. */
    remaining: (left: number) => `${left} caractère${plural(left, '', 's')}`,
    you: 'vous',
    today: 'aujourd’hui',
    yesterday: 'hier',
  },

  /** **La bande du front** (#405) : chaque phrase sonore s'y imprime, au-dessus du fil. */
  frontTape: {
    label: 'bande du front',
    empty: 'La bande est vierge : rien de relevé n’a changé.',
    replay: 'Réentendre',
    /** Le rejeu refusé dit pourquoi (ADR 0015) : un bouton muet passerait pour une panne. */
    soundOff: 'Son coupé — il se rallume dans les Réglages',
    silent: 'sans son',
    inbound: 'vers vous',
    nature: {
      column: 'colonne',
      fleet: 'flotte',
      aviation: 'aviation',
      combat: 'combat',
      capture: 'prise',
      construction: 'chantier fini',
      edition: 'édition',
    },
    step: { near: 'proche', mid: 'moyen', far: 'loin' },
  },

  /** Le bulletin des mises à jour : des feuilles imprimées, feuilletées dans un carrousel. */
  patchnotes: {
    label: 'Mises à jour',
    note: 'Le dernier bulletin sur le dessus de la liasse, les précédents sur la frise. Touchez-en un pour feuilleter.',
    empty: 'Aucun bulletin n’a encore paru. Le premier viendra avec la prochaine mise à jour.',
    unread: 'non lu',
    /** Le bouton des Réglages quand un bulletin attend : le point rouge ne se lit pas à l'oreille. */
    settingsUnread: (label: string) => `${label} · bulletin non lu`,
    close: 'fermer',
    position: (at: number, count: number) => `${at} / ${count}`,
    older: 'plus ancien',
    newer: 'plus récent',
    /** La limite écrite au bout de la liasse, à la place d'une flèche grisée. */
    firstLimit: 'Premier numéro, rien avant lui',
    lastLimit: 'Le dernier paru',
    keys: 'feuilleter',
    keysLoupe: 'un clic sur la feuille : la loupe',
    touchHint: 'glissez pour feuilleter · pincez pour lire',
    loupe: (zoom: number, coarse: boolean) =>
      `loupe ×${zoom.toFixed(1).replace('.', ',')} · ${coarse ? 'touchez deux fois' : 'un clic'} pour revenir`,
    /** « dimanche 1er novembre » : le jour du mois ordinal pour le premier, comme la presse. */
    dateLong: (date: string) => longDate(date, { weekday: 'long', day: 'numeric', month: 'long' }),
    dateShort: (date: string) => longDate(date, { day: 'numeric', month: 'short' }),
    dateDots: (date: string) => `${date.slice(8)}·${date.slice(5, 7)}`,
    month: (month: string) => longDate(`${month}-01`, { month: 'long' }),
  },
  settingsWindow: {
    header: 'réglages',
    scaleLabel: 'Échelle de l’interface',
    scaleNote: (min: number, max: number) =>
      `De ${min} à ${max} %, appliqué immédiatement. Sans réglage, elle suit la largeur de la fenêtre ; « défaut » y revient. Réglage propre à ce navigateur.`,
    reset: 'défaut',
    briefingLabel: 'Aide-mémoire du commandement',
    briefingNote: 'La feuille d’entrée en campagne — les commandes, le terrain, vos bureaux.',
    briefingReopen: 'relire',
    /** Quitter le plateau n'est ni se déconnecter ni rendre sa place : la note le dit, sans
     *  quoi le bouton se lirait comme un abandon à côté de « déposer les armes ». */
    homeLabel: 'Vos parties',
    homeNote: 'Quitter le plateau sans quitter la partie — elle vous attend à l’accueil.',
    home: 'retour à l’accueil',
    /**
     * **Quel bouton fait quoi est une préférence de joueur**, pas une règle du jeu (retour de la
     * partie du 11/09). La grammaire, elle, ne se règle pas : un bouton oriente, un bouton
     * déplace, un bouton agit — et la note le dit, sinon le bloc se lirait comme une permission
     * d'en désarmer un.
     */
    mouseLabel: 'La souris',
    mouseNote:
      'Trois métiers, trois boutons. Choisir un métier l’échange avec le bouton qui l’avait ; le clic gauche net sélectionne toujours, et espace + clic gauche déplace toujours.',
    mousePreset: { classic: 'classique', wheelActs: 'molette agit' },
    fingerLabel: 'Le doigt',
    fingerNote: 'Le doigt ne se règle pas. Une souris branchée garde son propre réglage.',
    motionLabel: 'Animations de la carte',
    motion: { auto: 'auto', full: 'actives', reduced: 'réduites', off: 'coupées' },
    motionNote:
      'Auto suit le réglage du système. Coupées, les fils ne coulent plus et la carte se redessine au plus juste : le mode batterie.',
    dayCycleLabel: 'Cycle jour et nuit',
    dayCycle: { twoHours: 'deux heures', hour: 'une heure', real: 'réel' },
    dayCycleNote:
      'Une journée entière en deux heures ou en une, pour voir passer le jour et la nuit. Réel : la nuit suit le vrai soleil.',
    contourLabel: 'Contours',
    contour: { thin: 'fins', thick: 'épais' },
    contourNote:
      'Le trait en tirets de chaque territoire connu, à l’encre de sa nation. Le vôtre reste le plus épais.',
    pieceScaleLabel: 'Taille des pièces',
    pieceScaleNote:
      'Troupes et bâtiments ensemble, à leur taille réelle à 100 % : un char tient dans sa remise. Plus grandes, elles restent figurines de plus loin.',
    pieceScalePercent: (value: number) => `${value} %`,
    soundLabel: 'Son',
    sound: { full: 'plein', reduced: 'réduit', off: 'coupé' },
    soundNote:
      'Le front, la table et le tic-tac des messages. Réduit, le front ne dit plus que le tic du télégraphe. Muet quand l’onglet est masqué.',
    /** **Le seul pouvoir de fondateur du plateau.** Une saison sans horloge n'a pas d'autre fin,
     *  et la note dit ce qui reste après — sinon « clore » se lit comme « supprimer ». Il passe
     *  au doyen quand le fondateur ne revient plus (`seasons.conclude`), sans que le titre
     *  bouge : le bouton apparaît, il n'est jamais grisé (ADR 0015). */
    concludeLabel: 'Clore la saison',
    concludeNote:
      'La saison passe en lecture : plus aucun ordre, le plateau et le journal restent lisibles.',
    conclude: 'clore la saison',
    concludeConfirm: 'confirmer — plus aucun ordre',
    concludeWarning:
      'la saison s’arrête pour tous les joueurs, sans vainqueur désigné. Il n’y a pas de retour.',
    /** **La capitulation, rangée à côté de la clôture** : même famille de geste, même double
     *  clic. La note dit ce qui survit, parce que « défaite » se lit comme « disparition » et
     *  que ce n'en est pas une — les positions tiennent, elles ne bougent plus. */
    surrenderLabel: 'Déposer les armes',
    surrenderNote:
      'Vous cessez de commander et vous observez la saison. Vos positions tiennent et se défendent, vos avant-postes gardent votre encre, et le télégraphe vous reste ouvert.',
    surrender: 'déposer les armes',
    surrenderConfirm: 'confirmer — plus aucun ordre',
    surrenderWarning:
      'irréversible. Si vous avez fondé la partie, le commandement passe au plus ancien joueur encore debout.',
    /** L'état, une fois le geste fait : le bouton a disparu, il ne reste qu'à le constater. */
    surrendered: 'Armes déposées — vous observez cette saison.',
    /**
     * **Les alarmes sortent de l'écran** (notif-1a, notif-6). Deux niveaux : la case de **cet
     * appareil** (l'abonnement), puis une case par genre, valable pour le **compte**. Chaque
     * cas où la case ne peut pas s'activer a sa phrase — jamais une case morte (ADR 0015).
     */
    notifications: {
      header: 'Notifications',
      deviceLabel: 'Recevoir les notifications sur cet appareil',
      deviceNote:
        'Les alarmes de la saison, sur ce téléphone ou cet ordinateur. Rien ne sonne pendant votre fenêtre de repos.',
      unsupported: 'Ce navigateur ne sait pas recevoir de notifications.',
      needsInstall:
        'Sur iPhone, ajoutez d’abord La Manchette à l’écran d’accueil, puis ouvrez-la depuis l’icône.',
      denied:
        'Les notifications sont bloquées pour ce site : rétablissez-les dans les réglages du navigateur.',
      unconfigured: 'Le serveur n’a pas encore de quoi envoyer des notifications.',
      failed: 'L’opération a échoué. Réessayez dans un instant.',
      typesLabel: 'Ce qui sonne',
      typesNote: 'Valable pour tous vos appareils, même celui-ci tant qu’il n’est pas abonné.',
      types: {
        attack: 'Attaque subie',
        outpost: 'Avant-poste désactivé ou détruit',
        sighting: 'Colonne relevée sur votre territoire',
        dryFire: 'Tir à sec',
        season: 'La saison (lancement et fin)',
        telegraph: 'Télégraphe',
        yourMove: 'À vous (colonne arrivée)',
      },
      typeNotes: {
        telegraph: 'Une fois par heure au plus.',
        yourMove: 'Une fois par heure au plus.',
      },
      test: 'envoyer une dépêche d’essai',
      testNote: 'Une dépêche part vers vos appareils abonnés : c’est la preuve que tout marche.',
    },
  },

  /**
   * **Une feuille, jamais un pas-à-pas.** L'ordre de mobilisation dit quoi faire ; personne ne
   * disait comment tenir la carte. Ce mode d'emploi ne pointe rien du doigt, ne fléche rien et
   * n'attend aucune étape : la doctrine « sans tutoriel » tient. Chaque phrase décrit ce que le
   * code fait vraiment — ce qui n'existe pas n'y figure pas.
   *
   * **Les rayons sont des paramètres, jamais des chiffres écrits ici.** Une notice qui
   * recopie 60 et 400 est vraie le jour où on l'écrit et fausse le jour où l'équilibrage bouge —
   * et c'est la seule feuille du jeu qu'un joueur lit en croyant apprendre la règle. Ils sortent
   * de `convex/constants.ts`, comme partout ailleurs dans cette table.
   */
  briefing: {
    kicker: 'entrée en campagne',
    header: 'aide-mémoire du commandement',
    subtitle: 'Notice à l’usage de l’officier nouvellement affecté',
    /**
     * **La notice suit la main et l'écran** : les gestes de la souris ou ceux du doigt, les
     * bureaux du rail ou ceux du téléphone (refonte mobile — le « ? » du coin de carte n'existe
     * plus sous le seuil, ses gestes vivent ici). Le terrain, lui, est le même partout.
     */
    columns: (
      scoutRadiusKm: number,
      contactRadiusKm: number,
      outpostReachKm: number,
      hand: { readonly finger: boolean; readonly phone: boolean; readonly mapping: MouseMapping },
      blitz = false,
    ) => {
      const act = hand.finger
        ? 'toucher net'
        : fr.mapUi.mouse.click[buttonOfRole(hand.mapping, 'act')];
      const regions = blitz
        ? 'Les régions n’apparaissent qu’au zoom rapproché : c’est là qu’on désigne un sol.'
        : 'Les régions n’apparaissent qu’au zoom rapproché : c’est là qu’on bâtit et qu’on désigne un sol.';
      return [
        hand.finger
          ? {
              title: 'La carte et le doigt',
              lines: [
                'Toucher net : ouvrir la rose et lire ce qui est touché. Un doigt glissé déplace la carte ; deux doigts pincent pour zoomer et tournent pour orienter.',
                'La rose des vents propose ce que ce point accepte, et rien d’autre.',
                'Touchez une de vos piles pour la lever, ou tenez-la appuyée pour la porter. Touchez la carte pour viser : l’étiquette dit l’ordre, « Envoyer » le donne, « Annuler » le retire — la pièce reste en main. Touchez la pile pour la reposer.',
                regions,
              ],
            }
          : {
              title: 'La carte et la souris',
              lines: [
                `Orienter et incliner la vue : ${fr.mapUi.mouse.drag[buttonOfRole(hand.mapping, 'orient')]}. Sélectionner le pays visé : clic gauche net.`,
                `Zoomer : molette. Déplacer la carte : ${fr.mapUi.mouse.drag[buttonOfRole(hand.mapping, 'pan')]}, ou espace maintenu avec le clic gauche.`,
                `La rose des vents : ${act} sur un point. Elle propose ce que ce point accepte, et rien d’autre.`,
                `Une de vos piles : glissez-la et lâchez-la — l’ordre part au lâcher, la pastille sous le pointeur dit lequel (Tab ou 1, 2, 3 pour en changer). Appui long sur une escouade : une seule troupe. Lâchée sur un transport, elle embarque ; l’étiquette d’un transport chargé fait descendre. Échap ou ${fr.mapUi.mouse.button.right} annule, pièce levée comprise. ${fr.mapUi.mouse.click.left} la lève aussi, un second la pose.`,
                'Ces trois métiers — orienter, déplacer, agir — se permutent sur les trois boutons dans les Réglages.',
                regions,
                'Le « ? » en bas à droite rouvre les commandes à tout moment.',
              ],
            },
        {
          title: 'Lire le terrain',
          lines: [
            ...(blitz
              ? []
              : [
                  'Les gisements ne sont le secret de personne : la géologie de 1940 est fixe. La carte les montre sur les terres où vous pouvez bâtir.',
                ]),
            blitz
              ? 'Vous voyez ce que vous tenez. Le reste dort dans le brouillard — ni bâtiments adverses, ni colonnes au-delà de votre portée.'
              : 'Vous voyez ce que vous tenez. Le reste dort dans le brouillard — ni bâtiments, ni avant-postes adverses.',
            `Une troupe posée observe : elle relève les mouvements qui passent à moins de ${scoutRadiusKm} km. Un fil, un cap, une heure estimée — jamais le type, jamais la nation.`,
            `Une pile à vous porte deux cercles : le trait plein est ce qu’elle touche — ${contactRadiusKm} km, la portée de contact ; le tireté est ce qu’elle voit.`,
            ...(blitz
              ? []
              : [
                  `Un avant-poste ouvre ${outpostReachKm} km autour de son point : on y bâtit comme chez soi. Un raid le désactive ; seule l’infanterie le capture.`,
                  'Un avant-poste se monte, jusqu’au niveau 3 : son panneau porte l’élévation — le rayon suivant, payé dans la file de chantier.',
                  `${upperFirst(act)} sur un avant-poste à vous : l’élever ou le démanteler. Tout avant-poste debout guette à mi-rayon, et deux points dont les rayons se touchent sont en liaison : vos colonnes y vont plus vite. Le démantèlement emporte le sol qu’il colore et les bâtiments qu’il ancre.`,
                ]),
          ],
        },
        hand.phone
          ? {
              title: 'Vos bureaux',
              lines: [
                `Dans le coin bas droit, le rapporteur : ${blitz ? '' : 'chantiers, '}journal, « à faire », ${blitz ? '' : 'presse, '}télégraphe, réglages. Une entrée ouverte se referme d’un second toucher.`,
                `Le drapeau de la réglette ouvre le dossier de la nation : sa fiche, l’abaque de tir, ${blitz ? '' : 'les calques de la carte, '}les réglages, et cette feuille.`,
                '« En cours », sous la réglette : chaque compte à rebours, du plus proche au plus lointain. Un toucher y recentre la carte.',
                blitz
                  ? '« À faire » : tout ce qui attend un ordre.'
                  : '« À faire » : vos poses offertes et tout ce qui attend un ordre.',
              ],
            }
          : {
              title: 'Vos bureaux',
              lines: [
                ...(blitz
                  ? []
                  : [
                      'Le plateau personnel, en bas : tout ce qui se pose et tout ce qui coule — chantier, filière, projection.',
                    ]),
                `« À faire maintenant », au carré « N à faire » en tête de la colonne de gauche : tout ce qui attend un ordre${blitz ? '' : ', l’ordre de mobilisation en tête'} — chaque ligne recentre la carte. Vos troupes se lèvent sur la carte, et leur liste complète est dans la fenêtre Nation.`,
                'Journal, dans l’en-tête : tout ce qui s’est passé depuis votre dernier passage.',
                'Télégraphe, dans l’en-tête : le canal général de la saison — tout le monde y lit tout le monde.',
              ],
            },
      ];
    },
    foot: 'Cette feuille se relit depuis les Réglages.',
    dismiss: 'compris',
    dismissTitle: 'fermer l’aide-mémoire',
  },

  window: {
    resize: 'redimensionner',
  },

  panel: {
    expand: 'déplier',
    collapse: 'réduire',
  },

  selectedCountry: {
    enemyTitle: 'Nation adverse',
    neutralTitle: 'Pays neutre',
    /**
     * **Son propre pays n'est pas neutre** (trouvaille du 01/09). Le panneau titrait « Pays
     * neutre » sur la France d'un joueur français : la carte de la rose sait le dire depuis
     * toujours (`compass.myTerritory`), le panneau de terre ne le savait pas. Deux clés parce
     * que ce sont deux emplacements — un titre de panneau et l'intitulé d'une cible — et qu'un
     * jour l'un des deux se reformulera sans l'autre.
     */
    myTitle: 'Mon territoire',
    marker: 'sélection',
    hoverMarker: 'survol',
    restWindow: 'plage de repos',
    asset: 'atout',
    /**
     * **Deux questions, deux lignes** (correctif du 31/08). « Avant-poste » répond de *ce
     * pays-ci* — ai-je un point planté dedans — et c'est juste ; c'est l'étiquette qui mentait
     * par omission, puisque la carte peignait une région tenue depuis un point d'à côté sans
     * qu'aucune ligne ne le dise. « Tenue par » répond de *la région survolée*, et rien d'autre.
     */
    outpost: 'avant-poste',
    enemyOwner: 'adverse',
    garrison: 'garnison',
    heldBy: 'tenue par',
    moreDetails: 'détails',
    /**
     * **Le tenant tel qu'on l'a vu, et la date en clair** (ADR 0020 §5). La date ne dit pas
     * l'ancienneté — le délavage de la teinte la porte déjà, en permanence — elle dit *quand*,
     * ce qu'aucune nuance de couleur ne saura jamais dire. Une région à jour n'en a pas : son
     * nom franc est l'annonce.
     */
    heldBySurveyed: (holder: string, date: string) => `${holder} — relevé du ${date}`,
    /**
     * **Le souvenir d'une couleur, et l'heure de son retour** (ADR 0020 §7). La région n'est pas
     * tenue — elle ne compte ni au classement ni à la production — donc la ligne ne dit pas
     * « tenue par » : elle dit la suspension, et elle ne paraît que chez le propriétaire du point
     * hors service (ADR 0005).
     */
    suspended: 'zone suspendue',
    suspendedUntil: (time: string) => `suspendue jusqu’à ${time}`,
  },

  /**
   * **La barrette du haut de la carte** (#721, bureau) : chercher un lieu au clavier, lire le sol
   * sous le curseur, l'échelle et ce qu'elle vaut à pied.
   */
  placeStrip: {
    search: 'Chercher un lieu',
    searchKey: '/',
    results: 'lieux trouvés',
    none: 'aucun lieu de ce nom',
    kinds: { city: 'ville', region: 'région' },
    underCursor: 'sous le curseur',
    heldBy: (nation: string) => `tenue par ${nation}`,
    scale: (km: number) => `${km.toLocaleString('fr-FR')} km`,
    onFoot: (span: string) => `${span} à pied`,
  },

  mapUi: {
    /** Le bouton qui ramène la carte chez soi, sous le seuil (refonte mobile, 1a). */
    recenter: 'recentrer sur le quartier général',
    recenterTitle: 'recentrer sur le quartier général (H)',
    /**
     * **Aucune phrase de la carte ne nomme un bouton en dur** : quel bouton oriente, déplace ou
     * agit est une préférence (`mouseMapping`), et une notice qui répondrait « clic droit » à un
     * joueur qui a mis la rose sur la molette mentirait dès son premier regard.
     */
    mouse: {
      drag: {
        left: 'clic gauche glissé',
        middle: 'molette enfoncée',
        right: 'clic droit glissé',
      },
      click: { left: 'clic gauche net', middle: 'clic molette net', right: 'clic droit net' },
      button: { left: 'bouton gauche', middle: 'bouton du milieu', right: 'bouton droit' },
      role: { orient: 'orienter', pan: 'déplacer', act: 'agir (la rose)' },
    },
    gestureHint: (mapping: MouseMapping) => ({
      orient: `${fr.mapUi.mouse.drag[buttonOfRole(mapping, 'orient')]} : orienter `,
      separator: '·',
      pan: ` ${fr.mapUi.mouse.drag[buttonOfRole(mapping, 'pan')]} ou espace : déplacer`,
      lift: ` glisser une pile, ou ${fr.mapUi.mouse.click.left} puis ${fr.mapUi.mouse.click.left} : l’ordre part à la pose`,
    }),
    controlsLabel: 'carte des commandes',
    controlsHeader: 'commandes de la carte',
    controlsClose: 'fermer',
    gestures: (mapping: MouseMapping) => [
      {
        gesture: fr.mapUi.mouse.drag[buttonOfRole(mapping, 'orient')],
        effect: 'orienter et incliner la caméra',
      },
      { gesture: 'clic gauche net', effect: 'sélectionner l’entité visée' },
      {
        gesture: `${fr.mapUi.mouse.click.left} sur une pile`,
        effect: 'la lever ; le suivant, sur la carte, la pose',
      },
      {
        gesture: 'glisser une pile',
        effect: 'la porter ; la lâcher la pose — sur un transport, elle embarque',
      },
      { gesture: 'échap, ou tout autre clic net', effect: 'reposer la pièce en main' },
      {
        gesture: fr.mapUi.mouse.drag[buttonOfRole(mapping, 'pan')],
        effect: 'déplacer la carte',
      },
      { gesture: 'espace + clic gauche', effect: 'déplacer la carte' },
      {
        gesture: fr.mapUi.mouse.click[buttonOfRole(mapping, 'act')],
        effect: 'ouvrir la rose des vents',
      },
      { gesture: 'molette', effect: 'zoomer' },
      { gesture: 'maj + glisser', effect: 'entourer plusieurs piles (Mondiale)' },
      { gesture: 'maj + clic', effect: 'ajouter ou retirer une pile de la sélection' },
      { gesture: 'g · u', effect: 'former une escouade · la dissoudre' },
    ],
    /** **Le doigt ne lit pas le mappage** (décision mobile-1c) : trois lignes, toujours les mêmes. */
    fingerGestures: [
      { gesture: 'toucher net', effect: 'ouvrir la rose et lire ce qui est touché' },
      { gesture: 'toucher une pile', effect: 'la lever ; toucher la carte la pose' },
      { gesture: 'appui long sur une pile', effect: 'la porter du doigt ; la lâcher la pose' },
      { gesture: 'appui long sur la carte', effect: 'choisir plusieurs piles, puis les toucher' },
      { gesture: 'un doigt glissé', effect: 'déplacer la carte' },
      { gesture: 'deux doigts', effect: 'pincer pour zoomer, tourner pour orienter' },
    ],
    routeScale: 'échelle du trajet',
    dock: 'quai',
  },

  /** **La pastille sous la pièce portée** (POC « Manipuler les pions », 16/10) : ce que le lâcher
   *  ferait, et comment changer d'ordre quand la cible en accepte plusieurs. */
  /** **L'étiquette d'un transport chargé** (POC « Manipuler les pions », 16/10). */
  cargo: {
    seats: (used: number, seats: number) => `${used}/${seats}`,
    aboard: (count: number) => `${count} à bord`,
    loaded: 'chargé',
    pull: (role: string) => `${role} — tirer ou cliquer pour débarquer`,
    all: 'tout débarquer',
    release: 'débarquer',
  },
  /** **Plusieurs piles prises ensemble** (#130) : la barre au-dessus d'elles, et ce que leur
   *  lâcher dit. */
  selection: {
    piles: (count: number) => `${count} pile${plural(count, '', 's')}`,
    troops: (count: number) => `${count} troupe${plural(count, '', 's')}`,
    cost: (count: number, free: number) =>
      `${count} slot${plural(count, '', 's')} · ${free} libre${plural(free, '', 's')}`,
    slots: (count: number, free: number) =>
      `${count} mouvements pour ${free} slot${plural(free, '', 's')} libre${plural(free, '', 's')}`,
    partRefused: (unable: number, count: number, why: string | null) =>
      `${unable} pile${plural(unable, '', 's')} sur ${count} ne ${unable > 1 ? 'peuvent' : 'peut'} pas y aller${why === null ? '' : ` : ${why}`}`,
    form: 'Former une escouade',
    disband: 'Dissoudre',
    clear: 'Désélectionner',
    done: 'Terminer',
    /** Au doigt, après l'appui long sur le plateau : les touchers ajoutent. */
    picking: 'touchez vos piles, puis la carte pour viser',
    noSquadHere: 'aucune de ces piles ne se tient sur le plateau',
    reread: 'la sélection a changé sous la main — reprenez-la et lâchez-la de nouveau',
    atLeastTwo: 'choisissez au moins deux piles — Maj + clic, ou le lasso (Maj + glisser)',
    atLeastTwoTouch: 'touchez au moins deux piles',
    label: 'Sélection',
  },
  /** **La Doctrine du porte-avions** (ADR 0039 §4, maquette A « la reprise ») : la fiche, les
   *  marques du fil et la pastille de la flotte reprise en mer. */
  course: {
    eyebrow: 'Doctrine du porte-avions',
    verb: 'Changer de cap',
    free: (until: string) => `cap libre jusqu’à ${until} · une fois`,
    grab: 'saisissez-la pour changer de cap',
    changed: (at: string) => `cap changé à ${at} · c’était l’unique fois`,
    halfway: (at: string) => `mi-parcours · ${at}`,
    elbow: (at: string) => `cap changé · ${at}`,
    paid: (steps: number) => `${steps} déjà payé${steps > 1 ? 's' : ''}`,
    surplus: (steps: number, resource: string) => `+${steps} ${resource}`,
    within: (steps: number) => `plein : ${steps} /`,
    keys: 'relâcher : nouveau cap, même slot · une seule fois · Échap annule',
    keysTouch: 'lever le doigt : nouveau cap, même slot · une seule fois',
    refused: 'relâcher : la flotte reste sur son cap · Échap',
    refusedTouch: 'lever le doigt : la flotte reste sur son cap',
    sent: 'Nouveau cap',
  },
  /** **La Guerre éclair** (ADR 0039 §6, maquette A « Maj ») : la pastille, la languette, le fil. */
  blitzkrieg: {
    eyebrow: 'Guerre éclair',
    secondEyebrow: 'Guerre éclair · seconde cible',
    offer: 'Maj en lâchant : une seconde cible',
    offerTouch: '« puis » : une seconde cible',
    armedVerb: 'Attaquer, puis…',
    armedDetail: (first: string, span: string) =>
      `lâchez : la première jambe se pose sur ${first} · ${span}`,
    armedKeys: (first: string) => `relâchez Maj avant de lâcher : ${first} seule`,
    armedKeysTouch: (first: string) => `levez le pouce de « puis » : ${first} seule`,
    /** Maj sur un ordre qui n'enchaîne pas : l'ordre reste offert, l'atout dit pourquoi. */
    refusedKey: (reason: string) => `Maj : ${reason}`,
    refusedKeyTouch: (reason: string) => `« puis » : ${reason}`,
    secondVerb: (then: string) => `Puis ${then}`,
    secondDetail: (span: string, first: string) => `+${span} après terrain tenu à ${first}`,
    /** Défaite à la première (décision du 05/11) : la seconde tombe, les survivants rentrent. */
    secondLost: (then: string) => `terrain perdu : ${then} tombe, les survivants rentrent`,
    secondKeys: (first: string) => `relâcher : deux cibles, un slot · Échap : ${first} seule`,
    secondKeysTouch: 'lever le doigt : deux cibles, un slot',
    fuelReread: (first: string) => `plein relu à ${first}`,
    secondRefusedKeys: (first: string) =>
      `relâcher : rien ne part, la colonne revient · Échap : ${first} seule`,
    secondRefusedKeysTouch: 'lever le doigt : rien ne part',
    tab: 'puis ▸',
    tabIdle: 'tenir : 2ᵉ cible',
    tabHeld: 'tenu : 2ᵉ cible',
    /** Sur la fiche du mouvement et sur son fil. */
    then: (then: string) => `puis ${then}, si terrain tenu`,
    oneSlot: 'un slot pour les deux',
    gate: '◆ si terrain tenu',
    /** Sur la pièce restée : ce que la dépêche a dit. */
    stood: (first: string, reason: string) => `reste à ${first} — ${reason}`,
    reread: (hour: string) => `relu à ${hour}, au départ de la seconde jambe · slot rendu`,
    /** Le bandeau d'envoi : la première cible, puis la seconde. */
    sent: (first: string, then: string) => `${first}, puis ${then}`,
    /** Lâchée sur ce qui n'est pas un ordre : embarquer, sa pile, une garnison. */
    notAnOrder: 'la seconde cible est une attaque : lâchez sur une cible',
  },
  drop: {
    choice: (index: number, count: number, next: string) => `${index}/${count} · Tab : ${next}`,
    release: 'relâcher pour ordonner · Échap annule',
    refused: 'relâcher : la pièce revient · Échap',
    /** Au doigt, ni Tab ni Échap : plusieurs ordres, la feuille les propose une fois visé. */
    choiceTouch: (count: number) => `${count} ordres au choix`,
    releaseTouch: 'lever le doigt pour viser · « Envoyer » ordonne · sur la pièce, rien ne part',
    releaseChoiceTouch:
      'lever le doigt pour viser : l’ordre se choisit ensuite · sur la pièce, rien ne part',
    /** Sans rose sous le doigt (écran large), le verbe affiché est celui qui part. */
    releaseDirectTouch: 'lever le doigt : l’ordre affiché part · sur la pièce, rien ne part',
    refusedTouch: 'lever le doigt : la pièce revient · sur la pièce, rien ne part',
    still: 'relâcher · rien ne change',
    putBack: 'Reposer',
    putBackDetail: 'rien ne bouge',
    boardRefused: 'Embarquement impossible',
    /** The chip's verbs, in the infinitive as in the prototype. */
    verbs: {
      attack: 'Attaquer',
      raid: 'Lancer le raid',
      form: 'Former une escouade',
      join: 'Rejoindre l’escouade',
      board: 'Embarquer',
      deliver: 'Livrer',
      lendLease: 'Livrer en Prêt-bail',
      airdrop: 'Larguer',
      patrol: 'Tenir la ronde',
      sea: 'Marcher',
      inland: 'Faire route',
      air: 'Voler',
    },
    pieces: (count: number) => `${count} pièces ensemble`,
    strike: 'vous frappez en premier',
  },
  compass: {
    marchConsequence: (type: string) => `Trace l’arc réel et propose l’envoi : ${type}.`,
    aiming: (count: number) => `visée armée · ${count} troupe${plural(count, '', 's')}`,
    slotsCost: (free: number) => `1 slot · ${free} libre${plural(free, '', 's')}`,
    neutralHeld: 'pays neutre · avant-poste tenu',
    neutralFree: 'pays neutre · sans avant-poste',
    openWater: 'haute mer',
    lake: 'lac',
    myTerritory: 'mon territoire',
    enemyNation: 'nation adverse',
    outpostAt: (name: string) => `avant-poste · ${name}`,
    myForce: (count: number) => `ma force · ${count} unité${plural(count, '', 's')}`,
    fallbackOutpost: 'avant-poste',
    fallbackForce: 'force',
    enemyColumn: 'colonne ennemie',
    /** **Livrer** (ADR 0028 §4) : le transport décharge et rentre seul. */
    deliver: 'livrer',
    deliverConsequence:
      'Décharge au dépôt ce qui y tient, garde le reste à bord, puis rentre seul.',
    /** **Larguer** (ADR 0028 §4) : l'avion ne se pose pas, et paie le plein de l'aller-retour. */
    airdrop: 'larguer',
    airdropOutpostConsequence:
      'Largue un paquet sous parachute sur le dépôt, sans se poser : ce qui ne tient pas reste à bord. Paie le plein de l’aller-retour, puis rentre seul.',
    airdropSquadConsequence:
      'Largue un paquet sous parachute : l’escouade reprend ses coups et son plein, dans la limite de ce que chaque troupe porte. Le reste reste à bord. Paie le plein de l’aller-retour, puis rentre seul.',
    /** **La ronde** (#376) : la troupe tourne sur la liaison, avec une halte à chaque bout. */
    liaison: 'liaison tracée',
    liaisonName: (a: string, b: string) => `${a} – ${b}`,
    patrol: 'tenir la ronde',
    patrolConsequence:
      'Part sur-le-champ vers l’autre bout, fait halte une heure en garnison à chaque bout, et garde son slot.',
    lendLease: 'livrer en Prêt-bail',
    lendLeaseConsequence:
      'Décharge au dépôt de l’autre ce qui y tient, puis rentre seul avec le reste. Plein, démantelé ou désactivé, son dépôt ne se lit qu’à l’arrivée, et le receveur apprend qui a livré.',
    /** **Bombarder** (B20) : le tir part sur-le-champ, et rien ne revient. */
    bombard: 'bombarder',
    bombardConsequence: (km: number) =>
      `Tir indirect à ${km} km, sur-le-champ : la cible ne peut pas répondre. Puis la pièce recharge.`,
    /** La fondation a quitté la fenêtre de garnison pour le clic droit (décision du 29/08) :
     *  c'est un ordre donné à une troupe sur la carte, pas une ligne d'un formulaire. */
    found: 'Fonder un avant-poste',
    /** Le chantier plutôt que le point : ce que le clic ouvre est une fenêtre où rien ne tient
     *  encore, et où la garnison est ce qui la tient (révision du 15/09 de l'ADR 0020 §10). */
    foundConsequence:
      'Ouvre un chantier d’avant-poste ici : la colonne y devient garnison et le tient. Elle part ou elle tombe, le chantier est perdu — rien n’est remboursé.',
    /** La branche de la visée sur un mât à soi (décisions 64b, 69a) : une marche qui finit dans
     *  le bâtiment plutôt qu'en campagne devant lui. En minuscules comme les autres marches. */
    garrison: 'entrer en garnison',
    /** **Rejoindre une autre de mes piles** (15/10) : une marche jusqu'à son point exact. */
    join: 'rejoindre',
    joinConsequence:
      'Marche jusqu’à cette pile et s’y pose à son point exact : les deux n’en font plus qu’une.',
    /** **En Blitz, pas de groupe d'unités de combat** (règle de Pierre, 15/10). */
    noSquad: 'pas de groupe d’unités de combat — seul un transport en porte d’autres',
    boardOnto: (transport: string) => `embarquer · ${transport}`,
    boardNow: 'immédiat · sans slot',
    boardOnArrival: 'Marche jusqu’au transport et monte à bord en arrivant, s’il y est encore.',
    boardPlaces: (used: number, capacity: number) =>
      `À bord ensuite : ${used} place${plural(used, '', 's')} sur ${capacity}.`,
    /** « Cargo ×2 · porte-avions » : ce qui emporte, jamais l'abréviation de la pile. */
    transports: (roles: ReadonlyArray<UnitRole>) =>
      [...new Set(roles)]
        .map((role) => {
          const count = roles.filter((other) => other === role).length;
          return count > 1 ? `${roleLabel(role, 1)} ×${count}` : roleLabel(role, 1);
        })
        .join(' · ')
        .replace(/^./, (first) => first.toUpperCase()),
    region: (country: string) => `région · ${country}`,
    /**
     * **La cible est l'instance, et sa qualification décisionnelle est son niveau** (tranché le
     * 01/09) — calqué sur « région · France » : la sorte, puis ce qui la qualifie. La région, elle,
     * se lit déjà sur la carte sous le réticule, et la redire ici prendrait la place du niveau.
     */
    building: (level: number) => `bâtiment · niveau ${level}`,
    /** La facture de l'élévation, matière par matière : le dû, puis ce qu'il en reste en
     *  réserve. Le stock à côté du prix est ce qui transforme un chiffre en décision. */
    upgradeBill: (resource: string, needed: number, held: number) =>
      `${resource} ${needed} / ${held}`,
    /** **Un seul ordre, deux mots** (S8) : ce que le verbe change est ce que l'expédition
     *  rapporte — un entrepôt rend du butin, un producteur ne rend que son arrêt. En minuscules
     *  comme les marches, parce que c'en est une. */
    plunder: 'piller',
    sabotage: 'saboter',
    plunderConsequence: (verb: string, spared?: number) =>
      `Trace l’arc réel et propose l’envoi : ${verb}. La colonne tient le site, puis rentre.` +
      (spared === undefined ? '' : ` ${sparedAtDakarWords(spared)}, seul le surplus se prend.`),
    /** **Frapper** (ADR 0046) : un cran de moins au bâtiment si un bombardier passe la garnison. */
    strike: 'frapper',
    strikeConsequence:
      'Trace l’arc réel et propose l’envoi : frapper. La garnison tire la première ; si un bombardier tient, le bâtiment perd un cran, puis la colonne rentre.',
    installation: 'installation relevée',
    /** **Capturer** (14/10) : la durée à la force de la pile, lue sur la fonction que le serveur date. */
    capture: 'capturer',
    captureConsequence: (duration: string, hq: 'mondiale' | 'blitz' | null = null) =>
      hq === 'blitz'
        ? `L’infanterie tient le QG ${duration} à sa force d’aujourd’hui : s’il tombe, son joueur est éliminé.`
        : hq === 'mondiale'
          ? `L’infanterie tient le QG ${duration} à sa force d’aujourd’hui : s’il tombe, son joueur reste douze heures sans QG avant sa relève.`
          : `L’infanterie tient le site ${duration} à sa force d’aujourd’hui, puis il change de main.`,
    collect: 'ramasser',
    collectConsequence:
      'Marche vers le dernier relevé de la caisse et ramène ce que la pile peut porter.',
    /** **Raser** (demande du 15/09) : en dernière position et en encre rouge, parce que c'est
     *  la seule branche de la rose dont rien ne revient. La confirmation dit le détail. */
    demolish: 'raser',
    /** Au doigt le bouton est dans la fiche d'un bâtiment parmi d'autres : il dit lequel (#347). */
    razeNamed: (name: string, region?: string) =>
      region === undefined ? `raser · ${name}` : `raser · ${name} · ${region}`,
    demolishConsequence: 'Efface ce bâtiment. Rien de l’acier payé n’est rendu.',
    /**
     * **Un point à soi se commande au clic droit** (décision de Pierre, 16/09, Registre 27). La
     * qualification décisionnelle est son niveau, comme pour un bâtiment : c'est lui qui dit ce
     * que le point porte — son rayon, ses emplacements — et le pays se lit déjà sous le réticule.
     */
    myOutpost: (level: number) => `mon avant-poste · niveau ${level}`,
    raiseConsequence: (level: number) =>
      `Ouvre un chantier : ce point passe au niveau ${level}, avec le rayon qui va avec.`,
    raiseAsConsequence: (effect: string) =>
      `Ouvre un chantier : ce point passe au niveau 2. ${effect}`,
    /** **Démanteler** (décision du 16/09) : jumelle de « raser », en dernier et en encre rouge.
     *  Ce qu'elle emporte en plus — la couleur du sol et les bâtiments ancrés — se lit sur la
     *  confirmation, qui a la place de le dire en chiffres. */
    dismantle: 'démanteler',
    dismantleConsequence:
      'Efface ce point, sa couleur et ce qu’il ancre. Rien de l’acier payé n’est rendu.',
    /** **Dissoudre** (#576) : la confirmation dit ce que l'escouade perd — le geste unique. */
    disbandConsequence:
      'Défait l’escouade : ses pièces se posent autour du point et se commandent chacune à part.',
    /** The rose in refusal: no branch, one motive. The heading says the absence, `fr.errors`
     *  says why — the same sentence the server would have answered after the click. */
    refused: 'aucun ordre ici',
  },

  /**
   * **La confirmation d'une démolition** (demande du 15/09). Elle dit ce qui est perdu **en
   * clair et en chiffres** — le niveau, le chantier repris, la garnison qui passe au sol,
   * l'écrêtage d'un entrepôt — parce que c'est le seul geste du jeu qui efface sans contrepartie
   * et sans passe d'armes. Même bouton que la visée : le mot *irréversible* à même l'encre.
   */
  demolition: {
    kicker: 'démolition',
    heading: (building: string, level: number) => `${building} — niveau ${level}`,
    /** La phrase de la décision 5a, imprimée : ce qui est bâti est dépensé. */
    noRefund: 'aucun remboursement de l’acier payé',
    /** L'Évacuation industrielle (ADR 0039 §5) : la ligne que lit un Soviétique avant le clic. */
    kept: (level: number) => `niveau ${level} gardé en réserve`,
    keptUnchanged: (level: number) => `réserve inchangée — niveau ${level} déjà gardé`,
    freed: (region: string) => `libère ${region}`,
    /** Le chantier repris, et ce que la file en rend : une entrée qui court a déjà consommé son
     *  tour, et elle ne rend rien — la même règle qu'une annulation ordinaire. */
    queueCancelled: 'chantier en file annulé',
    queueRefund: 'remboursé :',
    queueRunning: 'le chantier a commencé — il ne se rembourse pas',
    /** Une garnison ne meurt pas d'une démolition (ADR 0019) : elle se retrouve dehors. */
    garrison: (count: number) =>
      `${count} troupe${plural(count, '', 's')} passe${plural(count, '', 'nt')} au sol de la région`,
    /** Les lots d'une caserne rasée : la file s'arrête avec le bâtiment qui la portait. */
    batches: (count: number) =>
      `${count} lot${plural(count, '', 's')} en formation annulé${plural(count, '', 's')}`,
    clipping: 'plafonds abaissés — écrêtage au nouveau plafond',
    clippingLine: (resource: string, lost: number) => `${resource} −${num(lost)}`,
    submit: 'raser — irréversible',
    cancel: 'annuler',
  },

  /**
   * **La confirmation d'un démantèlement** (décision de Pierre, 16/09). Jumelle de la démolition,
   * et elle a plus à dire : un avant-poste n'est pas une bâtisse mais un **site** — il colore un
   * sol, il ancre des mâts, il héberge une garnison. Deux de ces trois pertes ne se lisent nulle
   * part ailleurs sur le plateau, donc elles se lisent ici ou jamais.
   */
  dismantle: {
    kicker: 'démantèlement',
    heading: (place: string, level: number) => `Avant-poste de ${place} — niveau ${level}`,
    /** **La couleur, en régions** (ADR 0020 §7 : « détruit, il la décolore définitivement »).
     *  Zéro est une information à part entière : un point qui ne tient rien de plus que ses
     *  voisins ne coûte rien à retirer, et c'est la phrase qui le dit. */
    colour: (regions: number) =>
      regions === 0
        ? 'aucune région ne perd nos couleurs — d’autres points les tiennent'
        : `${regions} région${plural(regions, '', 's')} perd${plural(regions, '', 'ent')} nos couleurs`,
    /** Les mâts que ce point ancre (décision 1a du 16/09) : ils tombent avec lui, comme s'ils
     *  étaient rasés un à un — file annulée, garnison au sol, aucun remboursement. */
    anchored: (count: number) =>
      `${count} bâtiment${plural(count, '', 's')} ancré${plural(count, '', 's')} tombe${plural(count, '', 'nt')} avec lui`,
    garrison: (count: number) =>
      `${count} troupe${plural(count, '', 's')} passe${plural(count, '', 'nt')} au sol, au point`,
    /** Le cas du chantier : ce qu'on retire alors est une promesse et non une bâtisse, et le
     *  joueur doit savoir qu'il n'attend plus rien. */
    underConstruction: 'le chantier de fondation est abandonné',
    /** Le dépôt (ADR 0028 §4) : il rentre au plateau personnel, dans la limite de l'entrepôt. */
    depot: (returned: number, lost: number) =>
      `le dépôt rend ${returned} au plateau personnel${lost > 0 ? `, ${lost} perdus faute de place` : ''}`,
    noRefund: 'aucun remboursement — ni la fondation, ni les élévations',
    submit: 'démanteler — irréversible',
  },

  /**
   * **Le mode de pose** (ADR 0013, révision du 04/09) : le joueur tient un bâtiment et cherche
   * le point où il le pose. Trois mots — ce qu'on tient, ce qu'on cherche, comment on renonce —
   * parce que c'est un état sans bouton, et qu'un état sans bouton doit dire sa sortie.
   */
  placing: {
    hint: 'cliquez ou lâchez pour poser — Échap pour renoncer',
    /** Le manque de la facture, dans l'ordre du serveur : la phrase qui le date suit. */
    missing: (missing: number, resource: string) => `il manque ${Math.ceil(missing)} ${resource}`,
    /** Le fantôme du QG hors du sien (#579) ; `HQ_ALREADY_BUILT` reste la phrase du serveur. */
    hqUnique: 'le quartier général est unique — visez-le pour l’élever',
    noGround: 'visez la terre ferme — rapprochez-vous si les régions ne sont pas dessinées',
    coastPending: 'la côte arrive sur la carte — un instant',
    /** Au téléphone, la tuile se porte du doigt (#239). */
    hintTouch: 'levez le doigt pour poser — glissez hors de la carte pour renoncer',
    /** Le fil vers le gisement prenable le plus proche (#239), à cinq kilomètres près. */
    thread: (deposit: DepositKey, place: string | null, km: number) =>
      [fr.deposits[deposit], place, `${Math.round(km / 5) * 5} km`]
        .filter((part) => part !== null)
        .join(' · '),
    /**
     * Aucun gisement prenable : le plus proche des libres, à dix kilomètres près (#239). La portée
     * n'est nommée que si c'est elle qui les refuse tous ; sinon la phrase dit le refus du plus
     * proche (`refused`, `aimRefusalShort`).
     */
    noneOpen: (
      kinds: ReadonlyArray<DepositKey>,
      nearest: { readonly place: string; readonly km: number; readonly refused: string } | null,
      allOutOfReach: boolean,
    ) => {
      const where =
        nearest === null
          ? ''
          : ` — le plus proche : ${nearest.place}, ${Math.round(nearest.km / 10) * 10} km`;
      return allOutOfReach || nearest === null
        ? `aucun gisement de ${depositNames(kinds)} libre${nearest === null ? '' : ' à votre portée'}${where}`
        : `aucun gisement de ${depositNames(kinds)} ne se prend${where}, ${nearest.refused}`;
    },
  },

  /**
   * **Sonder la carte** (#249) : le bouton au pied des boutons de carte, son menu d'espèces, les cartouches que
   * l'onde pose sur les gisements atteints, et la dépêche quand elle n'en trouve aucun.
   */
  sweep: {
    launch: (deposit: DepositKey) => `Sonder la carte : ${fr.deposits[deposit]} (S)`,
    choose: 'Choisir l’espèce',
    menu: 'Sonder pour',
    /** Le mot sous l'icône, au bureau, comme « régl. » au-dessus. */
    short: 'sonder',
    last: 'dernière',
    species: (deposit: DepositKey) =>
      fr.deposits[deposit].charAt(0).toUpperCase() + fr.deposits[deposit].slice(1),
    /** À cinq kilomètres près sous la centaine, à dix au-delà : une distance lue d'un coup d'œil. */
    km: (km: number) =>
      `${(km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10).toLocaleString('fr-FR')} km`,
    /** Le cap en mots : un chiffre en degrés ne se voit pas, huit points de la rose suffisent. */
    heading: (degrees: number) =>
      (['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'] as const)[
        Math.round((((degrees % 360) + 360) % 360) / 45) % 8
      ]!,
    outOfReach: 'hors de portée',
    /** La ligne d'état à côté du bouton : l'onde qui court et ce qu'elle a déjà atteint, puis ce
     *  qu'elle a trouvé. */
    running: (deposit: DepositKey, reached: number) =>
      `l’onde court · ${fr.deposits[deposit]}${reached > 0 ? ` · ${reached}` : ''}`,
    found: (deposit: DepositKey, count: number) =>
      `${fr.deposits[deposit]} · ${count} relevé${count > 1 ? 's' : ''}`,
    noneShort: (deposit: DepositKey, rangeKm: number) =>
      `${fr.deposits[deposit]} · aucun à ${rangeKm.toLocaleString('fr-FR')} km`,
    goTo: (deposit: DepositKey, place: string) =>
      `Aller au gisement : ${fr.deposits[deposit]}, ${place}`,
    dispatch: 'Dépêche · sonde',
    none: (deposit: DepositKey, rangeKm: number) =>
      `Aucun gisement de ${fr.deposits[deposit]} libre à moins de ${rangeKm.toLocaleString('fr-FR')} km du centre de la vue.`,
    nearest: (place: string, km: string) => `Le plus proche : ${place}, à ${km}.`,
    goThere: 'Y aller',
  },

  construction: {
    /** **L'effet se produit hors du champ où l'on a cliqué** : le panneau se referme sur la carte
     *  et le chantier part dans un bureau qui vit ailleurs. La phrase nomme les deux, sinon le
     *  joueur ne sait ni que ça a pris, ni où le retrouver. « Commandé » et non « mis en file » :
     *  le premier de la file démarre, et l'avis ne doit pas mentir sur le cas le plus courant. */
    queued: (building: string) => `${building} : chantier commandé — voir le plateau personnel.`,
    free: 'offert',
    immediate: 'immédiat',
  },

  /** **Les affiches au survol** (table d'état-major) : ce que la pièce survolée dit d'elle, en
   *  carte de presse au-dessus d'elle. Elles remplacent le cartouche le temps du survol. */
  posters: {
    myMovement: 'mouvement · le mien',
    route: (from: string, to: string) => `${from} → ${to}`,
    site: (region: string) => `site · ${region}`,
    building: (name: string, level: number) => `${name}, niv. ${level}`,
    network: 'réseau',
    linked: 'relié',
    /** **Un bâtiment frappé** (ADR 0046) : l'état, et l'heure de son retour — désactivé, il est
     *  « rétabli » ; endommagé, il redevient « intact ». */
    state: 'état',
    struck: (integrity: 'damaged' | 'disabled', back: string) =>
      integrity === 'disabled'
        ? `désactivé · rétabli vers ${back}`
        : `endommagé · intact vers ${back}`,
    /** **Le mode chantier** : le nom, le niveau, le reste et la barre ne se lisent qu'ici. */
    worksSite: (region: string) => `chantier · ${region}`,
    raisingSite: (region: string) => `élévation · ${region}`,
    queuedSite: (region: string) => `en file · ${region}`,
    raising: (name: string, from: number, to: number) => `${name}, niv. ${from} → ${to}`,
    left: 'reste',
    /** Rien derrière la tête de file n'est daté : la file dit son rang, jamais une heure. */
    queued: (ahead: number) =>
      ahead === 1 ? 'après le chantier en cours' : `après ${ahead} chantiers`,
    lot: 'lot',
    lotProgress: (produced: number, ordered: number) => `${produced} / ${ordered}`,
    surveyed: (time: string) => `relevé · ${time}`,
    standing: 'force posée',
    moving: 'force en mouvement',
    unknown: 'composition inconnue, nation inconnue',
    pierced: (composition: string, readAt: string | null) =>
      `${composition}, nation inconnue${readAt === null ? '' : `, lue à ${readAt}`}`,
    estimatedArrival: 'arrivée estimée',
    estimatedTime: (time: string) => `~${time}`,
    heading: 'cap',
    headingAtMe: 'sur nous · estimé',
    ultraDestination: 'destination · Ultra',
  },

  labels: {
    levelAndGarrison: (level: number, garrison: number) => `NIVEAU ${level} · GARNISON ${garrison}`,
    /** **Un chantier n'a pas de niveau** : il n'en aura un qu'au lever. Ce que le mât doit dire
     *  est ce qui le tient — la garnison — et dans combien de temps il tiendra debout. */
    outpostUnderConstruction: 'avant-poste en chantier',
    /** Un avant-poste étranger relevé (ADR 0039 §3) : ni niveau ni nation. */
    foreignOutpost: 'avant-poste étranger',
    outpostGarrison: (garrison: number) => `GARNISON ${garrison}`,
    buildingLevel: (level: number) => `NIVEAU ${level}`,
    /** A deposit's name in ink beside its basin (#239), and who is known to work it: mine (a
     *  level once it stands), known held, or free — the fog has it free until surveyed. */
    /** `refused` : ce que la pose dirait sur son point, en court, quand une clé l'éveille (#239). */
    depositName: (
      deposit: DepositKey,
      held: { mine: boolean; level: number | null } | null,
      refused: string | null = null,
    ) =>
      `${fr.deposits[deposit]} · ${
        held === null
          ? (refused ?? 'libre')
          : !held.mine
            ? 'exploité'
            : held.level === null
              ? 'votre chantier'
              : `à vous · niveau ${held.level}`
      }`,
    /** **Un cartouche par pile** (carte-lisible, 03/10) : le lieu et le compte, rien d'autre. */
    stackPlace: (place: string, troops: number) => `${place} · ${troops}`,
    /** Deux cartouches qui se chevauchent n'en font qu'un : les piles, puis les troupes. */
    stackGroup: (piles: number, troops: number) => `${piles} piles · ${troops}`,
    buildingGroup: (buildings: number) => `${buildings} sites`,
    groupZoom: (caption: string) => `${caption} — rapprocher pour les séparer`,
    /** **Des mâts d'une même région ne se sépareront jamais** (refonte mobile, 1r) : la pile
     *  s'ouvre en liste, une ligne par site. */
    groupList: (caption: string) => `${caption} — ouvrir la liste`,
    groupHeader: (caption: string, region: string) => `${caption} · ${region}`,
    constructionPrefix: 'chantier ',
    /** Le fanion du piquet de chantier d'une élévation : le niveau qui monte. */
    pennant: (level: number) => `niv. ${level}`,
    estimated: 'estimé',
    /** **Ultra** (ADR 0047 §3) : la destination qu'une station britannique a entendue. */
    ultraBound: (place: string) => `Ultra · vers ${place}`,
    /** **Une pile figée se date** (ADR 0037 §5) : hors de la vue du Guet, elle a pu changer. */
    readAt: (time: string) => `lu à ${time}`,
    /** La colonne est au bout du fil et n'avance plus : ce qui reste à dire est l'heure de la
     *  passe, jamais un compte à rebours de marche. */
    arrivalHeld: (time: string) => `arrivée retenue · résolution à ${time}`,
    borderHold: (time: string) => `retenue à la frontière jusqu’à ${time}`,
  },

  unitSheets: {
    infantry: {
      kind: 'combat',
      strongAgainst: ['garnisons', 'avant-postes'],
      weakAgainst: ['blindé', 'bombardier'],
    },
    armor: {
      kind: 'combat',
      strongAgainst: ['infanterie', 'garnisons'],
      weakAgainst: ['bombardier', 'infanterie MK2'],
    },
    landTransport: {
      kind: 'support',
      contribution: 'Motorise deux fantassins : projette l’infanterie plus loin.',
    },
    artillery: {
      kind: 'combat',
      strongAgainst: ['infanterie', 'blindé'],
      weakAgainst: ['infanterie au contact', 'bombardier'],
    },
    fighter: {
      kind: 'combat',
      strongAgainst: ['bombardier', 'transport aérien'],
      weakAgainst: ['escorte'],
    },
    bomber: {
      kind: 'combat',
      strongAgainst: ['blindé', 'avant-postes', 'navires'],
      weakAgainst: ['chasseur'],
    },
    airTransport: {
      kind: 'support',
      contribution: `Vitesse maximale, capacité minimale : ${LIFT_CAPACITY.airTransport} places, de l’infanterie seule. Embarque et débarque dans un aérodrome.`,
    },
    escort: {
      kind: 'combat',
      strongAgainst: ['cargo', 'mouvements maritimes'],
      weakAgainst: ['bombardier'],
    },
    cargo: {
      kind: 'support',
      contribution: `Fait traverser la mer aux troupes terrestres : ${LIFT_CAPACITY.cargo} places, un blindé en prend ${LIFT_COST.armor}.`,
    },
    carrier: {
      kind: 'support',
      contribution: `Infrastructure mobile : déplace le point de lancement aérien, et emporte ${LIFT_CAPACITY.carrier} places de troupes terrestres.`,
    },
  },
} as const;

/**
 * Why a raise is greyed out, in the **same words the server would use** — the refusal sentence
 * is written once, in `fr.errors`, and the anticipation borrows it rather than paraphrasing it.
 * A player must not read one thing before the click and another after it.
 *
 * The running construction is the exception, and deliberately: the error code carries no name
 * and no deadline, where the view does. "Come back in twenty minutes" is information; "un
 * chantier est déjà en cours" is a wall.
 */
export function upgradeHoldText(hold: UpgradeHold): string {
  switch (hold.kind) {
    case 'outOfReach':
      return fr.errors.OUT_OF_OUTPOST_REACH({
        reachKm: Math.max(...hold.outpostLevels.map(outpostReachKm), outpostReachKm(1)),
        hasOutposts: hold.outpostLevels.length > 0,
      });
    case 'hqFirst':
      return fr.errors.HQ_FIRST();
    case 'hqDisabled':
      return fr.errors.BUILDING_DISABLED({ building: 'hq' });
    case 'alreadyQueued':
      return fr.upgrade.alreadyQueued;
    case 'maxLevel':
      return fr.errors.MAX_LEVEL_REACHED({ maximum: hold.maximum });
    case 'cappedByHq':
      return fr.errors.CAPPED_BY_HQ();
    case 'materials':
      return fr.errors.INSUFFICIENT_RESOURCE({
        resource: hold.resource,
        needed: hold.needed,
        available: hold.available,
      });
  }
}

/** **Le métier qu'un point exerce en ce moment**, et celui qu'un changement en cours lui donnera
 *  (ADR 0037 §7) : le mât et la fiche du sol le disent comme la règle le lit. */
export function specialtyNowText(outpost: Specialized): string {
  const now = fr.specialties[effectiveSpecialty(outpost)];
  return outpost.changingTo == null
    ? now
    : `${now} → ${fr.specialties[outpost.changingTo]}, en chantier`;
}

/** **Ce que la spécialisation fera de ce point, à ce niveau** : la phrase de l'offre, dans la
 *  fiche comme dans la rose. */
export function specialtyEffectText(specialty: ChosenSpecialty, level: number): string {
  switch (specialty) {
    case 'store':
      return fr.specialtyEffects.store(depotCapacity(level, 'store'));
    case 'lookout':
      return fr.specialtyEffects.lookout(outpostReachKm(level));
    case 'fort':
      return fr.specialtyEffects.fort(lookoutKmOf({ level }), FORT_SLOWDOWN_MULTIPLIER);
  }
}

/** **Le refus du choix ou du changement de spécialisation**, dans les mots du serveur. */
export function specialtyRefusalText(refusal: SpecialtyRefusal): string {
  if (refusal.kind === 'levelOne') return fr.errors.SPECIALTY_AT_LEVEL_TWO();
  if (refusal.kind === 'held') return fr.errors.SPECIALTY_HELD();
  if (refusal.kind === 'disabled') return fr.errors.OUTPOST_DISABLED();
  if (refusal.kind === 'alreadyQueued') return fr.errors.OUTPOST_WORK_QUEUED();
  return raiseHoldText(refusal);
}

/**
 * **Ce qui retient une élévation d'avant-poste**, en une phrase — la même fonction pour le
 * panneau de garnison et pour la rose des vents, parce que c'est le même empêchement lu par la
 * même `outpostRaiseHold`. Le panneau tait la facture (il l'affiche déjà en chiffres rouges
 * au-dessus) ; la rose la dit, faute de place pour deux lectures.
 */
export function raiseHoldText(hold: OutpostRaiseHold): string {
  switch (hold.kind) {
    case 'maxLevel':
      return fr.garrison.raiseAtMaximum(hold.maximum);
    case 'disabled':
      return fr.garrison.raiseDisabled;
    case 'hqDisabled':
      return fr.errors.BUILDING_DISABLED({ building: 'hq' });
    case 'alreadyQueued':
      return fr.garrison.raiseQueued;
    case 'materials':
      return fr.errors.INSUFFICIENT_RESOURCE({
        resource: hold.resource,
        needed: hold.needed,
        available: Math.floor(hold.available),
      });
  }
}

/** `aucune caserne`, `aucun aérodrome` — the sentence that names a blockage, declined. */
export const noBuilding = (key: BuildingKey): string =>
  `${fr.buildingGender[key] === 'f' ? 'aucune' : 'aucun'} ${lowerFirst(fr.buildings[key])}`;

/** `l’entrepôt`, `le dépôt`, `la caserne` — the building designated rather than counted, for
 *  a sentence that tells the player which one to go and raise. */
export const theBuilding = (key: BuildingKey): string => {
  const name = lowerFirst(fr.buildings[key]);
  return startsWithVowel(name)
    ? `l’${name}`
    : `${fr.buildingGender[key] === 'f' ? 'la' : 'le'} ${name}`;
};

/** `une seconde caserne`, `un second port` — the building a parallel queue would need. */
export const aSecondBuilding = (key: BuildingKey): string =>
  `${fr.buildingGender[key] === 'f' ? 'une seconde' : 'un second'} ${lowerFirst(fr.buildings[key])}`;

/**
 * **Le refus sous le fantôme, dans les mots du serveur** (ADR 0029) : chaque code de
 * `aimVerdict` passe par la phrase même que `constructions.start` renverrait.
 */
export function aimRefusalText(
  refusal: NonNullable<AimVerdict['refusal']>,
  key: BuildingKey,
  reach: { readonly widestKm: number; readonly hasOutposts: boolean },
  lockedBy: ResearchCard | null,
  expected: ReadonlyArray<DepositKey>,
): string {
  const errors = fr.errors;
  switch (refusal.code) {
    case 'NO_GROUND':
      return fr.placing.noGround;
    case 'COAST_PENDING':
      return fr.placing.coastPending;
    case 'OUT_OF_REACH':
      return errors.OUT_OF_OUTPOST_REACH({
        reachKm: reach.widestKm,
        hasOutposts: reach.hasOutposts,
      });
    case 'DEPOSIT_REQUIRED':
      return errors.DEPOSIT_REQUIRED({ building: key, expected });
    case 'TOO_CLOSE':
      return errors.BUILDING_TOO_CLOSE({ near: refusal.near, km: refusal.km });
    case 'RESEARCH_REQUIRED':
      return errors.RESEARCH_REQUIRED({ card: lockedBy });
    case 'ALREADY_BUILT':
      return key === 'hq' ? fr.placing.hqUnique : errors.ALREADY_BUILT({ building: key });
    case 'BUILDING_DISABLED':
      return errors.BUILDING_DISABLED({ building: 'hq' });
    case 'HQ_RAISE_TOO_EARLY':
    case 'HQ_RAISE_HOME_HELD':
    case 'HQ_RAISE_OFF_HOME':
    case 'HQ_RAISE_REGION_HELD':
      return errors[refusal.code](refusal.details);
    case 'HQ_FIRST':
    case 'DEPOSIT_TAKEN':
    case 'NOT_ON_LAND':
    case 'NOT_COASTAL':
    case 'UNKNOWN_BUILDING':
      return errors[refusal.code]();
  }
}

/**
 * **The refusal of a point, in a few words** (#239): what a woken deposit's name says, and the
 * card when no deposit is open — `aimRefusalText` says it whole on the card under the pointer.
 */
export function aimRefusalShort(refusal: NonNullable<AimVerdict['refusal']>): string {
  switch (refusal.code) {
    case 'OUT_OF_REACH':
      return 'hors de portée';
    case 'TOO_CLOSE':
      return `trop près ${ofTheBuildingName(refusal.near)}`;
    case 'DEPOSIT_TAKEN':
      return 'exploité';
    case 'RESEARCH_REQUIRED':
      return 'recherche requise';
    case 'HQ_FIRST':
      return 'le QG d’abord';
    case 'BUILDING_DISABLED':
      return 'QG désactivé';
    case 'ALREADY_BUILT':
      return 'déjà bâti';
    case 'HQ_RAISE_TOO_EARLY':
      return 'relève pas encore ouverte';
    case 'HQ_RAISE_OFF_HOME':
      return 'hors de votre sol';
    case 'HQ_RAISE_HOME_HELD':
    case 'HQ_RAISE_REGION_HELD':
      return 'sol tenu';
    default:
      return 'refusé ici';
  }
}

/** `de l’usine`, `du port`, `de la caserne` — the building a distance is measured from. */
const ofTheBuilding = (key: BuildingKey): string => {
  const the = theBuilding(key);
  return the.startsWith('le ') ? `du ${the.slice(3)}` : `de ${the}`;
};

/** `une caserne`, `un aérodrome` — the sentence that names the remedy. */
export const aBuilding = (key: BuildingKey): string =>
  `${fr.buildingGender[key] === 'f' ? 'une' : 'un'} ${lowerFirst(fr.buildings[key])}`;

/** Formats a stack for display: `3 blindés · 12 infanterie`, or an em dash when empty. */
export function stackLabel(stack: Partial<Record<UnitRole, number>>): string {
  const parts = (Object.entries(stack) as ReadonlyArray<[UnitRole, number]>)
    .filter(([, count]) => count > 0)
    .map(([role, count]) => `${count} ${roleLabel(role, count)}`);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export function roleLabel(role: UnitRole, count: number): string {
  return count > 1 ? fr.roles[role].many : fr.roles[role].one;
}

/**
 * **Un profil de tir, nommé** — le rôle, et la marque seulement quand le rôle en a deux
 * (`PROFILE_UNITS`). « Cargo MK1 » opposerait le cargo à un cargo MK2 qui n'existe pas.
 */
export function profileLabel(profile: CombatProfile): string {
  const { role, tier, marked } = PROFILE_UNITS[profile];
  return marked ? `${roleLabel(role, 1)} ${tierLabel(tier)}` : roleLabel(role, 1);
}

/** La même chose en trois lettres, pour une en-tête de colonne : une grille de onze colonnes
 *  n'a pas la largeur d'un nom propre. */
export function profileAbbreviation(profile: CombatProfile): string {
  const { role, tier, marked } = PROFILE_UNITS[profile];
  return marked ? `${fr.roleAbbreviations[role]}${tier}` : fr.roleAbbreviations[role];
}

/** The eight points of the compass, which is all a bearing is read at on a card: a heading in
 *  degrees is a number nobody pictures, and the fog grants no more precision than a direction. */
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'] as const;

export function cardinalLabel(degrees: number): string {
  return CARDINALS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]!;
}

export function nationLabel(nation: string | null): string {
  return nation !== null && nation in fr.nations
    ? fr.nations[nation as Nation]
    : fr.common.noNation;
}

/**
 * **The only place a country becomes French.** Everything that names a land — the map, the
 * rose, the journal, a garrison's address — keys it by its Natural Earth `adm0_a3`, which is
 * the server's vocabulary and the regions'. The eight playable nations answer from
 * `fr.nations`, which is hand-written and stays that way; the other 243 come from
 * `public/country-names.json`, baked by `scripts/generate-region-index.mjs`.
 *
 * The fallback on the raw code never fires: the generation refuses to produce a table with a
 * hole in it. It is kept because a label vanishing is worse than a label reading "SAU", and
 * because a code arriving from somewhere the table does not cover is a bug to see, not to hide.
 */
export function countryLabel(adm0: string): string {
  const nation = NATION_BY_ADM0.get(adm0);
  if (nation !== undefined) return fr.nations[nation];
  return (countryNames as Readonly<Record<string, string>>)[adm0] ?? adm0;
}

/** « Blitz · Europe » ou « Mondiale » : le mode d'une saison, et son théâtre quand elle en a un. */
const modeSummary = (mode: SeasonMode, theatre: string | null): string =>
  fr.modes.summary(
    fr.modes[mode].name,
    theatre === null ? null : ((fr.modes.theatres as Record<string, string>)[theatre] ?? theatre),
  );

/** Où une saison se joue : le théâtre d'une Blitz, le monde ou sa région pour une Mondiale. */
export const placeLabel = (mode: SeasonMode, theatre: string | null, region: string): string =>
  mode === 'blitz' ? modeSummary(mode, theatre) : `${fr.modes[mode].name} · ${region}`;

/**
 * **L'horloge d'une saison, en un mot.** Trois écrans la nomment — l'accueil, le salon, la
 * séquence de lancement — et une saison sans horloge en a besoin d'un plutôt que d'un blanc.
 */
export function clockLabel(durationHours: number | null): string {
  return durationHours === null ? fr.lobby.paceNone : fr.lobby.pace(durationHours);
}

/** « ce soir, 21:00 » : le rendez-vous d'une Blitz, dans l'heure de qui le lit. */
export const rendezvousLabel = (at: number, now: number): string =>
  `${fr.table.dayWord(at, now)}, ${fr.table.hour(at)}`;

/** « 2 h 14 », « 14 min », « 3 j 06 h » : ce qui reste avant une heure dite, ou ce qu'on a tenu. */
export function countdownLabel(milliseconds: number): string {
  const minutes = Math.max(0, Math.floor(milliseconds / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${String(minutes % 60).padStart(2, '0')}`;
  return `${Math.floor(hours / 24)} j ${String(hours % 24).padStart(2, '0')} h`;
}

/** « 23 h 12 », puis « 12 min 04 s » sous l'heure : le compte à rebours de la course aux Sept,
 *  que la réglette et la Presse lisent du même formateur. */
export function raceClockLabel(milliseconds: number): string {
  if (milliseconds >= 3_600_000) return countdownLabel(milliseconds);
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
}

/** La même durée, pour la bande étroite du téléphone : la minute seule sous l'heure (« 47 min »),
 *  les secondes sous la minute (« 52 s »). */
export function raceClockShortLabel(milliseconds: number): string {
  if (milliseconds >= 3_600_000) return countdownLabel(milliseconds);
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '—');
/** Des heures en mots : « 7 h » plein, « 1 h 30 » sinon. */
const hoursText = (hours: number): string => spanText(hours * 60);
const spanText = (minutes: number): string => {
  const whole = Math.round(minutes);
  const h = Math.floor(whole / 60);
  const m = whole % 60;
  return m === 0 ? `${h} h` : h === 0 ? `${m} min` : `${h} h ${String(m).padStart(2, '0')}`;
};
const num = (value: unknown): string => (typeof value === 'number' ? String(value) : '—');
const nationName = (value: unknown): string =>
  typeof value === 'string' && value in fr.nations ? fr.nations[value as Nation] : str(value);
const resourceName = (value: unknown): string =>
  typeof value === 'string' && value in fr.resources
    ? fr.resources[value as ResourceKey]
    : str(value);
/** `une caserne` depuis une charge utile d'erreur — le pendant de `buildingName`, qui compte
 *  le bâtiment là où celui-ci le désigne dans une phrase. */
const aBuildingName = (value: unknown): string =>
  typeof value === 'string' && value in fr.buildings ? aBuilding(value as BuildingKey) : str(value);
/** « un blindé », « une infanterie » — the role with its article, from an error payload. */
const aRoleName = (value: unknown): string =>
  typeof value === 'string' && value in fr.roles
    ? `${fr.roleGender[value as UnitRole] === 'f' ? 'une' : 'un'} ${fr.roles[value as UnitRole].one}`
    : str(value);
const ofTheBuildingName = (value: unknown): string =>
  typeof value === 'string' && value in fr.buildings
    ? ofTheBuilding(value as BuildingKey)
    : `de ${str(value)}`;
const buildingName = (value: unknown): string =>
  typeof value === 'string' && value in fr.buildings
    ? fr.buildings[value as BuildingKey]
    : str(value);
const depositNames = (value: unknown): string =>
  Array.isArray(value)
    ? value
        .map((key) =>
          typeof key === 'string' && key in fr.deposits ? fr.deposits[key as DepositKey] : str(key),
        )
        .join(' ou ')
    : str(value);
