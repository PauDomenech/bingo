/* ==========================================================================
   Programa de premios del Bingo ACEBSA
   Edita aquí los nombres, premios, colores de cartón y fotos. El orden es el
   orden en que se juegan las partidas.

   - tipo "normal": se juega primero la línea y después el bingo.
   - tipo "antiquina": todos de pie; quien oye uno de sus números se sienta.
     Gana el último que queda de pie.
   - continua: true  → la partida empieza con las bolas de la anterior
     (mismo cartón, no se vacía el bombo).
   - foto: foto del premio gordo de la partida (bingo o antiquina).
   - fotoLinea: foto del premio de la línea. Si no existe, se muestra la
     ilustración del cartón.
   Las fotos van en la carpeta premios/ (png; mejor horizontales).
   ========================================================================== */
window.CARTONES = {
    azul:  { nombre: "azul" },
    verde: { nombre: "verde" },
    rojo:  { nombre: "rojo" }
};

window.PREMIOS = [
    { nombre: "Tele", carton: "azul", tipo: "normal",
      linea: "Detalle", bingo: "Tele",
      foto: "premios/tele.png", fotoLinea: "premios/detalle.png" },

    { nombre: "Lote de Navidad", carton: "verde", tipo: "normal",
      linea: "Detalle", bingo: "Lote de Navidad",
      foto: "premios/lote.png", fotoLinea: "premios/detalle.png" },

    { nombre: "Antiquina", carton: "rojo", tipo: "antiquina",
      premio: "AirPods",
      foto: "premios/airpods.png" },

    { nombre: "Jamón", carton: "rojo", tipo: "normal", continua: true,
      linea: "Detalle", bingo: "Jamón",
      foto: "premios/jamon.png", fotoLinea: "premios/detalle.png" }
];

/* Música de fondo: se reproducen en este orden y al acabar vuelve a empezar.
   Está partida en trozos de ~20 MB para poder subirla a GitHub. */
window.MUSICA = [
    "musica/fondo-1.mp3",
    "musica/fondo-2.mp3",
    "musica/fondo-3.mp3",
    "musica/fondo-4.mp3",
    "musica/fondo-5.mp3",
    "musica/fondo-6.mp3",
    "musica/fondo-7.mp3",
    "musica/fondo-8.mp3"
];
