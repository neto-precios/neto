import type { Clock, IdGenerator } from "@neto/shared";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function encode(value: number, length: number): string {
  let out = "";
  let rest = value;
  for (let i = 0; i < length; i++) {
    out = (ALPHABET[rest % 32] ?? "0") + out;
    rest = Math.floor(rest / 32);
  }
  return out;
}

/** ULID: 48 bits de tiempo + 80 bits aleatorios, ordenable por fecha de recepción. */
export function ulidGenerator(clock: Clock): IdGenerator {
  return {
    next() {
      const random = crypto.getRandomValues(new Uint8Array(16));
      const tail = Array.from(random, (byte) => ALPHABET[byte % 32]).join("");
      return encode(clock.now(), 10) + tail;
    },
  };
}
