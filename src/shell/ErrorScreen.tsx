import { useEffect, type ReactNode } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { fr } from '@/i18n/fr';
import { dismissEntrance } from '@/data/entrance';
import { errorMessage, unexpected } from '@/data/errors';
import { checkEdition, isStale } from '@/data/edition';

/**
 * The routes' fallback screen: a load or subscription error must never end as a blank page.
 * A coded error explains itself in French; the rest admits to being unexpected and leaves
 * two exits — retry, or go back home.
 */
export function ErrorScreen({ error, reset }: { error: unknown; reset?: () => void }) {
  const router = useRouter();
  const expected = errorMessage(error);
  const message = expected ?? fr.unexpectedError;
  useEffect(() => {
    if (expected !== null) return;
    unexpected(error);
    void checkEdition();
  }, [error, expected]);

  return (
    <ScreenFrame kicker={fr.errorScreen.kicker} title={fr.errorScreen.title} message={message}>
      <button
        type="button"
        onClick={() => {
          // Un onglet d'avant un déploiement relirait la même vue avec le même code : recharger.
          if (isStale()) {
            window.location.reload();
            return;
          }
          reset?.();
          void router.invalidate();
        }}
        className="flex-1 cursor-pointer border border-[var(--ink)] bg-[var(--ink)] py-[10px] text-[10px] tracking-[.2em] text-[var(--paper)] uppercase hover:bg-[var(--interaction)]"
      >
        {fr.errorScreen.retry}
      </button>
    </ScreenFrame>
  );
}

/** The default for an address no route answers: nothing to retry, only the way back. */
export function NotFoundScreen() {
  return (
    <ScreenFrame
      kicker={fr.notFoundScreen.kicker}
      title={fr.notFoundScreen.title}
      message={fr.notFoundScreen.message}
    />
  );
}

function ScreenFrame({
  kicker,
  title,
  message,
  children,
}: {
  kicker: string;
  title: string;
  message: string;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  /** No way out is read behind the entrance's veil: the board it waits for will not come. */
  useEffect(dismissEntrance, []);

  return (
    <div className="flex h-full items-center justify-center bg-[var(--desk)] px-6">
      <div className="hud paper-grain w-[520px] max-w-full border border-[var(--ink)] px-[30px] pt-[22px] pb-6 text-center">
        <p className="text-[10px] tracking-[.2em] text-[var(--ink-soft)] uppercase">{kicker}</p>
        <h1 className="mt-3 border-t-2 border-b border-[var(--ink)] py-3 font-(family-name:--font-display) text-[26px] leading-none font-extrabold tracking-[.03em] text-[var(--ink)] uppercase">
          {title}
        </h1>
        <p className="mt-4 text-[13px] leading-[1.55] text-[var(--ink)]">{message}</p>
        <div className="mt-5 flex gap-2">
          {children}
          <button
            type="button"
            onClick={() => void navigate({ to: '/accueil' })}
            className="flex-1 cursor-pointer border border-[var(--ink)] py-[10px] text-[10px] tracking-[.2em] text-[var(--ink)] uppercase hover:bg-[var(--ink)] hover:text-[var(--paper)]"
          >
            {fr.errorScreen.backHome}
          </button>
        </div>
      </div>
    </div>
  );
}
