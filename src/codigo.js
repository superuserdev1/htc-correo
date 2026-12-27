/** Funciones de texto: pasar HTML a texto y encontrar el código de verificación. */

const ENTIDADES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", zwnj: "", zwj: "", shy: "" };

export function htmlATexto(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/tr|\/td|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (todo, dec, hex, nombre) => {
      if (nombre) return ENTIDADES[nombre.toLowerCase()] ?? todo;
      const n = dec ? Number(dec) : parseInt(hex, 16);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    })
    .replace(/[\u200b-\u200f\u034f\u00ad\ufeff]/g, "")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[ \n]*/g, "\n")
    .trim();
}

const PISTA = /c[oó]digo|\bcode\b|verifica|\botp\b|\bpin\b|un solo uso|one[- ]time|passcode|contraseña temporal|c[oó]digo de acceso|autentica|authenticat|confirmation|código de confirmación/gi;
const CANDIDATO = /(?<![\w€$£.,:/#+-])(\d{3}[ -]\d{3}|\d{4,8}|(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9]{3,4}-?[A-Z0-9]{3,4})(?![\w€$£%/-]|[.,:]\d)/g;

/** Devuelve el candidato más cercano a una palabra como «código», o null si no lo ve claro. */
export function buscarCodigo(asunto, cuerpo) {
  for (const texto of [asunto || "", (cuerpo || "").slice(0, 6000)]) {
    const pistas = [...texto.matchAll(PISTA)].map((m) => [m.index, m.index + m[0].length]);
    if (!pistas.length) continue;
    let mejor = null;
    for (const m of texto.matchAll(CANDIDATO)) {
      const valor = m[1];
      const ini = m.index;
      const fin = ini + valor.length;
      // Un año suelto casi nunca es un código.
      const penaliza = /^(19|20)\d\d$/.test(valor) ? 60 : 0;
      const distancia = Math.min(...pistas.map(([a, b]) =>
        // Lo normal es «tu código es 123456»: lo que va delante de la pista puntúa peor.
        ini >= b ? ini - b : 20 + Math.max(0, a - fin)));
      if (distancia + penaliza <= 120 && (!mejor || distancia + penaliza < mejor.d)) mejor = { valor, d: distancia + penaliza };
    }
    if (mejor) return mejor.valor.replace(/[ ]/g, "");
  }
  return null;
}
