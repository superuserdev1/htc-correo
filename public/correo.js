/** Preparar un correo para enseñarlo sin riesgos. */
import DOMPurify from "/vendor/dompurify.js";

const LIMPIEZA = {
  WHOLE_DOCUMENT: true, RETURN_DOM: true,
  FORBID_TAGS: ["form", "input", "button", "select", "textarea", "video", "audio", "source", "track", "picture", "svg", "math", "link", "meta", "base", "dialog", "template"],
  FORBID_ATTR: ["srcset", "ping", "background", "poster", "usemap", "autofocus", "popover", "id", "name"],
  ALLOW_DATA_ATTR: false, ALLOW_ARIA_ATTR: false
};

const urlWeb = (href) => {
  try {
    const u = new URL(href);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch { return null; }
};

const limpiarTexto = (s) => s
  .replace(/[\u200b-\u200f\u034f\u00ad\ufeff\u202a-\u202e\u2066-\u2069]/g, "")
  .replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

function textoDe(body) {
  const copia = body.cloneNode(true);
  copia.querySelectorAll("style, script, title").forEach((n) => n.remove());
  copia.querySelectorAll("br").forEach((n) => n.replaceWith("\n"));
  copia.querySelectorAll("p, div, tr, li, h1, h2, h3, h4, h5, h6, blockquote, table").forEach((n) => n.append("\n"));
  copia.querySelectorAll("td").forEach((n) => n.append(" "));
  return limpiarTexto(copia.textContent);
}

/** Devuelve el texto, los enlaces y, si el correo traía diseño, un documento ya limpio para el marco aislado. */
export function preparar({ texto, html }) {
  const enlaces = new Map();
  const anotar = (u, rotulo) => {
    if (enlaces.size < 40 && !enlaces.has(u.href)) enlaces.set(u.href, { href: u.href, sitio: u.hostname, segura: u.protocol === "https:", rotulo });
  };
  let documento = null;
  let bloqueadas = 0;
  let legible = limpiarTexto(texto || "");

  if (html) {
    const raiz = DOMPurify.sanitize(html, LIMPIEZA);
    const body = raiz.querySelector("body") || raiz;
    for (const img of raiz.querySelectorAll("img")) {
      if (/^data:image\/(png|jpe?g|gif|webp);/i.test(img.getAttribute("src") || "")) continue;
      bloqueadas++;
      const alt = (img.getAttribute("alt") || "").trim();
      img.replaceWith(alt ? `[${alt}]` : "");
    }
    for (const a of raiz.querySelectorAll("a, area")) {
      const u = urlWeb(a.getAttribute("href"));
      if (!u) { a.removeAttribute("href"); continue; }
      anotar(u, limpiarTexto(a.textContent).replace(/\n/g, " ").slice(0, 120));
      a.setAttribute("target", "_blank");
      a.setAttribute("rel", "noopener noreferrer nofollow");
      a.setAttribute("title", u.hostname);
    }
    if (!legible) legible = textoDe(body);
    const estilos = [...raiz.querySelectorAll("head style")].map((s) => s.outerHTML).join("");
    documento = `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta http-equiv="content-security-policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'">
<meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light">
<style>body{margin:16px;background:#fff;color:#111;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>
${estilos}</head><body>${body.innerHTML}</body></html>`;
  }
  for (const m of legible.matchAll(/https?:\/\/[^\s<>"'()[\]]+/g)) {
    const u = urlWeb(m[0].replace(/[.,;:!?]+$/, ""));
    if (u) anotar(u, "");
  }
  return { texto: legible, enlaces: [...enlaces.values()], documento, bloqueadas };
}

/** Marco sin scripts, sin formularios y sin acceso a esta página. Solo puede abrir enlaces en otra pestaña. */
export function marco(documento) {
  const f = document.createElement("iframe");
  f.className = "marco";
  f.title = "Correo con su diseño original";
  f.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox");
  f.referrerPolicy = "no-referrer";
  f.srcdoc = documento;
  return f;
}
