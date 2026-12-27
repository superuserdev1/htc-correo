/** Nombres de buzón y acceso a su Durable Object. */

// Sin 0/o, 1/l/i: se pueden dictar sin confundirse.
const LETRAS = "23456789abcdefghjkmnpqrstuvwxyz";
const BUZON = /^(?:[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?\.[2-9a-hjkmnp-z]{8}|[2-9a-hjkmnp-z]{10})$/;
const PREFIJO = /^[a-z0-9](?:[a-z0-9-]{0,18}[a-z0-9])?$/;
const RESERVADOS = /^(?:abus[eo]|admin|administra.*|banco.*|contact[o]?|hardtocrack.*|hostmaster|htc.*|info|noreply|no-reply|postmaster|root|security|seguridad|soporte|support|webmaster)$/;

export const esBuzon = (nombre) => BUZON.test(nombre);
export const prefijoValido = (p) => PREFIJO.test(p) && !RESERVADOS.test(p);

function azar(largo) {
  let s = "";
  while (s.length < largo) {
    for (const b of crypto.getRandomValues(new Uint8Array(largo * 2))) {
      // 248 = 31 × 8: se descarta el resto para que todas las letras salgan por igual.
      if (b < 248 && s.length < largo) s += LETRAS[b % 31];
    }
  }
  return s;
}

/**
 * Aunque se elija el principio, el final siempre es aleatorio. Así nadie puede
 * adivinar un buzón ni quedarse después con la dirección que usó otra persona.
 */
export const nombreNuevo = (prefijo) => (prefijo ? `${prefijo}.${azar(8)}` : azar(10));

export function buzon(env, nombre) {
  const espacio = env.JURISDICCION ? env.BUZONES.jurisdiction(env.JURISDICCION) : env.BUZONES;
  return espacio.getByName(nombre);
}

export async function sha256(texto) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
