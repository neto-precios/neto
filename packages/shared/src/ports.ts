/** Reloj inyectable: las pruebas nunca usan la hora real (principio II). */
export interface Clock {
  now(): number;
}

/** Generador de IDs inyectable para que las pruebas sean deterministas. */
export interface IdGenerator {
  next(): string;
}
