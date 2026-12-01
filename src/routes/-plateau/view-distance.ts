import { PIN_APPROACH_DISTANCE } from '@/map/engine/pins';

/** Where the camera stands to read a place or the home, and why each stands where it does. */

/**
 * **D'où l'on regarde le lieu d'une dépêche** : assez près pour lire les régions et les passes
 * autour — la place d'un combat est une scène entre régions, pas une pièce : aucune figurine à
 * lire, donc la part où les pièces tiennent debout n'y décide rien.
 */
export const DISPATCH_VIEW_DISTANCE = 20;

/**
 * **Le retour au quartier général** : on rentre chez soi pour y lire ses pièces, donc à la
 * distance où elles tiennent debout (`PIN_APPROACH_DISTANCE`), pas à une vue où tout est épingle.
 * C'est le plafond : `homeViewDistanceOf` rapproche encore, à l'échelle de l'écran.
 */
export const HOME_VIEW_DISTANCE = PIN_APPROACH_DISTANCE;

/**
 * **Combien de pixels d'écran tient une unité du plateau au retour chez soi** : la caméra se
 * rapproche jusqu'à cette échelle, qui sépare « 2 piles · n » et « 2 sites » autour du quartier
 * général, à toute hauteur d'écran (le champ de la caméra est vertical : à échelle égale, un
 * écran plus bas se cadre plus près). Mesuré sur la démo : à 1440 × 900 les cartouches se
 * séparent entre 6,5 et 6,8, à 1280 × 800 entre 5 et 6,5, soit un seuil à 133-138 px par unité ;
 * 150 en garde la marge.
 *
 * @a-mesurer
 */
export const HOME_PX_PER_UNIT = 150;

/**
 * **La distance du retour chez soi, pour un écran de cette hauteur** (touche H, ligne « premiers
 * pas ») : celle de `HOME_PX_PER_UNIT`, jamais plus loin que `HOME_VIEW_DISTANCE`, où les pièces
 * tiennent debout — un écran très haut y reste.
 */
export const homeViewDistanceOf = (screenHeight: number): number =>
  Math.min(HOME_VIEW_DISTANCE, screenHeight / HOME_PX_PER_UNIT);

/**
 * **D'où l'on regarde un lieu qu'on a cherché** (#721) : une ville, à la distance d'une dépêche ;
 * une région, un peu plus loin, là où la couche des régions est pleine (`REGIONS_FULL_DISTANCE`) et
 * où le lieu se lit entouré de ses voisines. La carte ne fait que se rapprocher : déjà plus près, elle reste.
 *
 * @a-mesurer
 */
export const PLACE_VIEW_DISTANCE = { city: DISPATCH_VIEW_DISTANCE, region: 28 } as const;
