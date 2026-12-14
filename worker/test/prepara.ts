import { applyD1Migrations, env } from 'cloudflare:test';

// Ogni file di test parte con l'archivio vuoto e le tabelle create dalle migrazioni.
await applyD1Migrations(env.DB, (env as unknown as { MIGRAZIONI: Parameters<typeof applyD1Migrations>[1] }).MIGRAZIONI);
