# Bingo ACEBSA · Navidad

Dos pantallas sincronizadas por Firebase:

- **`index.html`** — control (con contraseña). Saca bolas, canta línea/bingo, comprueba cartones, ajustes de voz.
- **`viewer.html`** — pantalla de invitados para el proyector. Sin contraseña.

## Arrancar

```powershell
cd "C:\Users\Pau Domenech\Desktop\BINGO"
npm install          # instala express y cookie-parser (faltaba cookie-parser)
npm start            # http://localhost:3000
```

Contraseña: variable `BINGO_PASSWORD` (por defecto `bingo123`) o la de respaldo del cliente.
También funciona con Live Server de VS Code (puerto 5502); en ese caso solo vale la contraseña de respaldo.

Docker:

```powershell
docker build -t acebsa-bingo .
docker run --rm -p 3000:3000 acebsa-bingo
```

> No abras los HTML con doble clic (`file://`): el navegador no deja cargar los audios con Web Audio y se usa el modo simple.

## Premios y partidas

El programa está en **`premios.js`** (nombres, premios, color de cartón y orden). Se juega por pasos:

1. Tele · cartón azul → línea (Detalle) → bingo (Tele)
2. Lote de Navidad · cartón verde → línea (Detalle) → bingo (Lote de Navidad)
3. Antiquina · cartón rojo → premio AirPods (todos de pie; gana el último que queda de pie)
4. Jamón · cartón rojo, **mismas bolas que la antiquina** → línea (Detalle) → bingo (Jamón)

En el control, **¡Cantan…!** (L) lanza la celebración, **Comprobar** (C) revisa el cartón (en la antiquina es válida si *no* ha salido ninguno) y **Dar por buena y seguir** (N) pasa al siguiente paso. Al cambiar de partida las bolas vuelven al bombo, salvo de la antiquina al jamón.
En Ajustes: selector de partida (para corregir) y **Empezar de nuevo desde la partida 1**.

Reglas de Firebase necesarias:

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "bingo": {
      ".read": true,
      "drawnNumbers": { ".write": true },
      "evento": { ".write": true },
      "paso": { ".write": true }
    }
  }
}
```

## Fotos de los premios

Deja las fotos en **`premios/`** con los nombres que indica `premios/LEEME.txt` (tele.png, lote.png, airpods.png, jamon.png, detalle.png). Salen en el programa del pie, junto a lo que se juega, en el aviso de cambio de partida y en la celebración. Si falta una, se ve el dibujo del cartón.

## Música de fondo

La canción está partida en **`musica/fondo-1.mp3` … `fondo-4.mp3`** (unos 20 MB cada una, para poder subirlas a GitHub). Suenan seguidas en bucle y baja sola cuando se canta un número o hay celebración. En Ajustes: encender/apagar, volumen, cuánto baja al cantar, elegir otra canción (se guarda en ese navegador) y *Probar bajada*. En la pantalla de invitados hay un botón de nota musical arriba a la derecha (sale al mover el ratón).

## Voces

| Carpeta | Qué es |
|---|---|
| `aud/` | Originales de ElevenLabs, sin tocar |
| `aud_mejorada/` | Misma voz procesada: nivelador palabra a palabra, compresión, +3 dB de presencia a 3 kHz, todas a -13 LUFS y pico a -1 dBTP |

Se elige en **Ajustes → Voz**. El volumen se puede subir hasta el 200 % (lleva limitador, no satura).

**Sonido en dos pantallas:** el control suena por defecto; la pantalla de invitados empieza en silencio y muestra el botón *Activar sonido en esta pantalla*. Si las dos van por los mismos altavoces, deja solo una con sonido o habrá eco.

## Atajos (control)

| Tecla | Acción |
|---|---|
| Espacio / Enter | Sacar bola |
| L | Cantan línea / bingo / antiquina (según la fase) |
| N | Dar por buena y pasar al siguiente paso |
| C | Comprobar cartón (se muestra en el proyector) |
| R | Repetir la voz de la última bola |
| Ctrl+Z | Deshacer la última bola |
| Esc | Cerrar la celebración |

En la pantalla de invitados: **F** o doble clic = pantalla completa, **M** = sonido.

## Archivos

- `comun.js` — estado, sincronización, audio, animaciones y celebraciones (compartido)
- `app.js` / `viewer.js` — lógica de cada pantalla
- `bingo.css` — estilos
- `firebase-init.js` — configuración de Firebase
- `assets/fonts/` — tipografía Archivo en local (no depende de internet)
- `premios/` — fotos de los premios
- `musica/` — música de fondo
- `version_anterior/` — copia de la interfaz anterior

Firebase usa las mismas rutas que antes (`bingo/drawnNumbers`) y una nueva, `bingo/evento`, para las celebraciones y comprobaciones.
