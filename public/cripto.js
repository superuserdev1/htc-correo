/**
 * Cifrado de los correos. Lo usan el Worker (para cerrar) y el navegador (para abrir).
 *
 * El navegador crea un par de claves P-256 y solo manda la pública. Por cada
 * dato, el Worker crea otro par de un solo uso, acuerda un secreto (ECDH), saca
 * de él una clave AES-256-GCM (HKDF-SHA-256) y tira la suya. Desde ese momento
 * solo puede abrirlo quien tenga la clave privada, que no sale del navegador.
 *
 * Formato: versión (1 byte) | clave pública de un solo uso (65) | iv (12) | cifrado
 */
const CURVA = { name: "ECDH", namedCurve: "P-256" };
const VERSION = 1;
const txt = new TextEncoder();

export const aB64 = (datos) => {
  const b = new Uint8Array(datos);
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const deB64 = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** La clave privada se crea como no extraíble: ni siquiera esta página puede leerla. */
export async function crearClaves() {
  const par = await crypto.subtle.generateKey(CURVA, false, ["deriveBits"]);
  return { privada: par.privateKey, publica: aB64(await crypto.subtle.exportKey("raw", par.publicKey)) };
}

async function claveAes(privada, publicaAjena, efimera, destino, uso) {
  const secreto = await crypto.subtle.deriveBits({ name: "ECDH", public: publicaAjena }, privada, 256);
  const base = await crypto.subtle.importKey("raw", secreto, "HKDF", false, ["deriveKey"]);
  const info = new Uint8Array([...txt.encode("htc-correo/1"), ...efimera, ...destino]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info },
    base, { name: "AES-GCM", length: 256 }, false, [uso]
  );
}

const importar = (raw) => crypto.subtle.importKey("raw", raw, CURVA, false, []);

/** `contexto` ata el cifrado a su buzón, su mensaje y su parte: no se pueden intercambiar. */
export async function cerrar(publicaB64, objeto, contexto) {
  const destino = deB64(publicaB64);
  const par = await crypto.subtle.generateKey(CURVA, true, ["deriveBits"]);
  const efimera = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const clave = await claveAes(par.privateKey, await importar(destino), efimera, destino, "encrypt");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: txt.encode(contexto) }, clave, txt.encode(JSON.stringify(objeto))
  ));
  const sobre = new Uint8Array(78 + cifrado.length);
  sobre[0] = VERSION;
  sobre.set(efimera, 1);
  sobre.set(iv, 66);
  sobre.set(cifrado, 78);
  return sobre;
}

export async function abrir(privada, publicaB64, sobre, contexto) {
  const s = new Uint8Array(sobre);
  if (s[0] !== VERSION || s.length < 94) throw new Error("Formato desconocido");
  const efimera = s.slice(1, 66);
  const clave = await claveAes(privada, await importar(efimera), efimera, deB64(publicaB64), "decrypt");
  const claro = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: s.slice(66, 78), additionalData: txt.encode(contexto) }, clave, s.slice(78)
  );
  return JSON.parse(new TextDecoder().decode(claro));
}
