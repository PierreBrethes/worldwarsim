/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import tailwind from '@tailwindcss/vite';
import { TanStackRouterVite } from '@tanstack/router-plugin/vite';
import { fileURLToPath, URL } from 'node:url';

// Les tests datent leurs scénarios à l'heure locale du poste, le serveur compte en UTC : on
// fixe le fuseau avant que les workers de vitest ne naissent (voir `convex/invariants.test.ts`).
process.env.TZ = 'UTC';

// `og:image` doit être absolue et `index.html` ne sait pas se replier seul : une variable
// absente laisserait `%VITE_PUBLIC_ORIGIN%` en clair dans la page servie.
process.env.VITE_PUBLIC_ORIGIN ||= 'https://wws.pierrebrethes.cloud';

// **L'édition du build** : un onglet resté ouvert garde son JavaScript après un déploiement et
// parle aux nouvelles fonctions avec les arguments d'avant (`src/data/edition.ts`). Le même
// identifiant part dans le bundle et dans `version.json`, que l'onglet relit pour se savoir périmé.
process.env.VITE_BUILD_ID ||= Date.now().toString(36);
const buildId = process.env.VITE_BUILD_ID;

// `npm run banc:client` (#189) : le build de profilage de React, qui chronomètre chaque rendu, et
// les noms de fonctions gardés, pour lire quel composant a rendu, et les cartes de source.
const bench = process.env.VITE_BANC === '1';

export default defineConfig({
  plugins: [
    // Un `*.test.tsx` sous src/routes/ n'est pas une route : le plugin le signale à chaque
    // exécution, et le préfixer d'un tiret mettrait le test loin du fichier qu'il teste.
    TanStackRouterVite({ routeFileIgnorePattern: '\\.test\\.tsx?$', autoCodeSplitting: true }),
    react(),
    babel({ presets: [reactCompilerPreset({ target: '19' })] }),
    tailwind(),
    {
      name: 'wws-edition',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ build: buildId }),
        });
      },
    },
  ],
  // Les figurines sculptées dans Claude Design arrivent en GLB, importées comme les planches.
  assetsInclude: ['**/*.glb'],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      ...(bench && { 'react-dom/client': 'react-dom/profiling' }),
    },
  },
  build: {
    sourcemap: bench,
    rollupOptions: {
      output: {
        keepNames: bench,
        // three pèse plus que tout le reste de la route : seul, il se met en cache entre deux
        // livraisons du jeu, qui ne le changent pas.
        manualChunks: (id) => (id.includes('/node_modules/three/') ? 'three' : undefined),
      },
    },
  },
  // Le dépôt vit sur /mnt/c : inotify ne traverse pas le pont WSL2, aucun événement de
  // fichier n'arrive. Sans scrutation, le HMR est muet et il faut relancer le serveur.
  // Ailleurs (macOS, ext4 natif) les événements arrivent, et scruter tout le dépôt toutes les
  // 300 ms ne ferait que chauffer le poste.
  server: {
    watch: process.cwd().startsWith('/mnt/') ? { usePolling: true, interval: 300 } : {},
  },
  test: {
    server: { deps: { inline: ['convex-test'] } },
    projects: [
      {
        extends: true,
        test: { name: 'convex', include: ['convex/**/*.test.ts'], environment: 'edge-runtime' },
      },
      // `npm run bots:serie` (#652) : une Mondiale de bots entière, jamais dans `npm run test`.
      ...(process.env.BOTS_SERIE
        ? [
            {
              extends: true as const,
              test: {
                name: 'simulation',
                include: ['convex/**/*.sim.ts'],
                environment: 'edge-runtime' as const,
              },
            },
          ]
        : []),
      {
        extends: true,
        test: {
          name: 'front',
          exclude: ['convex/**', 'e2e/**', 'node_modules/**', '.claude/**', 'brag-output/**'],
        },
      },
    ],
  },
});
