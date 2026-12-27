# Correo temporal de HardToCrack

Direcciones de usar y tirar en `miotroemail.com`, que se leen en `correo.hardtocrack.com`.

Es un único Worker de Cloudflare. Recibe los correos, los cifra y los guarda en un buzón que se borra solo. No necesita VPS ni servidor de correo.

## Antes de empezar

- [ ] `miotroemail.com` comprado y añadido a **la misma cuenta de Cloudflare** que `hardtocrack.com`, con estado *Active*.
- [ ] Ese dominio no tiene ningún otro servicio de correo (tampoco SimpleLogin).
- [ ] [Node.js](https://nodejs.org) 22 o superior instalado en tu Windows.

## Probarlo en tu ordenador (no hace falta el dominio)

Descarga el código (en GitHub, **Code → Download ZIP**) y descomprímelo. Abre PowerShell en la carpeta que contiene `package.json` y ejecuta:

```powershell
npm install
npm run dev
```

Abre `http://localhost:8787` y crea una dirección. En **otra** ventana de PowerShell, en la misma carpeta, envíale dos correos de ejemplo:

```powershell
npm run correo-prueba -- LA-DIRECCION-QUE-TE-HA-DADO@miotroemail.com
```

Aparecerán solos en la página. Para parar, pulsa `Ctrl + C`.

## Publicarlo

### 1. Activa la recepción de correo

En el panel de Cloudflare: **Compute → Email Service → Email Routing → Onboard Domain**, elige `miotroemail.com` y acepta los registros que propone. Espera a que aparezcan como configurados.

### 2. Publica

```powershell
npx wrangler login
npm run deploy
```

Esto crea el Worker, conecta `correo.hardtocrack.com` y `miotroemail.com`, y dirige al Worker todo lo que llegue a `*@miotroemail.com`. Si pregunta por cambios en las reglas de correo, léelos antes de aceptar: solo debe tocar `miotroemail.com`.

### 3. Comprueba

- [ ] `https://correo.hardtocrack.com` carga y crea una dirección.
- [ ] En **Email Routing → Routing Rules** de `miotroemail.com`, *Catch-all* está activo y apunta a `htc-correo`.
- [ ] Envía un correo desde Gmail o Proton a la dirección: aparece en la página.
- [ ] Pulsa **Borrar ahora** y vuelve a escribir: te llega un aviso de que la dirección no existe.
- [ ] `https://miotroemail.com` muestra la página informativa.

### 4. Evita que falsifiquen tu dominio

Como nunca envía correo, añade este registro en **DNS** de `miotroemail.com` (si Cloudflare no lo ha creado ya):

| Tipo | Nombre | Contenido |
|---|---|---|
| TXT | `_dmarc` | `v=DMARC1; p=reject;` |

### 5. Recibe los avisos de abuso

Otros servicios escriben a `abuse@` y `postmaster@`. Se reenvían al correo de `REENVIO_ABUSO` (`contact@hardtocrack.com`), pero antes hay que confirmarlo: en **Email Routing → Destination addresses**, añádelo y abre el mensaje que te llega.

Mientras no esté confirmado, esos avisos fallan. Los correos temporales funcionan igual.

## Publicar cambios

Cloudflare está conectado al repositorio `superuserdev1/htc-correo`. Cada cambio que llega a la rama `main` se publica solo en un par de minutos.

El repositorio `ht-correo` fue el original y ya no publica nada.

## Idiomas

| Español | Inglés |
|---|---|
| `/` | `/en` (también vale `/?lang=en`) |
| `/privacidad` | `/en/privacy` |
| `/condiciones` | `/en/terms` |
| `/abuso` | `/en/abuse` |

Los textos fijos están en cada página de `public/`. Los que cambian mientras se usa (avisos, errores, botones) están en `public/idioma.js`, en los dos idiomas. **Si cambias un texto en español, cambia también el inglés.**

## Ajustes (`wrangler.jsonc`)

| Ajuste | Para qué |
|---|---|
| `CREACION_ACTIVA` | `"false"` deja de crear direcciones. Las que ya existen siguen funcionando. **Es el freno de emergencia.** |
| `INDEXAR` | `"true"` permite que Google muestre la página. Empieza en `"false"`. |
| `REENVIO_ABUSO` | Correo verificado que recibe lo enviado a `abuse@` y `postmaster@`. |
| `TURNSTILE_CLAVE_WEB` | Activa la comprobación anti-bots. |
| `ratelimits` | Cuántas direcciones se pueden crear, consultas hacer y correos recibir por minuto. |

Después de cambiar algo: `npm run deploy`.

### Activar la comprobación anti-bots

1. En Cloudflare, **Turnstile → Add widget**, con el dominio `correo.hardtocrack.com`.
2. En `wrangler.jsonc`, dentro de `vars`, añade `"TURNSTILE_CLAVE_WEB": "tu-clave-publica",` con la *Site Key*.
3. Guarda la secreta sin escribirla en ningún archivo: `npx wrangler secret put TURNSTILE_SECRETO`.
4. `npm run deploy`.

### Cambiar de dominio si lo bloquean

1. Añade el nuevo a Cloudflare y actívale Email Routing.
2. En `wrangler.jsonc`, pon el nuevo en `DOMINIO_CORREO` y añádelo en `routes` y en `addresses`.
3. `npm run deploy`.
4. Deja el antiguo 24 horas más, para que terminen las direcciones que ya existían, y quítalo.

## Retirar una dirección denunciada

Una sola vez, crea una llave larga y guárdala en tu gestor de contraseñas (mínimo 32 caracteres):

```powershell
npx wrangler secret put LLAVE_ADMIN
```

Cuando haga falta:

```powershell
$llave = Read-Host "Llave de administración"
Invoke-RestMethod -Method Post -Uri "https://correo.hardtocrack.com/api/retirar" -Headers @{ Authorization = "Bearer $llave" } -ContentType "application/json" -Body '{"direccion":"LA-DIRECCION@miotroemail.com"}'
```

Borra la dirección y sus correos. No permite leerlos.

## Si algo falla

| Qué pasa | Qué mirar |
|---|---|
| `npm run deploy` da error con `miotroemail.com` | El dominio no está activo en la cuenta, o falta el paso 1. |
| La web carga pero no llegan correos | Que *Catch-all* esté activo y apunte a `htc-correo`. En **Email Routing** hay un resumen de lo recibido. |
| Los correos pequeños llegan y los grandes no | Puede ser el límite de CPU del plan gratuito (`EXCEEDED_CPU`). Se arregla con el plan de pago de Workers. |
| Una web no acepta la dirección | Bloquea los correos temporales. No tiene arreglo por nuestra parte. |
| Error general | `npx wrangler tail` muestra los fallos en directo. No se guardan registros. |

## Cómo protege los correos

1. El navegador crea un par de claves (P-256). La privada no se puede extraer y no sale de él.
2. Al llegar un correo, el Worker lo cifra con la pública (ECDH + HKDF-SHA-256 + AES-256-GCM) y solo guarda el resultado.
3. Al caducar se borra el buzón entero. Cloudflare puede conservar una copia de recuperación hasta 30 días, pero solo de lo cifrado.

**Lo que no es:** cifrado de extremo a extremo. El correo llega legible a Cloudflare y al Worker antes de cifrarse. No lo anuncies así.

Los adjuntos no se guardan, las imágenes externas están bloqueadas y los correos se muestran en un marco aislado, sin scripts ni formularios.

## Archivos

| Ruta | Contenido |
|---|---|
| `src/index.js` | Entrada, páginas y API |
| `src/recibir.js` | Llegada de un correo |
| `src/buzon.js` | El buzón y su borrado |
| `src/codigo.js` | Detección del código de verificación |
| `public/` | La web: `index.html`, `app.js`, `correo.js`, `cripto.js`, `idioma.js`, páginas legales; en inglés, `en.html` y `en/` |
| `test/` | Pruebas: `npm test` |

Incluye [PostalMime](https://github.com/postalsys/postal-mime), [DOMPurify](https://github.com/cure53/DOMPurify) e [Inter](https://rsms.me/inter/), con sus licencias.

## Pendiente fuera de este proyecto

- **Tarjeta en `/herramientas`:** publícala solo cuando `correo.hardtocrack.com` ya funcione. Si no, llevaría a una página que no existe.
- **Textos legales:** que un abogado revise privacidad, condiciones y abuso antes de abrirlo al público.
