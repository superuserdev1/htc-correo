/** Manda correos de ejemplo al servicio que tienes abierto con «npm run dev». */
const direccion = process.argv[2];
const base = process.argv[3] || "http://localhost:8787";
if (!direccion?.includes("@")) {
  console.error("Uso: npm run correo-prueba -- la-direccion-que-te-ha-dado@miotroemail.com");
  process.exit(1);
}
const comun = (n) => `To: ${direccion}\r\nDate: ${new Date().toUTCString()}\r\nMessage-ID: <${n}.${Date.now()}@ejemplo.com>\r\nMIME-Version: 1.0\r\n`;
const b64 = (s) => Buffer.from(s).toString("base64").replace(/.{76}/g, "$&\r\n");
const q = (s) => `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`;

const html = `<html><head><style>.b{background:#1457d9;color:#fff;padding:14px 22px;border-radius:8px;text-decoration:none;display:inline-block}</style>
<script>document.title="esto no debe ejecutarse"</script></head><body><div style="font-family:sans-serif;max-width:480px;margin:auto">
<h1>Confirma tu correo</h1><p>Gracias por registrarte en Librería Ejemplo. Pulsa el botón para activar tu cuenta.</p>
<p><a class="b" href="https://ejemplo.com/confirmar?t=abc123" onclick="alert(1)">Confirmar mi cuenta</a></p>
<img src="https://rastreador.example/pixel.gif?id=99" width="1" height="1"><img src="https://ejemplo.com/logo.png" alt="Logo de Librería Ejemplo">
<p style="color:#666">Si no has sido tú, ignora este mensaje.</p></div></body></html>`;

const correos = [
  ["avisos@ejemplo.com", `From: ${q("Tienda Ejemplo")} <avisos@ejemplo.com>\r\nSubject: ${q("Tu código de verificación")}\r\n${comun(1)}Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64("Hola:\n\nTu código de verificación es 482913. Caduca en 10 minutos.\n\nSi no lo has pedido, ignora este correo.\nPedido 20261227, tel. 910 000 000")}`],
  ["hola@ejemplo.com", `From: ${q("Librería Ejemplo")} <hola@ejemplo.com>\r\nSubject: Confirma tu cuenta\r\n${comun(2)}Content-Type: multipart/mixed; boundary="lim"\r\n\r\n--lim\r\nContent-Type: text/html; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(html)}\r\n--lim\r\nContent-Type: application/pdf; name="bienvenida.pdf"\r\nContent-Disposition: attachment; filename="bienvenida.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64("%PDF-1.4 de mentira")}\r\n--lim--\r\n`]
];
for (const [de, crudo] of correos) {
  const r = await fetch(`${base}/cdn-cgi/local/email?${new URLSearchParams({ from: de, to: direccion })}`, { method: "POST", body: crudo });
  console.log(r.status, (await r.text()).slice(0, 120));
}
