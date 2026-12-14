import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Due gruppi di test, tutti in locale e senza account Cloudflare:
// - "workers": dentro il vero motore dei Workers (workerd), con un archivio D1 locale;
// - "node": la cifratura delle notifiche confrontata con una libreria indipendente (http_ece).
export default defineConfig(async () => {
  const migrazioni = await readD1Migrations('./migrations');
  return {
    test: {
      projects: [
        {
          plugins: [
            cloudflareTest({
              wrangler: { configPath: './wrangler.toml' },
              miniflare: { bindings: { MIGRAZIONI: migrazioni } },
            }),
          ],
          test: { name: 'workers', setupFiles: ['./test/prepara.ts'], include: ['test/*.test.ts'] },
        },
        { test: { name: 'node', environment: 'node', include: ['test/node/*.test.ts'] } },
      ],
    },
  };
});
