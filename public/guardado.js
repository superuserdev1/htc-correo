/** Guarda en este navegador el buzón activo y su clave privada (no extraíble) hasta que caduca. */
let enMemoria = null;

function base() {
  return new Promise((bien, mal) => {
    const r = indexedDB.open("htc-correo", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("buzon");
    r.onsuccess = () => bien(r.result);
    r.onerror = () => mal(r.error);
  });
}

async function operar(modo, accion) {
  const db = await base();
  try {
    return await new Promise((bien, mal) => {
      const t = db.transaction("buzon", modo);
      const r = accion(t.objectStore("buzon"));
      t.oncomplete = () => bien(r.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  } finally { db.close(); }
}

// Si el navegador no deja guardar, el buzón funciona igual hasta cerrar la página.
export const leer = async () => { try { return (await operar("readonly", (s) => s.get("activo"))) || enMemoria; } catch { return enMemoria; } };
export const guardar = async (b) => { enMemoria = b; try { await operar("readwrite", (s) => s.put(b, "activo")); return true; } catch { return false; } };
export const olvidar = async () => { enMemoria = null; try { await operar("readwrite", (s) => s.delete("activo")); } catch { /* no había nada guardado */ } };
