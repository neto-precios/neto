/**
 * Registro estructurado y sin datos personales (principio V): un nombre de evento estable y
 * campos de diagnóstico (operación, motivo, estado HTTP), nunca URLs completas ni IDs de usuario.
 */
export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, data?: Record<string, unknown>): void;
}

const format = (event: string, data?: Record<string, unknown>) =>
  JSON.stringify({ source: "neto", event, ...data });

export const consoleLogger: Logger = {
  info: (event, data) => console.info(format(event, data)),
  warn: (event, data) => console.warn(format(event, data)),
  error: (event, data) => console.error(format(event, data)),
};
