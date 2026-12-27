/** Textos que pone el código. El idioma lo marca la página: <html lang="es"> o <html lang="en">. */
const TEXTOS = {
  es: {
    codigo: "es",
    titulo: "Un correo para no dar el tuyo",
    entradilla: "Recibe el código o el enlace que te piden y olvídate. Sin registro.",
    tituloBuzon: "Tu correo de usar y tirar",
    entradillaBuzon: "Deja esta página abierta: los correos aparecen solos.",
    borrada: "Dirección borrada",
    borradaTexto: "Hemos borrado la dirección, sus correos y la clave de este navegador.",
    caducada: "Se ha acabado el tiempo",
    caducadaTexto: "La dirección ha caducado y sus correos se han borrado.",
    crear: "Crear mi dirección",
    creando: "Creando…",
    esperando: "Esperando correos",
    reconectando: "Reconectando",
    sinRemitente: "Remitente desconocido",
    sinAsunto: "(sin asunto)",
    sinTexto: "Este correo no trae texto.",
    sinNombre: "sin nombre",
    codigoRotulo: "Código",
    copiar: "Copiar",
    copiarCodigo: (c) => `Copiar el código ${c}`,
    copiado: "Copiado",
    noCopiado: "No se pudo copiar: selecciónalo a mano",
    cita: (t) => `«${t}»`,
    insegura: "conexión sin cifrar",
    marco: "Correo con su diseño original",
    bloqueadas: (n) => `Hemos bloqueado ${n === 1 ? "1 imagen externa" : `${n} imágenes externas`} para que no sepan que lo has abierto.`,
    adjuntos: (lista) => `Traía archivos que no guardamos: ${lista}.`,
    cortado: "El correo era muy largo y no se muestra entero.",
    errores: {
      limite: "Demasiados intentos seguidos. Espera un minuto y vuelve a probar.",
      desactivado: "Ahora mismo no se pueden crear direcciones nuevas. Vuelve a probar más tarde.",
      prefijo: "Ese principio no vale. Usa letras sin tilde, números o guiones, y evita nombres como «admin» o «soporte».",
      captcha: "No hemos podido comprobar que eres una persona. Vuelve a intentarlo.",
      red: "No hay conexión con el servicio. Comprueba tu internet y vuelve a probar.",
      otro: "Algo ha fallado por nuestra parte. Vuelve a intentarlo."
    }
  },
  en: {
    codigo: "en",
    titulo: "An email to give instead of yours",
    entradilla: "Get the code or link you need, then forget about it. No sign-up.",
    tituloBuzon: "Your throwaway email",
    entradillaBuzon: "Keep this page open: emails show up on their own.",
    borrada: "Address deleted",
    borradaTexto: "We have deleted the address, its emails and the key in this browser.",
    caducada: "Time’s up",
    caducadaTexto: "The address has expired and its emails have been deleted.",
    crear: "Create my address",
    creando: "Creating…",
    esperando: "Waiting for emails",
    reconectando: "Reconnecting",
    sinRemitente: "Unknown sender",
    sinAsunto: "(no subject)",
    sinTexto: "This email has no text.",
    sinNombre: "unnamed",
    codigoRotulo: "Code",
    copiar: "Copy",
    copiarCodigo: (c) => `Copy code ${c}`,
    copiado: "Copied",
    noCopiado: "Couldn’t copy: select it by hand",
    cita: (t) => `“${t}”`,
    insegura: "unencrypted connection",
    marco: "Email in its original design",
    bloqueadas: (n) => `We blocked ${n === 1 ? "1 remote image" : `${n} remote images`} so they can’t tell you opened it.`,
    adjuntos: (lista) => `It came with files we don’t store: ${lista}.`,
    cortado: "This email was very long and isn’t shown in full.",
    errores: {
      limite: "Too many attempts in a row. Wait a minute and try again.",
      desactivado: "New addresses can’t be created right now. Try again later.",
      prefijo: "That start won’t work. Use unaccented letters, numbers or hyphens, and avoid names like “admin” or “support”.",
      captcha: "We couldn’t confirm you’re a person. Please try again.",
      red: "Can’t reach the service. Check your internet connection and try again.",
      otro: "Something went wrong on our side. Please try again."
    }
  }
};

const ingles = document.documentElement.lang === "en";
export const T = TEXTOS[ingles ? "en" : "es"];
export const REGION = ingles ? "en-GB" : "es-ES";
