import { EngravedDefs, EngravedMap } from '@/emblems/EngravedMap';

/**
 * **The desk stays while its sheets change** (#759). Each page used to lay its own: the engraved
 * world was taken down and drawn again at every passage, and a page waiting for its account
 * showed nothing at all. Mounted once by the root, under the pages of `onDesk`; its rules are in
 * `styles/off-season.css`. The paths every engraved map of these pages draws from live here too.
 */
export function Desk() {
  return (
    <>
      <EngravedDefs />
      <div className="os-desk" aria-hidden>
        <EngravedMap
          box={[-150, -50, 170, 76]}
          px={1500}
          dark
          fit="slice"
          flat
          gratStep={15}
          rings={[10, 6, 2.8]}
          pad={0}
        />
        <div className="grain" />
      </div>
    </>
  );
}
