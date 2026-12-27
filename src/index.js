import { aB64, deB64 } from "../public/cripto.js";
import { buzon, esBuzon, nombreNuevo, prefijoValido, sha256 } from "./comun.js";
import { recibir } from "./recibir.js";

export { Buzon } from "./buzon.js";

const MAX_PETICION = 8_000;
const HORAS = new Set([1, 6, 24]);
const LLAVE = /^[A-Za-z0-9_-]{43}$/;
const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const ESTADO = { caducado: 404, no_existe: 404, denegado: 403 };
const TURNSTILE = "https://challenges.cloudflare.com";

const COMUNES = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "strict-transport-security": "max-age=31536000",
  "cross-origin-opener-policy": "same-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
};

const json = (cuerpo, status = 200) => Response.json(cuerpo, {
  status,
  headers: { ...COMUNES, "cache-control": "no-store", "x-robots-tag": "noindex, nofollow",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'" }
});

const horaMs = (env) => Number(env.SEGUNDOS_HORA || 3600) * 1000;

/** Sirve una página con sus cabeceras. Las imágenes de fuera quedan bloqueadas también dentro de los correos. */
async function pagina(request, env, ruta) {
  const url = new URL(request.url);
  const r = await env.ASSETS.fetch(new Request(new URL(ruta ?? url.pathname, url), { method: request.method, headers: request.headers }));
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(COMUNES)) h.set(k, v);
  const captcha = env.TURNSTILE_CLAVE_WEB ? ` ${TURNSTILE}` : "";
  h.set("content-security-policy", [
    "default-src 'none'", `script-src 'self'${captcha}`, "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
    "font-src 'self'", `connect-src 'self' wss://${url.host}`, "manifest-src 'self'",
    `frame-src ${captcha.trim() || "'none'"}`, "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"
  ].join("; "));
  if (env.INDEXAR !== "true" || ruta) h.set("x-robots-tag", "noindex, nofollow");
  return new Response(r.body, { status: r.status, headers: h });
}

async function leerPeticion(request) {
  if (!(request.headers.get("content-type") || "").startsWith("application/json") || !request.body) return null;
  const lector = request.body.getReader();
  const trozos = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PETICION) { await lector.cancel(); return null; }
    trozos.push(value);
  }
  try {
    const p = JSON.parse(await new Blob(trozos).text());
    return p && typeof p === "object" && !Array.isArray(p) ? p : null;
  } catch { return null; }
}

async function claveValida(publica) {
  if (typeof publica !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(publica)) return false;
  try {
    await crypto.subtle.importKey("raw", deB64(publica), { name: "ECDH", namedCurve: "P-256" }, false, []);
    return true;
  } catch { return false; }
}

async function esPersona(env, respuesta, ip) {
  if (!env.TURNSTILE_CLAVE_WEB) return true;
  if (!env.TURNSTILE_SECRETO || typeof respuesta !== "string" || respuesta.length > 2048) return false;
  const r = await fetch(`${TURNSTILE}/turnstile/v0/siteverify`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRETO, response: respuesta, remoteip: ip })
  });
  return r.ok && (await r.json()).success === true;
}

async function crear(p, env, ip) {
  if (env.CREACION_ACTIVA !== "true") return json({ error: "desactivado" }, 503);
  const prefijo = p.prefijo ? String(p.prefijo).toLowerCase() : "";
  if (prefijo && !prefijoValido(prefijo)) return json({ error: "prefijo" }, 400);
  if (!HORAS.has(p.horas) || !(await claveValida(p.publica))) return json({ error: "peticion" }, 400);
  if (!(await esPersona(env, p.captcha, ip))) return json({ error: "captcha" }, 403);

  const llave = aB64(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await sha256(llave);
  const ahora = Date.now();
  const datos = { publica: p.publica, hash, exp: ahora + p.horas * horaMs(env), tope: ahora + 24 * horaMs(env) };
  for (let i = 0; i < 3; i++) {
    const nombre = nombreNuevo(prefijo);
    if (await buzon(env, nombre).crear(datos)) {
      return json({ buzon: nombre, direccion: `${nombre}@${env.DOMINIO_CORREO}`, llave, exp: datos.exp, tope: datos.tope, ahora }, 201);
    }
  }
  return json({ error: "servidor" }, 500);
}

/** Solo para HardToCrack: retira una dirección denunciada. Necesita el secreto LLAVE_ADMIN. */
async function retirar(p, env, request) {
  const dada = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  const activa = typeof env.LLAVE_ADMIN === "string" && env.LLAVE_ADMIN.length >= 32;
  if (!activa || (await sha256(dada)) !== (await sha256(env.LLAVE_ADMIN))) return json({ error: "no_existe" }, 404);
  const nombre = String(p.direccion || "").toLowerCase().split("@")[0].split("+")[0];
  if (!esBuzon(nombre)) return json({ error: "peticion" }, 400);
  const r = await buzon(env, nombre).retirar();
  return json(r, r.error ? 404 : 200);
}

async function api(request, env, url) {
  const accion = url.pathname.slice(5);
  const ip = request.headers.get("cf-connecting-ip") || "local";

  if (accion === "config" && request.method === "GET") {
    return json({ dominio: env.DOMINIO_CORREO, captcha: env.TURNSTILE_CLAVE_WEB || null, activo: env.CREACION_ACTIVA === "true" });
  }

  const limite = accion === "crear" ? env.LIMITE_CREAR : env.LIMITE_LEER;
  if (!(await limite.limit({ key: ip })).success) return json({ error: "limite" }, 429);

  if (accion === "vivo") {
    // El navegador no deja poner cabeceras en un WebSocket: la llave va como subprotocolo, nunca en la dirección.
    const [protocolo, llave] = (request.headers.get("sec-websocket-protocol") || "").split(",").map((s) => s.trim());
    const nombre = url.searchParams.get("b") || "";
    const mismoSitio = request.headers.get("origin") === url.origin;
    if (request.headers.get("upgrade") !== "websocket" || protocolo !== "htc-correo" || !mismoSitio ||
        !esBuzon(nombre) || !LLAVE.test(llave || "")) return json({ error: "peticion" }, 400);
    return buzon(env, nombre).fetch("https://buzon/vivo", {
      headers: { upgrade: "websocket", "x-hash": await sha256(llave) }
    });
  }

  if (request.method !== "POST") return json({ error: "metodo" }, 405);
  const p = await leerPeticion(request);
  if (!p) return json({ error: "peticion" }, 400);
  if (accion === "crear") return crear(p, env, ip);
  if (accion === "retirar") return retirar(p, env, request);

  const llave = (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  if (typeof p.buzon !== "string" || !esBuzon(p.buzon) || !LLAVE.test(llave)) return json({ error: "peticion" }, 400);
  const b = buzon(env, p.buzon);
  const hash = await sha256(llave);
  const conCorreo = accion === "correo" || accion === "borrar-correo";
  if (conCorreo && !UUID.test(String(p.id))) return json({ error: "peticion" }, 400);

  let r;
  if (accion === "lista") {
    r = await b.lista(hash);
    if (!r.error) r = { ...r, ahora: Date.now(), correos: r.correos.map((c) => ({ ...c, cabecera: aB64(c.cabecera) })) };
  } else if (accion === "correo") {
    r = await b.cuerpo(hash, p.id);
    if (!r.error) return new Response(r.cuerpo, { headers: { ...COMUNES, "content-type": "application/octet-stream", "cache-control": "no-store" } });
  } else if (accion === "borrar-correo") r = await b.borrarCorreo(hash, p.id);
  else if (accion === "ampliar") r = { ...(await b.ampliar(hash, horaMs(env))), ahora: Date.now() };
  else if (accion === "borrar") r = await b.borrar(hash);
  else return json({ error: "no_existe" }, 404);
  return json(r, r.error ? ESTADO[r.error] || 500 : 200);
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
      // En el dominio de las direcciones solo hay una página informativa.
      if (url.hostname !== env.WEB_HOST && !local) {
        return url.pathname === "/" ? await pagina(request, env, "/dominio") : json({ error: "no_existe" }, 404);
      }
      if (url.pathname.startsWith("/api/")) return await api(request, env, url);
      // Como en las notas: «/?lang=en» también vale.
      if (url.pathname === "/" && url.searchParams.get("lang") === "en") {
        return new Response(null, { status: 302, headers: { ...COMUNES, location: "/en" } });
      }
      return await pagina(request, env);
    } catch (e) {
      // Solo se ve en directo con «npx wrangler tail»; no se guarda en ningún sitio.
      console.error("Error interno:", e?.message);
      return json({ error: "servidor" }, 500);
    }
  },

  // Si algo falla aquí, el error se deja pasar a propósito: el servidor del remitente lo reintenta.
  async email(message, env) {
    await recibir(message, env);
  }
};
