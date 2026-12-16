/* ==========================================================================
   Programa de premios del Bingo ACEBSA
   Edita aquí los nombres, premios y colores de cartón. El orden es el orden
   en que se juegan las partidas.

   - tipo "normal": se juega primero la línea y después el bingo.
   - tipo "antiquina": todos de pie; quien oye uno de sus números se sienta.
     Gana el último que queda de pie.
   - continua: true  → la partida empieza con las bolas de la anterior
     (mismo cartón, no se vacía el bombo).
   ========================================================================== */
window.CARTONES = {
    azul:  { nombre: "azul" },
    verde: { nombre: "verde" },
    rojo:  { nombre: "rojo" }
};

window.PREMIOS = [
    { nombre: "Tele",            carton: "azul",  tipo: "normal",    linea: "Detalle", bingo: "Tele" },
    { nombre: "Lote de Navidad", carton: "verde", tipo: "normal",    linea: "Detalle", bingo: "Lote de Navidad" },
    { nombre: "Antiquina",       carton: "rojo",  tipo: "antiquina", premio: "AirPods" },
    { nombre: "Jamón",           carton: "rojo",  tipo: "normal",    linea: "Detalle", bingo: "Jamón", continua: true }
];
