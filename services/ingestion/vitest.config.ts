import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Un processus par fichier, pas un thread : le moteur natif de Prisma,
    // initialisé dans un thread que vitest arrête (requête encore en cours à la
    // fin d'un fichier), panique et tue tout le run (code 134, « Failed to
    // deserialize constructor options », PendingException). Intermittent en CI
    // depuis le 06/12 ; reproduit en local 3 fois sur 13 en threads, jamais en
    // forks, qui sont en outre plus rapides ici.
    pool: 'forks',
    include: ['src/**/*.test.ts'],
    exclude: ['node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/**/*.d.ts',
        'src/index.ts',
        'src/cli.ts',
      ],
    },
    testTimeout: 10000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
