/** Arranca el servicio en local y lo prueba de principio a fin, con correos de verdad. */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { abrir, crearClaves, deB64 } from "../public/cripto.js";

const PUERTO = 8899, BASE = `http://localhost:${PUERTO}`;
const LLAVE_ADMIN = "solo-para-pruebas-solo-para-pruebas-1234";
let proceso;
const datos = mkdtempSync(join(tmpdir(), "htc-correo-"));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  proceso = spawn(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "dev", "--port", String(PUERTO), "--persist-to", datos,
    // Una «hora» dura 6 segundos en las pruebas.
    "--var", "JURISDICCION:", "--var", "REENVIO_ABUSO:", "--var", "SEGUNDOS_HORA:6", "--var", `LLAVE_ADMIN:${LLAVE_ADMIN}`], { stdio: "pipe" });
  let salida = "";
  proceso.stdout.on("data", (d) => { salida += d; });
  proceso.stderr.on("data", (d) => { salida += d; });
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${BASE}/api/config`)).ok) return; } catch { /* aún arrancando */ }
    await espera(500);
  }
  throw new Error(`No arranca:\n${salida}`);
});
after(async () => { proceso?.kill(); await espera(800); rmSync(datos, { recursive: true, force: true, maxRetries: 5 }); });

let turno = 0;
const pedir = (accion, cuerpo, llave) => fetch(`${BASE}/api/${accion}`, {
  method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": `10.0.0.${++turno % 250}`, ...(llave && { authorization: `Bearer ${llave}` }) },
  body: JSON.stringify(cuerpo)
});
async function nuevo(extra = {}) {
  const claves = await crearClaves();
  const r = await pedir("crear", { publica: claves.publica, horas: 1, ...extra });
  assert.equal(r.status, 201, await r.clone().text());
  return { ...claves, ...(await r.json()) };
}
const enviar = (para, { asunto = "Hola", cuerpo = "Tu código es 482913", tipo = "text/plain" } = {}) =>
  fetch(`${BASE}/cdn-cgi/local/email?${new URLSearchParams({ from: "ana@ejemplo.com", to: para })}`, {
    method: "POST", body: `From: "Ana" <ana@ejemplo.com>\r\nTo: ${para}\r\nSubject: ${asunto}\r\nMessage-ID: <${Math.random()}@ejemplo.com>\r\nContent-Type: ${tipo}; charset=utf-8\r\n\r\n${cuerpo}\r\n`
  });
const lista = async (b) => (await pedir("lista", { buzon: b.buzon }, b.llave)).json();

test("crear, recibir, abrir y borrar un correo", async () => {
  const b = await nuevo({ prefijo: "Ofertas" });
  assert.match(b.direccion, /^ofertas\.[2-9a-z]{8}@miotroemail\.com$/);
  assert.ok((await enviar(b.direccion)).ok);
  assert.ok((await enviar(b.direccion.toUpperCase().replace("@", "+tienda@"), { asunto: "Segundo" })).ok);
  const { correos } = await lista(b);
  assert.equal(correos.length, 2);
  const c = correos[1];
  const cab = await abrir(b.privada, b.publica, deB64(c.cabecera), `${b.buzon}|${c.id}|cabecera`);
  assert.equal(cab.asunto, "Hola"); assert.equal(cab.codigo, "482913"); assert.equal(cab.de.correo, "ana@ejemplo.com");
  const crudo = await (await pedir("correo", { buzon: b.buzon, id: c.id }, b.llave)).arrayBuffer();
  assert.ok(!Buffer.from(crudo).includes("482913"), "lo que sale del servicio va cifrado");
  assert.equal((await abrir(b.privada, b.publica, crudo, `${b.buzon}|${c.id}|cuerpo`)).texto, "Tu código es 482913");
  assert.equal((await pedir("borrar-correo", { buzon: b.buzon, id: c.id }, b.llave)).status, 200);
  assert.equal((await lista(b)).correos.length, 1);
});

test("sin la llave no se entra ni se borra", async () => {
  const b = await nuevo(), otro = await nuevo();
  for (const accion of ["lista", "ampliar", "borrar"]) assert.equal((await pedir(accion, { buzon: b.buzon }, otro.llave)).status, 403, accion);
  assert.equal((await pedir("lista", { buzon: b.buzon })).status, 400);
  assert.equal((await lista(b)).correos.length, 0);
});

test("rechaza direcciones que no existen, correos enormes y buzones llenos", async () => {
  const b = await nuevo({ horas: 24 });
  assert.ok(!(await enviar("k7m2x9qd4r@miotroemail.com")).ok);
  assert.ok(!(await enviar("abuse@miotroemail.com")).ok);
  assert.ok(!(await enviar(b.direccion, { cuerpo: ("x".repeat(998) + "\r\n").repeat(3300) })).ok);
  const r = []; for (let i = 0; i < 25; i++) r.push((await enviar(b.direccion)).ok);
  assert.ok(r.slice(0, 15).every(Boolean) && !r.at(-1), "frena una avalancha de correos");
});

test("peticiones incorrectas", async () => {
  const { publica } = await crearClaves();
  for (const p of [{ publica, horas: 5 }, { publica: "x", horas: 1 }, { publica: "A".repeat(87), horas: 1 }, { publica, horas: 1, prefijo: "admin" }, []]) {
    assert.equal((await pedir("crear", p)).status, 400, JSON.stringify(p));
  }
  assert.equal((await pedir("nada", { buzon: "k7m2x9qd4r" }, "a".repeat(43))).status, 404);
  assert.equal((await fetch(`${BASE}/api/lista`)).status, 405);
});

test("limita la creación por IP", async () => {
  const { publica } = await crearClaves();
  const estados = [];
  for (let i = 0; i < 15; i++) estados.push((await fetch(`${BASE}/api/crear`, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "10.9.9.9" }, body: JSON.stringify({ publica, horas: 1 }) })).status);
  assert.ok(estados.includes(429), estados.join());
});

test("avisa en directo, caduca solo y deja de recibir", async () => {
  const b = await nuevo();
  const ws = new WebSocket(`ws://localhost:${PUERTO}/api/vivo?b=${b.buzon}`, { protocols: ["htc-correo", b.llave], headers: { origin: BASE } });
  const eventos = [];
  await new Promise((bien, mal) => { ws.onopen = bien; ws.onerror = () => mal(new Error("sin conexión en directo")); });
  ws.onmessage = (e) => eventos.push(e.data);
  await enviar(b.direccion); await espera(300);
  assert.deepEqual(eventos, ["nuevo"]);
  for (let i = 0; i < 48 && eventos.length < 2; i++) await espera(250);
  assert.deepEqual(eventos, ["nuevo", "caducado"]);
  ws.close();
  assert.equal((await pedir("lista", { buzon: b.buzon }, b.llave)).status, 404);
  assert.ok(!(await enviar(b.direccion)).ok);
});

test("ampliar respeta el tope de 24 horas", async () => {
  const b = await nuevo();
  await espera(1500);
  const r = await (await pedir("ampliar", { buzon: b.buzon }, b.llave)).json();
  assert.ok(r.exp > b.exp && r.exp <= b.tope);
  const largo = await nuevo({ horas: 24 });
  assert.equal((await (await pedir("ampliar", { buzon: largo.buzon }, largo.llave)).json()).exp, largo.tope);
});

test("borrar y retirar por abuso", async () => {
  const b = await nuevo();
  assert.equal((await pedir("borrar", { buzon: b.buzon }, b.llave)).status, 200);
  assert.equal((await pedir("lista", { buzon: b.buzon }, b.llave)).status, 404);
  const c = await nuevo();
  assert.equal((await pedir("retirar", { direccion: c.direccion }, "x".repeat(40))).status, 404);
  assert.equal((await pedir("retirar", { direccion: c.direccion }, LLAVE_ADMIN)).status, 200);
  assert.equal((await pedir("lista", { buzon: c.buzon }, c.llave)).status, 404);
});

test("páginas y cabeceras", async () => {
  for (const ruta of ["/", "/privacidad", "/condiciones", "/abuso", "/en", "/en/privacy", "/en/terms", "/en/abuse"]) {
    const r = await fetch(BASE + ruta);
    assert.equal(r.status, 200, ruta);
    assert.match(r.headers.get("content-security-policy"), /img-src 'self' data:/);
    assert.equal(r.headers.get("x-robots-tag"), "noindex, nofollow");
  }
  assert.equal((await fetch(`${BASE}/no-existe`)).status, 404);
  const perdida = await fetch(`${BASE}/en/no-existe`);
  assert.equal(perdida.status, 404);
  assert.match(await perdida.text(), /This page doesn’t exist/);
  assert.match((await fetch(`${BASE}/?lang=en`)).url, /\/en$/);
  for (const ruta of ["/", "/privacidad", "/condiciones", "/abuso"]) assert.match(await (await fetch(BASE + ruta)).text(), /<html lang="es">/);
});
