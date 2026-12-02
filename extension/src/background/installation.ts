/**
 * Identificador de instalación: UUID v4 aleatorio sin relación con ninguna cuenta (R9). Solo viaja
 * en `POST /v1/observations`; el content script nunca lo ve.
 */
export const generateInstallationId = (): string => crypto.randomUUID();
