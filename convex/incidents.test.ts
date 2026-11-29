import { convexTest } from 'convex-test';
import { describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import { INCIDENTS_PER_HOUR, INCIDENT_MESSAGE_CHARS, INCIDENT_RETENTION_MS } from './incidents';
import schema from './schema';
import { signIn } from './seats.fixture';
import { modules } from './test.setup';

const boot = () => convexTest({ schema, modules, transactionLimits: true });

const failure = {
  build: 'abc',
  stale: false,
  fn: 'constructions:start',
  path: '/plateau',
  message: '[CONVEX M(constructions:start)] Server Error\nArgumentValidationError: …',
};

describe('le compte rendu d’un échec imprévu', () => {
  it('garde la cause, la fonction et l’édition de l’onglet', async () => {
    const t = boot();
    const token = await signIn(t, 'Pierre');
    await t.mutation(api.incidents.report, { token, ...failure, stale: true });

    const [row] = await t.query(internal.incidents.recent, {});
    expect(row).toMatchObject({
      who: 'Pierre',
      build: 'abc',
      stale: true,
      fn: 'constructions:start',
      path: '/plateau',
      message: failure.message,
    });
  });

  it('ne laisse rien d’une session inconnue, sans rien refuser', async () => {
    const t = boot();
    await t.mutation(api.incidents.report, { token: 'personne', ...failure });
    expect(await t.query(internal.incidents.recent, {})).toEqual([]);
  });

  it('se tait au-delà du plafond horaire, et coupe un message trop long', async () => {
    const t = boot();
    const token = await signIn(t, 'Pierre');
    for (let n = 0; n < INCIDENTS_PER_HOUR + 5; n++)
      await t.mutation(api.incidents.report, { token, ...failure, message: 'x'.repeat(5_000) });

    const rows = await t.query(internal.incidents.recent, {});
    expect(rows).toHaveLength(INCIDENTS_PER_HOUR);
    expect(rows[0]!.message).toHaveLength(INCIDENT_MESSAGE_CHARS);
  });

  it('oublie les lignes du compte plus vieilles qu’une semaine', async () => {
    vi.useFakeTimers();
    try {
      const t = boot();
      const token = await signIn(t, 'Pierre');
      await t.mutation(api.incidents.report, { token, ...failure, message: 'ancien' });
      vi.advanceTimersByTime(INCIDENT_RETENTION_MS + 1);
      await t.mutation(api.incidents.report, { token, ...failure, message: 'récent' });

      const rows = await t.run((ctx) => ctx.db.query('incidents').collect());
      expect(rows.map((row) => row.message)).toEqual(['récent']);
    } finally {
      vi.useRealTimers();
    }
  });
});
