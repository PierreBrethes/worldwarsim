import { buildingSheetOf, type BuildingSheet } from '@/domain/building-sheet';
import { asClockTime, asDuration } from '@/domain/duration';
import type { PlayerView } from '@/domain/player-view';
import type { Seat } from '@/data/session';
import { fr, upgradeHoldText } from '@/i18n/fr';
import { useClock } from '@/shell/clock';
import { MapCard } from './MapCard';
import { RazeButton } from './RazeButton';
import { UpgradeControl } from './UpgradeControl';

/**
 * **La fiche d'un de mes bâtiments** (#671), au bureau : un clic sur son mât la pose ici, ancrée au
 * clic. Elle dit les lignes de `buildingSheetOf` dans leur ordre — état, ce qu'il rend, tas, niveau
 * suivant, prix et durée —, et l'élever est le bouton d'`UpgradeControl`, la même mutation que la
 * tuile. Un joueur défait la lit sans bouton.
 */
export function BuildingCard({
  view,
  seat,
  buildingId,
  at,
  garrison,
  onClose,
}: {
  view: PlayerView;
  seat: Seat;
  buildingId: string;
  at: { x: number; y: number };
  /** Ce qui stationne ici, et la porte de sa pile : le mât n'en a plus d'autre (#671). */
  garrison?: { units: number; onOpen: () => void } | null;
  onClose: () => void;
}) {
  const now = useClock();
  const sheet = buildingSheetOf(view, buildingId, now);
  const standing = view.me.buildings.find((candidate) => candidate.id === buildingId);
  if (sheet === null || standing === undefined) return null;
  return (
    <MapCard
      kicker={fr.buildingSheet.kicker(sheet.regionName)}
      at={at}
      gap={{ x: 64, y: 14 }}
      width={300}
      onClose={onClose}
    >
      <h3 className="mt-[6px] text-[14px] font-bold text-[var(--ink)]">
        {fr.buildingSheet.title(sheet.name, sheet.level)}
      </h3>
      <div className="mt-[6px] grid gap-[4px] text-[11.5px] leading-[1.4] text-[var(--ink-soft)]">
        <StateLines sheet={sheet} view={view} />
        <YieldLines sheet={sheet} />
        {sheet.work !== null && (
          <p className="font-semibold text-[var(--ink)]">
            {fr.buildingSheet.underWork(
              sheet.work.rank,
              sheet.work.minutesLeft === null ? null : asDuration(sheet.work.minutesLeft),
            )}
          </p>
        )}
      </div>
      {garrison != null && (
        <button
          type="button"
          onClick={garrison.onOpen}
          className="mt-[6px] cursor-pointer text-[11.5px] font-bold text-[var(--ink)] underline"
        >
          {fr.buildingSheet.garrison(garrison.units)}
        </button>
      )}
      <div className="mt-[8px] border-t border-(color:--ink)/32 pt-[7px]">
        {sheet.next === null ? (
          sheet.raise?.hold != null && (
            <p className="text-[11.5px] text-[var(--ink-soft)]">
              {upgradeHoldText(sheet.raise.hold)}
            </p>
          )
        ) : (
          <>
            <p className="mb-[4px] text-[11.5px] text-[var(--ink-soft)]">
              <span className="font-bold text-[var(--ink)]">
                {fr.buildingSheet.next(sheet.next.level)}
              </span>
              {sheet.next.gain !== null && <> · {gainText(sheet.next.gain)}</>}
            </p>
            <UpgradeControl building={standing} view={view} seat={seat} now={now} />
          </>
        )}
      </div>
      <RazeButton view={view} building={standing} className="mt-[8px]" />
    </MapCard>
  );
}

function gainText(gain: NonNullable<NonNullable<BuildingSheet['next']>['gain']>): string {
  switch (gain.kind) {
    case 'perHour':
      return fr.buildingSheet.gainPerHour(gain.amount, gain.resource);
    case 'speed':
      return fr.buildingSheet.gainSpeed(gain.percent);
    case 'storage':
      return fr.buildingSheet.gainStorage(gain.amount);
  }
}

function StateLines({ sheet, view }: { sheet: BuildingSheet; view: PlayerView }) {
  return (
    <>
      {sheet.integrity !== null && (
        <p className="font-semibold text-[var(--critical)]">
          {fr.posters.struck(sheet.integrity.state, asClockTime(sheet.integrity.restoresAt))}
        </p>
      )}
      {sheet.network !== null && (
        <p>
          {fr.posters.network} :{' '}
          {sheet.network === 'linked'
            ? fr.posters.linked
            : fr.stamps.unlinkedBy(view.me.unlinkedShare)}
        </p>
      )}
      {sheet.captured && <p>{fr.buildingSheet.captured}</p>}
    </>
  );
}

function YieldLines({ sheet }: { sheet: BuildingSheet }) {
  return (
    <>
      {sheet.yields.map((line) => (
        <p key={`${line.to}-${line.resource}`} className="font-(family-name:--font-mono)">
          {line.alone === true
            ? fr.buildingSheet.yieldsAlone(line.perHour, line.resource)
            : line.to === 'stock'
              ? fr.buildingSheet.yieldsToStock(line.perHour, line.resource)
              : fr.buildingSheet.yieldsToHeap(line.perHour, line.resource)}
        </p>
      ))}
      {sheet.heap !== null && (
        <p className="font-(family-name:--font-mono)">
          {fr.buildingSheet.heap(sheet.heap.amount, sheet.heap.cap, sheet.heap.resource)}
          {sheet.heap.full
            ? ` · ${fr.heap.full}`
            : sheet.heap.fullInMs !== null && ` · ${fr.buildingSheet.fullIn(sheet.heap.fullInMs)}`}
        </p>
      )}
      {sheet.storage !== null && <p>{fr.buildingSheet.storage(sheet.storage)}</p>}
      {sheet.levelGain !== null && sheet.levelGain > 0 && (
        <p>{fr.buildingSheet.levelGain(sheet.levelGain)}</p>
      )}
      {sheet.lot !== null && (
        <p>
          {fr.posters.lot} : {fr.posters.lotProgress(sheet.lot.produced, sheet.lot.ordered)}
        </p>
      )}
      {sheet.listening !== null && (
        <p>
          {sheet.listening.silent
            ? fr.buildingSheet.listeningSilent
            : fr.buildingSheet.listening(sheet.listening.radiusKm, sheet.listening.coalPerHour)}
        </p>
      )}
    </>
  );
}
