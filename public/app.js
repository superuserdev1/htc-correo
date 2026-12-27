import { abrir, crearClaves, deB64 } from "/cripto.js";
import { marco, preparar } from "/correo.js";
import * as guardado from "/guardado.js";

const $ = (id) => document.getElementById(id);
const TITULO = document.title;
const MENSAJES = {
  limite: "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.",
  desactivado: "Ahora mismo no se pueden crear direcciones nuevas. Vuelve a probar más tarde.",
  prefijo: "Ese principio no vale. Usa letras sin tilde, números o guiones, y evita nombres como «admin» o «soporte».",
  captcha: "No hemos podido comprobar que eres una persona. Vuelve a intentarlo.",
  red: "No hay conexión con el servicio. Comprueba tu internet y vuelve a probar.",
  otro: "Algo ha fallado por nuestra parte. Vuelve a intentarlo."
};

let config = null;
let activo = null;          // { buzon, direccion, llave, exp, tope, privada, publica }
let desfase = 0;            // hora del servidor menos la de este dispositivo
let correos = new Map();
let abierto = null;
let ws = null;
let reintento = 0;
let temporizador = 0;
let captchaId = null;

/* ---------- Servicio ---------- */
class Fallo extends Error { constructor(tipo) { super(tipo); this.tipo = tipo; } }

async function pedir(accion, datos, binario = false) {
  let r;
  try {
    r = await fetch(`/api/${accion}`, {
      method: datos ? "POST" : "GET",
      headers: { ...(datos && { "content-type": "application/json" }), ...(activo && { authorization: `Bearer ${activo.llave}` }) },
      body: datos && JSON.stringify(datos), referrerPolicy: "no-referrer", cache: "no-store"
    });
  } catch { throw new Fallo("red"); }
  if (!r.ok) throw new Fallo((await r.json().catch(() => ({}))).error || "otro");
  return binario ? r.arrayBuffer() : r.json();
}

const mostrarError = (donde, e) => {
  $(donde).textContent = e ? MENSAJES[e.tipo] || MENSAJES.otro : "";
  $(donde).hidden = !e;
};

/* ---------- Pantallas ---------- */
function pantalla(cual) {
  for (const id of ["crear", "buzon", "fin"]) $(id).hidden = id !== cual;
  $("titulo").textContent = cual === "buzon" ? "Tu correo de usar y tirar" : "Un correo para no dar el tuyo";
  $("entradilla").textContent = cual === "buzon"
    ? "Deja esta página abierta: los correos aparecen solos."
    : "Recibe el código o el enlace que te piden y olvídate. Sin registro.";
}

async function terminar(motivo) {
  clearInterval(temporizador);
  const c = ws; ws = null; c?.close();
  activo = null; abierto = null; correos = new Map();
  $("lista").replaceChildren(); $("panel-diseno").replaceChildren(); $("contenido").textContent = "";
  $("direccion").textContent = ""; $("codigo-valor").textContent = ""; $("lista-enlaces").replaceChildren();
  document.title = TITULO;
  if ($("confirmar").open) $("confirmar").close("no");
  await guardado.olvidar();
  $("fin-titulo").textContent = motivo === "borrado" ? "Dirección borrada" : "Se ha acabado el tiempo";
  $("fin-texto").textContent = motivo === "borrado"
    ? "Hemos borrado la dirección, sus correos y la clave de este navegador."
    : "La dirección ha caducado y sus correos se han borrado.";
  pantalla("fin");
  $("fin-titulo").focus();
}

/* ---------- Crear ---------- */
async function cargarCaptcha() {
  if (!config?.captcha || captchaId !== null) return;
  if (!window.turnstile) {
    await new Promise((bien, mal) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.onload = bien; s.onerror = mal;
      document.head.append(s);
    }).catch(() => mostrarError("error-crear", new Fallo("captcha")));
  }
  if (window.turnstile) captchaId = window.turnstile.render("#captcha", { sitekey: config.captcha, theme: "dark", language: "es", size: "flexible" });
}

function mostrarCrear() {
  pantalla("crear");
  mostrarError("error-crear", config && !config.activo ? new Fallo("desactivado") : null);
  $("boton-crear").disabled = config ? !config.activo : false;
  cargarCaptcha();
}

$("crear").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const boton = $("boton-crear");
  boton.disabled = true;
  boton.textContent = "Creando…";
  mostrarError("error-crear", null);
  try {
    const { privada, publica } = await crearClaves();
    const r = await pedir("crear", {
      publica, horas: Number(new FormData(ev.target).get("horas")),
      prefijo: $("prefijo").value.trim().toLowerCase(),
      captcha: captchaId !== null ? window.turnstile.getResponse(captchaId) : undefined
    });
    desfase = r.ahora - Date.now();
    const nuevo = { buzon: r.buzon, direccion: r.direccion, llave: r.llave, exp: r.exp, tope: r.tope, privada, publica };
    await guardado.guardar(nuevo);
    ev.target.reset();
    entrar(nuevo);
    $("copiar").focus();
  } catch (e) {
    mostrarError("error-crear", e);
  } finally {
    boton.disabled = false;
    boton.textContent = "Crear mi dirección";
    if (captchaId !== null) window.turnstile.reset(captchaId);
  }
});

/* ---------- Buzón ---------- */
function entrar(b) {
  activo = b;
  correos = new Map();
  abierto = null;
  const [antes, despues] = b.direccion.split("@");
  const dominio = document.createElement("span");
  dominio.textContent = `@${despues}`;
  $("direccion").replaceChildren(antes, dominio);
  $("correo").hidden = true;
  $("bandeja").hidden = false;
  mostrarError("error-buzon", null);
  pintarLista();
  pantalla("buzon");
  clearInterval(temporizador);
  temporizador = setInterval(reloj, 1000);
  reloj();
  conectar();
  actualizar();
}

let ultimaConsulta = 0;
function reloj() {
  if (!activo) return;
  const queda = activo.exp - (Date.now() + desfase);
  if (queda <= 0) return void terminar("caducado");
  const s = Math.floor(queda / 1000);
  const dos = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  $("cuenta").textContent = `${h ? `${h}:` : ""}${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}`;
  $("tiempo").classList.toggle("poco", s < 300);
  $("ampliar").disabled = activo.tope - activo.exp < 1000;
  // Si la conexión en directo no funciona, se pregunta cada 20 segundos.
  if (ws?.readyState !== WebSocket.OPEN && !document.hidden && Date.now() - ultimaConsulta > 20_000) actualizar();
}

function conectar() {
  const b = activo;
  if (!b || ws) return;
  const c = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/vivo?b=${encodeURIComponent(b.buzon)}`, ["htc-correo", b.llave]);
  ws = c;
  let latido;
  c.onopen = () => {
    reintento = 0;
    $("estado").textContent = "Esperando correos";
    $("estado").classList.add("directo");
    latido = setInterval(() => c.send("latido"), 45_000);
    actualizar();
  };
  c.onmessage = (ev) => {
    if (ws !== c) return;
    if (ev.data === "nuevo") actualizar();
    else if (ev.data === "caducado" || ev.data === "borrado") terminar(ev.data);
  };
  c.onclose = () => {
    clearInterval(latido);
    if (ws !== c) return;
    ws = null;
    $("estado").textContent = "Reconectando";
    $("estado").classList.remove("directo");
    setTimeout(conectar, Math.min(30_000, 1000 * 2 ** reintento++));
  };
}

let enCurso = null;
let otraVez = false;
function actualizar() {
  if (enCurso) { otraVez = true; return enCurso; }
  enCurso = consultar().finally(() => {
    enCurso = null;
    if (otraVez) { otraVez = false; actualizar(); }
  });
  return enCurso;
}

async function consultar() {
  const b = activo;
  if (!b) return;
  ultimaConsulta = Date.now();
  try {
    const r = await pedir("lista", { buzon: b.buzon });
    if (activo !== b) return;
    desfase = r.ahora - Date.now();
    Object.assign(b, { exp: r.exp, tope: r.tope });
    const lista = new Map();
    for (const c of r.correos) {
      const previo = correos.get(c.id);
      if (previo) { lista.set(c.id, previo); continue; }
      try {
        const cab = await abrir(b.privada, b.publica, deB64(c.cabecera), `${b.buzon}|${c.id}|cabecera`);
        lista.set(c.id, { id: c.id, recibido: c.recibido, leido: false, ...cab });
      } catch { /* cifrado para otra clave: no se puede enseñar */ }
    }
    if (activo !== b) return;
    correos = lista;
    pintarLista();
    mostrarError("error-buzon", null);
  } catch (e) {
    if (activo !== b) return;
    if (e.tipo === "caducado" || e.tipo === "denegado") return void terminar("caducado");
    mostrarError("error-buzon", e);
  }
}

const hora = (ms) => new Date(ms).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
const crear = (etiqueta, clase, texto) => {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
};

function pintarLista() {
  const enfocado = document.activeElement?.closest?.("#lista li")?.dataset.id;
  $("vacio").hidden = correos.size > 0;
  $("lista").replaceChildren(...[...correos.values()].map((c) => {
    const li = crear("li", c.leido ? "" : "sin-leer");
    li.dataset.id = c.id;
    const b = crear("button");
    b.type = "button";
    const t = crear("time", "", hora(c.recibido));
    t.dateTime = new Date(c.recibido).toISOString();
    b.append(crear("span", "de", c.de.nombre || c.de.correo || "Remitente desconocido"), t,
      crear("span", "asunto", c.asunto || "(sin asunto)"), crear("span", "resumen", c.resumen));
    b.onclick = () => leerCorreo(c.id);
    li.append(b);
    if (c.codigo) {
      const caja = crear("div", "codigo");
      const s = crear("span", "", "Código");
      s.append(crear("b", "", c.codigo));
      const copia = crear("button", "texto", "Copiar");
      copia.type = "button";
      copia.setAttribute("aria-label", `Copiar el código ${c.codigo}`);
      copia.onclick = () => copiar(c.codigo, copia);
      caja.append(s, copia);
      li.append(caja);
    }
    return li;
  }));
  if (enfocado) document.querySelector(`#lista li[data-id="${enfocado}"] button`)?.focus();
  const pendientes = [...correos.values()].filter((c) => !c.leido).length;
  document.title = pendientes ? `(${pendientes}) ${TITULO}` : TITULO;
}

/* ---------- Leer un correo ---------- */
function elegirVista(diseno) {
  for (const [boton, panel, si] of [["ver-texto", "panel-texto", !diseno], ["ver-diseno", "panel-diseno", diseno]]) {
    $(boton).setAttribute("aria-selected", String(si));
    $(boton).tabIndex = si ? 0 : -1;
    $(panel).hidden = !si;
  }
  if (diseno && abierto?.documento && !$("panel-diseno").firstChild) $("panel-diseno").append(marco(abierto.documento));
}

async function leerCorreo(id) {
  const b = activo;
  const c = correos.get(id);
  if (!b || !c) return;
  mostrarError("error-buzon", null);
  try {
    if (!c.cuerpo) c.cuerpo = await abrir(b.privada, b.publica, await pedir("correo", { buzon: b.buzon, id }, true), `${b.buzon}|${id}|cuerpo`);
  } catch (e) {
    if (activo === b) {
      if (e.tipo === "caducado") return void terminar("caducado");
      mostrarError("error-buzon", e);
      $("error-buzon").scrollIntoView({ block: "center" });
    }
    return;
  }
  if (activo !== b) return;
  c.leido = true;
  const v = preparar(c.cuerpo);
  abierto = { id, ...v };
  $("asunto").textContent = c.asunto || "(sin asunto)";
  $("de-nombre").textContent = c.de.nombre;
  $("de-correo").textContent = c.de.nombre ? `<${c.de.correo}>` : c.de.correo;
  $("fecha").textContent = new Date(c.recibido).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" });
  $("codigo").hidden = !c.codigo;
  $("codigo-valor").textContent = c.codigo || "";
  $("contenido").textContent = v.texto || "Este correo no trae texto.";
  $("enlaces").hidden = !v.enlaces.length;
  $("lista-enlaces").replaceChildren(...v.enlaces.map((e) => {
    const li = crear("li");
    const a = crear("a", "", e.sitio);
    a.href = e.href; a.target = "_blank"; a.rel = "noopener noreferrer nofollow";
    a.append(crear("small", "", [e.rotulo && `«${e.rotulo}»`, !e.segura && "conexión sin cifrar"].filter(Boolean).join(" · ") || e.href.slice(0, 120)));
    li.append(a);
    return li;
  }));
  const avisos = [];
  if (v.bloqueadas) avisos.push(v.bloqueadas === 1 ? "Hemos bloqueado 1 imagen externa para que no sepan que lo has abierto." : `Hemos bloqueado ${v.bloqueadas} imágenes externas para que no sepan que lo has abierto.`);
  if (c.cuerpo.adjuntos.length) avisos.push(`Traía archivos que no guardamos: ${c.cuerpo.adjuntos.map((a) => a.nombre).join(", ")}.`);
  if (c.cuerpo.cortado) avisos.push("El correo era muy largo y no se muestra entero.");
  $("avisos").textContent = avisos.join(" ");
  $("avisos").hidden = !avisos.length;
  $("vistas").hidden = !v.documento;
  $("panel-diseno").replaceChildren();
  elegirVista(false);
  mostrarError("error-correo", null);
  $("bandeja").hidden = true;
  $("correo").hidden = false;
  pintarLista();
  $("asunto").focus();
  $("correo").scrollIntoView({ block: "start" });
}

function volver() {
  abierto = null;
  $("correo").hidden = true;
  $("panel-diseno").replaceChildren();
  $("bandeja").hidden = false;
  $("titulo-bandeja").focus();
}

$("volver").onclick = volver;
$("ver-texto").onclick = () => elegirVista(false);
$("ver-diseno").onclick = () => elegirVista(true);
$("vistas").onkeydown = (ev) => {
  if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
  const diseno = $("ver-texto").getAttribute("aria-selected") === "true";
  elegirVista(diseno);
  $(diseno ? "ver-diseno" : "ver-texto").focus();
};
$("borrar-correo").onclick = async () => {
  const id = abierto?.id;
  if (!id) return;
  try {
    await pedir("borrar-correo", { buzon: activo.buzon, id });
    correos.delete(id);
    pintarLista();
    volver();
  } catch (e) { mostrarError("error-correo", e); }
};

/* ---------- Botones del buzón ---------- */
async function copiar(texto, boton) {
  const antes = boton.dataset.rotulo ??= boton.textContent;
  let bien = true;
  try { await navigator.clipboard.writeText(texto); } catch { bien = false; }
  boton.textContent = bien ? "Copiado" : "No se pudo copiar: selecciónalo a mano";
  clearTimeout(boton.espera);
  boton.espera = setTimeout(() => { boton.textContent = antes; }, 2000);
}
$("copiar").onclick = () => copiar(activo.direccion, $("copiar"));
$("copiar-codigo").onclick = () => copiar($("codigo-valor").textContent, $("copiar-codigo"));

$("ampliar").onclick = async () => {
  const b = activo;
  try {
    const r = await pedir("ampliar", { buzon: b.buzon });
    desfase = r.ahora - Date.now();
    Object.assign(b, { exp: r.exp, tope: r.tope });
    await guardado.guardar(b);
    reloj();
  } catch (e) {
    if (e.tipo === "caducado") terminar("caducado"); else mostrarError("error-buzon", e);
  }
};

$("borrar").onclick = () => { $("confirmar").returnValue = "no"; $("confirmar").showModal(); };
$("confirmar").addEventListener("close", async () => {
  const b = activo;
  if (!b || $("confirmar").returnValue !== "si") return;
  try {
    await pedir("borrar", { buzon: b.buzon });
    if (activo === b) await terminar("borrado");
  } catch (e) {
    if (activo !== b) return;
    if (e.tipo === "caducado") terminar("caducado"); else mostrarError("error-buzon", e);
  }
});
$("otra").onclick = () => { mostrarCrear(); $("boton-crear").focus(); };

document.addEventListener("visibilitychange", () => {
  if (document.hidden || !activo) return;
  reloj();
  if (activo) { conectar(); actualizar(); }
});

/* ---------- Arranque ---------- */
const anterior = await guardado.leer();
if (anterior && anterior.exp > Date.now() - 86_400_000 && anterior.privada) entrar(anterior);
else { if (anterior) await guardado.olvidar(); mostrarCrear(); }
config = await pedir("config").catch(() => null);
if (config) $("final").textContent = `.········@${config.dominio}`;
if (!activo && !$("crear").hidden) mostrarCrear();
