import { applyD1Migrations, env } from "cloudflare:test";

// Cada archivo de prueba parte de una D1 local con todas las migraciones aplicadas.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
