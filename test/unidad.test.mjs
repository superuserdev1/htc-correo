import { test } from "node:test";
import assert from "node:assert/strict";
import { abrir, cerrar, crearClaves } from "../public/cripto.js";
import { buscarCodigo, htmlATexto } from "../src/codigo.js";
import { esBuzon, nombreNuevo, prefijoValido } from "../src/comun.js";

test("solo abre quien tiene la clave, en su contexto y sin cambios", async () => {
  const a = await crearClaves(), b = await crearClaves();
  const sobre = await cerrar(a.publica, { asunto: "Año nuevo €" }, "buzon|1|cabecera");
  assert.deepEqual(await abrir(a.privada, a.publica, sobre, "buzon|1|cabecera"), { asunto: "Año nuevo €" });
  await assert.rejects(abrir(b.privada, b.publica, sobre, "buzon|1|cabecera"));
  await assert.rejects(abrir(a.privada, a.publica, sobre, "buzon|2|cabecera"));
  const roto = sobre.slice(); roto[roto.length - 1] ^= 1;
  await assert.rejects(abrir(a.privada, a.publica, roto, "buzon|1|cabecera"));
  assert.ok(!Buffer.from(sobre).toString("latin1").includes("asunto"));
});

test("la clave privada no se puede extraer", async () => {
  const { privada } = await crearClaves();
  await assert.rejects(crypto.subtle.exportKey("jwk", privada));
});

test("encuentra el código y no se inventa ninguno", () => {
  const casos = [
    ["Tu código de verificación", "Tu código es 482913. Caduca en 10 minutos. Pedido 20261227", "482913"],
    ["123456 is your verification code", "", "123456"],
    ["Hola", "Usa el código 482 913 para entrar", "482913"],
    ["Acceso", "Your one-time passcode:\nK7QX-92LM\n© 2026", "K7QX-92LM"],
    ["Verifica tu correo", "Pulsa el botón. © 2026 Ejemplo S.L. Calle Mayor 12, 28001 Madrid", null],
    ["Novedades", "Rebajas del 50 % hasta el 2027. Llama al 910000000", null],
    ["Tu factura", "Total 1234,56 € del pedido 998877", null],
    ["", "", null]
  ];
  for (const [asunto, cuerpo, esperado] of casos) assert.equal(buscarCodigo(asunto, cuerpo), esperado, `${asunto} | ${cuerpo}`);
});

test("pasa HTML a texto", () => {
  assert.equal(htmlATexto("<style>p{}</style><p>Hola&nbsp;<b>Ana</b> &amp; Luis</p><script>x()</script><p>A&#243;n</p>"), "Hola Ana & Luis\nAón");
});

test("los nombres de buzón son válidos y no se repiten", () => {
  const vistos = new Set();
  for (let i = 0; i < 5000; i++) { const n = nombreNuevo(i % 2 ? "ofertas" : ""); assert.ok(esBuzon(n), n); vistos.add(n); }
  assert.equal(vistos.size, 5000);
  for (const malo of ["", "abuse", "ofertas", "a.b", "../x", "ofertas.K7m2x9qd", "k7m2x9qd4"]) assert.ok(!esBuzon(malo), malo);
  for (const malo of ["admin", "soporte", "hardtocrack-oficial", "-a", "a-", "josé", "a.b", "x".repeat(21)]) assert.ok(!prefijoValido(malo), malo);
  for (const bueno of ["ofertas", "a", "mi-lista2"]) assert.ok(prefijoValido(bueno), bueno);
});
