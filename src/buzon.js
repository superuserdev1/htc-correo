import { DurableObject } from "cloudflare:workers";

const MAX_CORREOS = 50;
const MAX_TOTAL = 15_000_000;

/**
 * Un buzón = un Durable Object con su propia base de datos.
 * Guarda la clave pública, el hash de la llave de acceso y los correos ya cifrados.
 * Aquí nunca entra un correo legible.
 */
export class Buzon extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Responde a los latidos del navegador sin despertar el objeto.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("latido", "ok"));
  }

  #vivo() {
    const b = this.ctx.storage.kv.get("buzon");
    return b && b.exp > Date.now() ? b : null;
  }

  #conLlave(hash) {
    const b = this.#vivo();
    if (!b) return { error: "caducado" };
    return b.hash === hash ? { b } : { error: "denegado" };
  }

  async crear({ publica, hash, exp, tope }) {
    if (this.ctx.storage.kv.get("buzon")) return false;
    this.ctx.storage.sql.exec(
      `CREATE TABLE correos (id TEXT PRIMARY KEY, recibido INTEGER NOT NULL, bytes INTEGER NOT NULL,
       cabecera BLOB NOT NULL, cuerpo BLOB NOT NULL)`
    );
    this.ctx.storage.kv.put("buzon", { publica, hash, exp, tope });
    await this.ctx.storage.setAlarm(exp);
    return true;
  }

  /** Lo consulta el receptor antes de leer el correo. */
  async destino() {
    const b = this.#vivo();
    if (!b) return { error: "no_existe" };
    const { n, bytes } = this.ctx.storage.sql
      .exec("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM correos").one();
    return n >= MAX_CORREOS || bytes >= MAX_TOTAL ? { error: "lleno" } : { publica: b.publica };
  }

  async guardar({ id, cabecera, cuerpo }) {
    if (!this.#vivo()) return false;
    this.ctx.storage.sql.exec(
      "INSERT INTO correos (id, recibido, bytes, cabecera, cuerpo) VALUES (?, ?, ?, ?, ?)",
      id, Date.now(), cabecera.byteLength + cuerpo.byteLength, cabecera, cuerpo
    );
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send("nuevo"); } catch { /* la conexión ya se había cerrado */ }
    }
    return true;
  }

  async lista(hash) {
    const { b, error } = this.#conLlave(hash);
    if (error) return { error };
    const correos = this.ctx.storage.sql
      .exec("SELECT id, recibido, cabecera FROM correos ORDER BY recibido DESC, rowid DESC").toArray();
    return { exp: b.exp, tope: b.tope, correos };
  }

  async cuerpo(hash, id) {
    const { error } = this.#conLlave(hash);
    if (error) return { error };
    const [fila] = this.ctx.storage.sql.exec("SELECT cuerpo FROM correos WHERE id = ?", id).toArray();
    return fila ? { cuerpo: fila.cuerpo } : { error: "no_existe" };
  }

  async borrarCorreo(hash, id) {
    const { error } = this.#conLlave(hash);
    if (error) return { error };
    this.ctx.storage.sql.exec("DELETE FROM correos WHERE id = ?", id);
    return { ok: true };
  }

  async ampliar(hash, ms) {
    const { b, error } = this.#conLlave(hash);
    if (error) return { error };
    const exp = Math.max(b.exp, Math.min(b.tope, Date.now() + ms));
    this.ctx.storage.kv.put("buzon", { ...b, exp });
    await this.ctx.storage.setAlarm(exp);
    return { exp, tope: b.tope };
  }

  async borrar(hash) {
    const { error } = this.#conLlave(hash);
    if (error) return { error };
    await this.#vaciar("borrado");
    return { ok: true };
  }

  /** Retirada por abuso: borra sin ver nada del contenido. */
  async retirar() {
    if (!this.#vivo()) return { error: "no_existe" };
    await this.#vaciar("caducado");
    return { ok: true };
  }

  async alarm() {
    const b = this.#vivo();
    if (b) await this.ctx.storage.setAlarm(b.exp);
    else await this.#vaciar("caducado");
  }

  async #vaciar(motivo) {
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(motivo); ws.close(1000, motivo); } catch { /* ya cerrada */ }
    }
  }

  /** Conexión en directo: solo avisa de que hay algo nuevo, sin datos del correo. */
  async fetch(request) {
    const { error } = this.#conLlave(request.headers.get("x-hash"));
    if (error) return new Response(null, { status: error === "denegado" ? 403 : 404 });
    if (this.ctx.getWebSockets().length >= 5) return new Response(null, { status: 429 });
    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor);
    return new Response(null, {
      status: 101, webSocket: cliente, headers: { "sec-websocket-protocol": "htc-correo" }
    });
  }

  async webSocketMessage() { /* no se espera nada del navegador */ }
  async webSocketClose(ws) { try { ws.close(); } catch { /* ya cerrada */ } }
}
