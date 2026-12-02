import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { YIELD_OF } from '@/domain/economy';
import type { DepositKey } from '@/domain/ids';
import { ResourcePlate } from '@/emblems/Plate';
import { fr } from '@/i18n/fr';
import { isTyping } from '@/map/typing';
import { MAT_LIFT_HUD } from './viewport';

/** The menu's order, and the digit that picks each one while it is open (maquette). */
const SPECIES: ReadonlyArray<DepositKey> = ['coal', 'iron', 'food', 'oil'];

/**
 * **« Sonder · espèce »** (#249, maquette `radar-gisements/choisie.html`) : au pied des boutons de
 * carte (#621, #670), le pavé qui lance l'onde pour la dernière espèce et son chevron qui ouvre la
 * liste. S relance, 1 à 4 choisissent dans la liste ouverte. Au téléphone, l'icône seule en 44 px,
 * le chevron à gauche, la liste vers le haut. Au bureau, une fiche de la largeur de la colonne
 * (46 px) : l'en-tête nomme l'espèce et ouvre la liste vers la gauche, le pavé dit « sonder »
 * comme « régl. » (choix de Pierre, 01/12). Pas d'appui long.
 */
export function SweepButton({
  species,
  onSweep,
  status = null,
}: {
  species: DepositKey;
  onSweep: (species: DepositKey) => void;
  /** What the wave is doing or found, beside the button; nothing when none runs. */
  status?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // A press anywhere else closes the list, as the rose: left open, a digit would both turn a
  // lifted piece's verb and sweep.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') return setOpen(false);
      if (isTyping() || event.metaKey || event.ctrlKey || event.altKey) return;
      const picked = open ? SPECIES[Number.parseInt(event.key, 10) - 1] : undefined;
      if (picked !== undefined) {
        event.preventDefault();
        setOpen(false);
        onSweep(picked);
      } else if (event.key === 's' || event.key === 'S') {
        event.preventDefault();
        setOpen(false);
        onSweep(species);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open, species, onSweep]);

  const menu = (
    <div
      role="menu"
      className={`hud paper-grain absolute z-[var(--z-band)] min-w-[210px] border border-[var(--ink)] py-[4px] shadow-[0_10px_24px_rgb(0_0_0/40%)] right-0 bottom-[calc(100%+8px)] md:right-[calc(100%+8px)] md:bottom-0`}
    >
      <p className="mx-[10px] mt-[2px] mb-[4px] text-[9.5px] font-semibold tracking-[.14em] text-[var(--ink-soft)] uppercase">
        {fr.sweep.menu}
      </p>
      {SPECIES.map((one) => (
        <button
          key={one}
          type="button"
          role="menuitem"
          aria-current={one === species}
          onClick={() => {
            setOpen(false);
            onSweep(one);
          }}
          className={`flex w-full items-center gap-[9px] px-[10px] py-[11px] text-[14px] font-medium hover:bg-(color:--ink)/8 ${one === species ? 'bg-(color:--ink)/8' : ''}`}
        >
          <span className="flex w-[30px] shrink-0 justify-center">
            <ResourcePlate resource={YIELD_OF[one]} height={18} boxed={false} />
          </span>
          <span>
            {fr.sweep.species(one)}
            {one === species && (
              <span className="text-[12px] text-[var(--ink-soft)]"> · {fr.sweep.last}</span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
  return (
    <div ref={root} className="float relative flex items-center md:flex-col">
      {/* Au bureau, la fiche descend jusqu'à la marge, où la bande du plateau couvre déjà la
          carte : la ligne se lève au-dessus d'elle, comme la fiche du survol à côté. */}
      {status !== null && (
        <span
          role="status"
          style={{ '--status-lift': MAT_LIFT_HUD } as CSSProperties}
          className="absolute right-full bottom-[6px] mr-[8px] md:bottom-[calc(var(--status-lift)+6px)] border border-(color:--ink)/40 bg-[rgb(233_222_196/94%)] px-[7px] py-[3px] text-[12px] font-medium whitespace-nowrap text-[var(--ink-soft)]"
        >
          {status}
        </span>
      )}
      {/* Au bureau, le chevron devient l'en-tête de la fiche et nomme l'espèce : la colonne n'a que
          46 px, la bande du bas tient le reste de la largeur. */}
      <button
        type="button"
        title={fr.sweep.choose}
        aria-label={fr.sweep.choose}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((was) => !was)}
        className={`press flex h-[44px] w-[32px] cursor-pointer items-center justify-center gap-[3px] border border-r-0 border-[var(--ink)] text-[12px] leading-none font-semibold md:h-[19px] md:w-[46px] md:border-r md:border-b-0 md:text-[7.5px] md:tracking-[.06em] md:uppercase ${open ? 'bg-[var(--ink)] text-[var(--paper)]' : 'paper-hover bg-[var(--paper)]'}`}
      >
        <span className="md:hidden">▾</span>
        <span className="hidden md:inline">{fr.deposits[species]}</span>
        <span aria-hidden className="hidden text-[8px] md:inline">
          ◂
        </span>
      </button>
      <button
        type="button"
        title={fr.sweep.launch(species)}
        aria-label={fr.sweep.launch(species)}
        aria-keyshortcuts="S"
        onClick={() => {
          setOpen(false);
          onSweep(species);
        }}
        className="press paper-grain paper-hover flex h-[44px] w-[44px] cursor-pointer flex-col items-center justify-center gap-[3px] border border-[var(--ink)] md:h-[46px] md:w-[46px]"
      >
        <span className="hidden md:contents">
          <ResourcePlate resource={YIELD_OF[species]} height={19} boxed={false} />
          <span className="text-[7.5px] leading-none font-semibold tracking-[.1em] uppercase">
            {fr.sweep.short}
          </span>
        </span>
        <span className="contents md:hidden">
          <ResourcePlate resource={YIELD_OF[species]} height={24} boxed={false} />
        </span>
      </button>
      {open && menu}
    </div>
  );
}
