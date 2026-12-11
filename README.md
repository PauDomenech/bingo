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
| L / B | Celebrar línea / bingo en todas las pantallas |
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
- `assets/fonts/` — tipografía Inter en local (no depende de internet)
- `version_anterior/` — copia de la interfaz anterior

Firebase usa las mismas rutas que antes (`bingo/drawnNumbers`) y una nueva, `bingo/evento`, para las celebraciones y comprobaciones.
