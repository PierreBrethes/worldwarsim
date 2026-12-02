import { fr } from '@/i18n/fr';
import { LAYERS } from '@/domain/indicators';
import { toggleIndicator, useIndicatorToggles } from '@/data/indicatorToggles';
import { BottomSheet } from './BottomSheet';
import { LayerGlyph } from './IndicatorGlyph';

/**
 * **Les bascules des calques, en cases de 44 px sur deux colonnes** (A4). Deux portes l'ouvrent
 * — le dossier de la nation et le bouton posé sur la carte. Le bureau lit la même grille dans une
 * carte du coin (`useIndicatorToggles`, une seule mémoire) : allumer « hors champ » au téléphone
 * l'allume aussi au bureau du même navigateur.
 */
export function LayersSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title={fr.foot.layersTitle} onClose={onClose}>
      <LayersGrid />
    </BottomSheet>
  );
}

/** La grille seule : la feuille la porte sous le seuil, la carte du coin au bureau. */
export function LayersGrid() {
  const toggles = useIndicatorToggles();
  return (
    <ul className="grid grid-cols-2 gap-[8px] p-4">
      {LAYERS.map((layer) => {
        const on = toggles[layer];
        return (
          <li key={layer} className="flex">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => toggleIndicator(layer)}
              className={`flex w-full cursor-pointer items-center gap-[8px] border px-[8px] text-left ${
                on ? 'border-[var(--ink)]' : 'border-(color:--ink)/35'
              }`}
            >
              <span
                aria-hidden
                className="flex h-[16px] w-[16px] shrink-0 items-center justify-center border border-[var(--ink)]"
              >
                {on && <span className="h-[8px] w-[8px] bg-[var(--ink)]" />}
              </span>
              <span className={`shrink-0 ${on ? '' : 'opacity-50'}`}>
                <LayerGlyph layer={layer} size={16} />
              </span>
              <span className="block text-body first-letter:uppercase">{fr.layers[layer]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
