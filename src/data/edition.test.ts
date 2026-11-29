import { describe, expect, it } from 'vitest';
import { BUILD_ID, checkEdition, isStale, onStale, servedBuild } from './edition';
import { functionOf } from './incidents';

const serving = (body: string, ok = true) =>
  (async () => new Response(body, { status: ok ? 200 : 404 })) as unknown as typeof fetch;

describe('l’édition servie', () => {
  it('se lit dans version.json, et rien d’illisible ne compte', async () => {
    expect(await servedBuild(serving('{"build":"x1"}'))).toBe('x1');
    expect(await servedBuild(serving('<!doctype html>'))).toBeNull();
    expect(await servedBuild(serving('{}', false))).toBeNull();
  });

  it('ne rend pas périmé un onglet de la même édition, ni un serveur muet', async () => {
    expect(await checkEdition(serving(JSON.stringify({ build: BUILD_ID })))).toBe(false);
    expect(await checkEdition(serving('<!doctype html>'))).toBe(false);
  });

  it('rend périmé, une fois pour toutes, un onglet d’une autre édition', async () => {
    let told = 0;
    onStale(() => told++);
    expect(await checkEdition(serving('{"build":"plus-recente"}'))).toBe(true);
    expect(await checkEdition(serving(JSON.stringify({ build: BUILD_ID })))).toBe(true);
    expect(isStale()).toBe(true);
    expect(told).toBe(1);
  });
});

it('lit la fonction en échec dans le préfixe du client Convex', () => {
  expect(functionOf('[CONVEX M(constructions:start)] [Request ID: 1] Server Error')).toBe(
    'constructions:start',
  );
  expect(functionOf('[CONVEX Q(view:playerView)] Server Error')).toBe('view:playerView');
  expect(functionOf('TypeError: x is undefined')).toBeUndefined();
});
