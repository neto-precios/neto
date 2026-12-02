export interface Env {
  DB: D1Database;
  ADMIN_TOKEN: string;
  /** Orígenes de la extensión permitidos por CORS, separados por comas. */
  ALLOWED_ORIGINS: string;
}
