/**
 * **The desk and its sheets** (#759). Sign-in, home, founding, lobby and invitation are sheets
 * laid on one dark engraved world, which stays while they change. The front page, the credits,
 * a final edition and the board have a backdrop of their own.
 */
export const onDesk = (pathname: string): boolean =>
  pathname === '/connexion' ||
  pathname === '/accueil' ||
  pathname === '/fonder' ||
  pathname === '/salon' ||
  pathname.startsWith('/rejoindre/');
