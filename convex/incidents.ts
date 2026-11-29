import { v } from 'convex/values';
import { internalQuery, mutation } from './_generated/server';
import { accountOf } from './seats';

/** Une boucle de rendu qui échoue ne doit pas remplir la table : au-delà, on a déjà compris. */
export const INCIDENTS_PER_HOUR = 30;
/** Un message de Convex porte l'objet refusé en entier : la tête suffit à nommer la cause. */
export const INCIDENT_MESSAGE_CHARS = 2_000;
/** Assez pour lire une semaine de parties ; au-delà, la ligne a servi ou ne servira plus. */
export const INCIDENT_RETENTION_MS = 7 * 24 * 3_600_000;

/**
 * **Le compte rendu d'un échec imprévu**, envoyé par le client (`src/data/incidents.ts`). Il ne
 * rend jamais d'erreur : un rapport qui échouerait se rapporterait lui-même. Une session inconnue
 * ne laisse rien, la table ne s'ouvre pas à qui n'a pas de compte.
 */
export const report = mutation({
  args: {
    token: v.string(),
    build: v.string(),
    stale: v.boolean(),
    fn: v.optional(v.string()),
    path: v.string(),
    message: v.string(),
  },
  handler: async (ctx, { token, build, stale, fn, path, message }) => {
    const account = await accountOf(ctx, token);
    if (!account) return;
    // La table se borne à chaque écriture : les vieilles lignes du compte partent avec lui.
    const expired = await ctx.db
      .query('incidents')
      .withIndex('byAccount', (q) =>
        q.eq('accountId', account._id).lt('_creationTime', Date.now() - INCIDENT_RETENTION_MS),
      )
      .take(INCIDENTS_PER_HOUR);
    for (const row of expired) await ctx.db.delete(row._id);
    const since = Date.now() - 3_600_000;
    const recent = await ctx.db
      .query('incidents')
      .withIndex('byAccount', (q) => q.eq('accountId', account._id).gt('_creationTime', since))
      .take(INCIDENTS_PER_HOUR);
    if (recent.length >= INCIDENTS_PER_HOUR) return;
    await ctx.db.insert('incidents', {
      accountId: account._id,
      build: build.slice(0, 40),
      stale,
      ...(fn !== undefined && { fn: fn.slice(0, 120) }),
      path: path.slice(0, 200),
      message: message.slice(0, INCIDENT_MESSAGE_CHARS),
    });
  },
});

/** `npx convex run incidents:recent '{"hours":24}'` : les derniers échecs, les plus récents d'abord. */
export const recent = internalQuery({
  args: { hours: v.optional(v.number()) },
  handler: async (ctx, { hours }) => {
    const since = Date.now() - (hours ?? 24) * 3_600_000;
    const rows = await ctx.db
      .query('incidents')
      .withIndex('by_creation_time', (q) => q.gt('_creationTime', since))
      .order('desc')
      .take(200);
    return Promise.all(
      rows.map(async (row) => ({
        at: new Date(row._creationTime).toISOString(),
        who: (await ctx.db.get(row.accountId))?.nickname ?? null,
        build: row.build,
        stale: row.stale,
        fn: row.fn ?? null,
        path: row.path,
        message: row.message,
      })),
    );
  },
});
