import PostalMime from "postal-mime";
import { cerrar } from "../public/cripto.js";
import { buscarCodigo, htmlATexto } from "./codigo.js";
import { buzon, esBuzon } from "./comun.js";

const MAX_CORREO = 3 * 1024 * 1024;
const MAX_TEXTO = 200_000;
const MAX_HTML = 500_000;
const ADMINISTRATIVAS = new Set(["abuse", "abuso", "postmaster"]);

/** Llega un correo. Rechazar aquí hace que el remitente reciba el aviso, sin que guardemos nada. */
export async function recibir(message, env) {
  // «direccion+loquesea@» es el mismo buzón que «direccion@».
  const nombre = message.to.split("@")[0].toLowerCase().split("+")[0];

  if (ADMINISTRATIVAS.has(nombre)) {
    if (env.REENVIO_ABUSO) await message.forward(env.REENVIO_ABUSO);
    else message.setReject("Mailbox not configured");
    return;
  }
  if (!esBuzon(nombre)) return message.setReject("Address does not exist");

  const destino = buzon(env, nombre);
  const estado = await destino.destino();
  if (estado.error === "lleno") return message.setReject("Mailbox full");
  if (estado.error) return message.setReject("Address does not exist");
  if (message.rawSize > MAX_CORREO) return message.setReject("Message too large for this mailbox (3 MB)");
  const { success } = await env.LIMITE_RECIBIR.limit({ key: nombre });
  if (!success) return message.setReject("Too many messages for this mailbox");

  const correo = await PostalMime.parse(await new Response(message.raw).arrayBuffer());
  const html = correo.html || "";
  const texto = (correo.text || "").replace(/\r\n/g, "\n").trim();
  const legible = texto || htmlATexto(html.slice(0, MAX_HTML));

  const id = crypto.randomUUID();
  const de = { nombre: (correo.from?.name || "").slice(0, 200), correo: (correo.from?.address || message.from || "").slice(0, 320) };
  const asunto = (correo.subject || "").slice(0, 500);
  const cabecera = {
    de, asunto,
    codigo: buscarCodigo(asunto, legible),
    resumen: legible.replace(/\s+/g, " ").slice(0, 160)
  };
  const cuerpo = {
    texto: texto.slice(0, MAX_TEXTO),
    html: html.slice(0, MAX_HTML),
    cortado: texto.length > MAX_TEXTO || html.length > MAX_HTML,
    // Los archivos no se guardan: solo se dice que venían.
    adjuntos: correo.attachments
      .filter((a) => a.disposition !== "inline" || !a.contentId)
      .slice(0, 20)
      .map((a) => ({ nombre: (a.filename || "sin nombre").slice(0, 200), bytes: a.content?.byteLength ?? a.content?.length ?? 0 }))
  };

  const guardado = await destino.guardar({
    id,
    cabecera: await cerrar(estado.publica, cabecera, `${nombre}|${id}|cabecera`),
    cuerpo: await cerrar(estado.publica, cuerpo, `${nombre}|${id}|cuerpo`)
  });
  if (!guardado) message.setReject("Address does not exist");
}
