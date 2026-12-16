/* ==========================================================================
   Bingo ACEBSA — núcleo compartido
   Estado y sincronización (Firebase / BroadcastChannel / localStorage),
   motor de audio (Web Audio con fallback), escenario animado y overlays.
   ========================================================================== */
(() => {
    "use strict";

    const TOTAL = 90;
    const RUTA_ESTADO = "bingo/drawnNumbers";
    const RUTA_EVENTO = "bingo/evento";
    const CLAVE_LOCAL = "acebsa-bingo-state";
    const CLAVE_EVENTO = "acebsa-bingo-evento";
    const CANAL = "acebsa-bingo-sync";

    const db = window.db || null;
    const canal = "BroadcastChannel" in window ? new BroadcastChannel(CANAL) : null;
    const movimientoReducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let PAGINA = "control";

    /* ---------------------------------------------------------------- Prefs */
    const prefs = {
        leer(clave, defecto) {
            try {
                const v = localStorage.getItem("bingo-pref-" + clave);
                return v === null ? defecto : JSON.parse(v);
            } catch { return defecto; }
        },
        guardar(clave, valor) {
            try { localStorage.setItem("bingo-pref-" + clave, JSON.stringify(valor)); } catch {}
        }
    };

    /* ------------------------------------------------------------- Utilidades */
    const aArray = v => {
        if (Array.isArray(v)) return v;
        if (v && typeof v === "object") return Object.keys(v).sort((a, b) => a - b).map(k => v[k]);
        return [];
    };
    const limpiar = v => aArray(v).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL);
    const pad = n => String(n).padStart(2, "0");
    const esperar = ms => new Promise(r => setTimeout(r, ms));
    const mismaLista = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

    const UNIDADES = ["", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
    const ESPECIALES = {
        10: "diez", 11: "once", 12: "doce", 13: "trece", 14: "catorce", 15: "quince",
        16: "dieciséis", 17: "diecisiete", 18: "dieciocho", 19: "diecinueve", 20: "veinte",
        21: "veintiuno", 22: "veintidós", 23: "veintitrés", 24: "veinticuatro", 25: "veinticinco",
        26: "veintiséis", 27: "veintisiete", 28: "veintiocho", 29: "veintinueve"
    };
    const DECENAS = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
    const enLetras = n => {
        if (!n) return "";
        if (n < 10) return UNIDADES[n];
        if (ESPECIALES[n]) return ESPECIALES[n];
        const d = Math.floor(n / 10), u = n % 10;
        return u ? `${DECENAS[d]} y ${UNIDADES[u]}` : DECENAS[d];
    };

    /* --------------------------------------------------------- Sincronización */
    const oyentesEstado = new Set();
    const oyentesEvento = new Set();
    const emitirLocal = (set, dato) => set.forEach(fn => { try { fn(dato); } catch (e) { console.error(e); } });

    let modoLocal = !db;   // pasa a true si Firebase rechaza (p. ej. reglas caducadas)
    const esPermiso = err => String(err?.code || err?.message || err).toUpperCase().includes("PERMISSION");
    function pasarAModoLocal(err) {
        if (modoLocal) return;
        modoLocal = true;
        console.warn("Firebase sin permiso: se sigue en modo local (mismo navegador).", err);
        aviso("Firebase no deja escribir: revisa las reglas. Sigo en modo local", 6000);
    }

    function suscribirEstado(fn) {
        oyentesEstado.add(fn);
        if (oyentesEstado.size > 1) return;
        // Los canales locales se escuchan siempre: sirven de respaldo si Firebase falla
        canal?.addEventListener("message", e => {
            if (e.data?.tipo === "estado") emitirLocal(oyentesEstado, limpiar(e.data.lista));
        });
        window.addEventListener("storage", e => {
            if (e.key !== CLAVE_LOCAL || !e.newValue || !modoLocal) return;
            try { emitirLocal(oyentesEstado, limpiar(JSON.parse(e.newValue).drawn)); } catch {}
        });
        const leerLocal = () => {
            try { emitirLocal(oyentesEstado, limpiar(JSON.parse(localStorage.getItem(CLAVE_LOCAL) || "{}").drawn)); }
            catch { emitirLocal(oyentesEstado, []); }
        };
        if (db) {
            db.ref(RUTA_ESTADO).on("value", s => emitirLocal(oyentesEstado, limpiar(s.val())), err => {
                if (esPermiso(err)) { pasarAModoLocal(err); leerLocal(); }
                else { console.warn("Firebase (estado):", err); aviso("Sin conexión con Firebase"); }
            });
        } else {
            leerLocal();
        }
    }

    function guardarLocal(limpia) {
        canal?.postMessage({ tipo: "estado", lista: limpia });
        emitirLocal(oyentesEstado, limpia);
    }

    function guardarEstado(lista) {
        const limpia = limpiar(lista);
        try { localStorage.setItem(CLAVE_LOCAL, JSON.stringify({ drawn: limpia })); } catch {}
        if (db && !modoLocal) {
            return db.ref(RUTA_ESTADO).set(limpia).catch(err => {
                if (esPermiso(err)) { pasarAModoLocal(err); guardarLocal(limpia); return; }
                console.error("No se pudo guardar en Firebase", err);
                aviso("No se pudo sincronizar la bola");
                throw err;
            });
        }
        guardarLocal(limpia);
        return Promise.resolve();
    }

    function suscribirEvento(fn) {
        oyentesEvento.add(fn);
        if (oyentesEvento.size > 1) return;
        const entregar = ev => {
            // Ignora eventos viejos (al recargar la página no se repite la celebración)
            if (!ev || !ev.ts || Date.now() - ev.ts > 20000) return;
            emitirLocal(oyentesEvento, ev);
        };
        let primera = true;
        if (db) {
            db.ref(RUTA_EVENTO).on("value", s => {
                const ev = s.val();
                if (primera) { primera = false; if (ev && Date.now() - ev.ts > 4000) return; }
                entregar(ev);
            }, err => console.warn("Firebase (evento):", err));
        }
        canal?.addEventListener("message", e => { if (e.data?.tipo === "evento") entregar(e.data.evento); });
        window.addEventListener("storage", e => {
            if (e.key !== CLAVE_EVENTO || !e.newValue) return;
            try { entregar(JSON.parse(e.newValue)); } catch {}
        });
    }

    function emitirEvento(evento) {
        const ev = { ...evento, ts: Date.now() };
        if (db && !modoLocal) {
            return db.ref(RUTA_EVENTO).set(ev).catch(err => {
                // Si las reglas no dejan escribir la ruta, al menos funciona en este navegador
                console.warn("Evento no sincronizado por Firebase", err);
                canal?.postMessage({ tipo: "evento", evento: ev });
                emitirLocal(oyentesEvento, ev);
            });
        }
        try { localStorage.setItem(CLAVE_EVENTO, JSON.stringify(ev)); } catch {}
        canal?.postMessage({ tipo: "evento", evento: ev });
        emitirLocal(oyentesEvento, ev);
        return Promise.resolve();
    }


    /* ------------------------------------------------- Programa de premios */
    const PREMIOS = Array.isArray(window.PREMIOS) && window.PREMIOS.length ? window.PREMIOS
        : [{ nombre: "Bingo", carton: "rojo", tipo: "normal", linea: "Línea", bingo: "Bingo" }];
    // Lista plana de pasos: cada partida normal tiene línea y bingo; la antiquina, un solo paso
    const PASOS = [];
    PREMIOS.forEach((p, i) => {
        if (p.tipo === "antiquina") PASOS.push({ partida: i, fase: "antiquina" });
        else { PASOS.push({ partida: i, fase: "linea" }); PASOS.push({ partida: i, fase: "bingo" }); }
    });
    const NOMBRE_FASE = { linea: "Línea", bingo: "Bingo", antiquina: "Antiquina" };

    function infoPaso(paso) {
        const n = Math.max(0, Math.min(PASOS.length, Number(paso) || 0));
        if (n >= PASOS.length) {
            return { paso: n, fin: true, partida: null, total: PREMIOS.length, carton: PREMIOS[PREMIOS.length - 1].carton };
        }
        const { partida, fase } = PASOS[n];
        const p = PREMIOS[partida];
        const premio = fase === "antiquina" ? p.premio : p[fase];
        return {
            paso: n, fin: false, fase, partida, total: PREMIOS.length,
            p, carton: p.carton, premio,
            nombreFase: NOMBRE_FASE[fase],
            nombreCarton: (window.CARTONES?.[p.carton]?.nombre) || p.carton
        };
    }

    // ¿Al pasar de "desde" a "hasta" hay que vaciar el bombo?
    function vaciaBombo(desde, hasta) {
        const a = infoPaso(desde), b = infoPaso(hasta);
        if (b.fin) return false;
        if (a.fin) return true;
        return a.partida !== b.partida && !b.p.continua;
    }

    /* ------------------------------------------------------- Paso actual */
    const RUTA_PASO = "bingo/paso";
    const CLAVE_PASO = "acebsa-bingo-paso";
    const oyentesPaso = new Set();
    let pasoSinPermiso = false;

    const leerPasoLocal = () => { try { return Number(localStorage.getItem(CLAVE_PASO)) || 0; } catch { return 0; } };

    function suscribirPaso(fn) {
        oyentesPaso.add(fn);
        if (oyentesPaso.size > 1) return;
        canal?.addEventListener("message", e => { if (e.data?.tipo === "paso") emitirLocal(oyentesPaso, Number(e.data.paso) || 0); });
        window.addEventListener("storage", e => {
            if (e.key === CLAVE_PASO && (modoLocal || pasoSinPermiso)) emitirLocal(oyentesPaso, Number(e.newValue) || 0);
        });
        if (db && !modoLocal) {
            db.ref(RUTA_PASO).on("value", s => emitirLocal(oyentesPaso, Number(s.val()) || 0), err => {
                console.warn("Firebase (paso):", err);
                pasoSinPermiso = true;
                emitirLocal(oyentesPaso, leerPasoLocal());
            });
        } else {
            emitirLocal(oyentesPaso, leerPasoLocal());
        }
    }

    function guardarPaso(paso) {
        const n = Math.max(0, Math.min(PASOS.length, Number(paso) || 0));
        try { localStorage.setItem(CLAVE_PASO, String(n)); } catch {}
        const local = () => { canal?.postMessage({ tipo: "paso", paso: n }); emitirLocal(oyentesPaso, n); };
        if (db && !modoLocal && !pasoSinPermiso) {
            return db.ref(RUTA_PASO).set(n).catch(err => {
                // Si las reglas aún no incluyen "paso", no rompemos el resto de la sincronización
                console.warn("Firebase no deja guardar el paso", err);
                pasoSinPermiso = true;
                aviso("Falta la regla \"paso\" en Firebase: la partida solo se sincroniza en este navegador", 6000);
                local();
            });
        }
        local();
        return Promise.resolve();
    }

    function aplicarTema(info) {
        document.documentElement.dataset.carton = info.carton || "rojo";
    }

    /* Foto del premio de un paso (línea → fotoLinea; bingo/antiquina → foto) */
    const fotoDe = info => !info || info.fin ? "" : (info.fase === "linea" ? (info.p.fotoLinea || "") : (info.p.foto || ""));
    // Si la foto no existe, el contenedor muestra la ilustración del cartón
    const htmlFoto = (src, alt = "") => src
        ? `<img src="${src}" alt="${alt}" loading="eager" onerror="this.parentElement.classList.add('sin-foto');this.remove()">`
        : "";
    const contenedorFoto = (src, clase, alt) =>
        `<div class="${clase}${src ? "" : " sin-foto"}">${htmlFoto(src, alt)}${miniCarton()}</div>`;
    function miniCarton() {
        const filas = Array.from({ length: 3 }, (_, r) =>
            `<div class="mini-fila">${Array.from({ length: 9 }, (_, c) => `<i class="${(r * 7 + c * 3) % 5 < 2 ? "lleno" : ""}"></i>`).join("")}</div>`).join("");
        return `<div class="mini-carton" aria-hidden="true">${filas}</div>`;
    }

    /* Programa completo de premios (pie de pantalla) */
    function pintarPrograma(caja, info) {
        if (!caja) return;
        caja.innerHTML = PREMIOS.map((p, i) => {
            const estado = info.fin || i < info.partida ? "hecho" : i === info.partida ? "actual" : "pendiente";
            const carton = (window.CARTONES?.[p.carton]?.nombre) || p.carton;
            const premios = p.tipo === "antiquina" ? `Premio: ${p.premio}` : `Línea: ${p.linea}. Bingo: ${p.bingo}`;
            const nota = p.continua ? `Cartón ${carton}, con las bolas de la partida anterior` : `Cartón ${carton}`;
            const ahora = estado === "actual"
                ? `<em class="prog-estado">${info.fase === "antiquina" ? "Se juega ahora" : info.fase === "linea" ? "Se juega la línea" : "Se juega el bingo"}</em>`
                : estado === "hecho" ? `<em class="prog-estado">Jugada</em>` : "";
            return `<div class="prog-item ${estado}" data-carton="${p.carton}">
                ${contenedorFoto(p.foto, "prog-foto", "")}
                <div class="prog-texto">
                    <strong>${p.nombre}</strong>
                    <small>${nota}</small>
                    <small>${premios}</small>
                    ${ahora}
                </div>
            </div>`;
        }).join("");
    }

    /* Rótulo de lo que se juega ahora, encima de la bola */
    function pintarAhora(caja, info) {
        if (!caja) return;
        if (info.fin) {
            caja.innerHTML = `<div class="ahora-texto"><h2 class="ahora-titulo">Fin del bingo</h2><p class="ahora-premio">Gracias por jugar. Felices fiestas.</p></div>`;
            return;
        }
        const regla = info.fase === "antiquina"
            ? `<p class="ahora-regla">Todos de pie. Si sale uno de tus números, siéntate. Gana el último que quede de pie.</p>` : "";
        caja.innerHTML = `
            ${contenedorFoto(fotoDe(info), "ahora-foto", info.premio)}
            <div class="ahora-texto">
                <p class="ahora-partida"><i class="muestra"></i>Partida ${info.partida + 1} de ${info.total}, cartón ${info.nombreCarton}</p>
                <h2 class="ahora-titulo">${info.nombreFase}</h2>
                <p class="ahora-premio">Premio: ${info.premio}</p>
                ${regla}
            </div>`;
    }

    /* ------------------------------------------- Almacén local (IndexedDB) */
    // Guarda la canción elegida en Ajustes para que siga ahí al recargar
    const almacen = (() => {
        let base = null;
        const abrir = () => base || (base = new Promise((res, rej) => {
            const r = indexedDB.open("bingo-acebsa", 1);
            r.onupgradeneeded = () => r.result.createObjectStore("archivos");
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        }));
        const tx = async (modo, fn) => {
            const db = await abrir();
            return new Promise((res, rej) => {
                const t = db.transaction("archivos", modo);
                const q = fn(t.objectStore("archivos"));
                t.oncomplete = () => res(q?.result);
                t.onerror = () => rej(t.error);
            });
        };
        return {
            leer: k => tx("readonly", s => s.get(k)),
            guardar: (k, v) => tx("readwrite", s => s.put(v, k)),
            borrar: k => tx("readwrite", s => s.delete(k))
        };
    })();

    /* ------------------------------------------------------------------ Audio */
    const audio = (() => {
        const CARPETAS = { mejorada: "aud_mejorada", original: "aud" };
        const cache = new Map();
        const elemento = new Audio();
        let ctx = null, ganancia = null, fuente = null;
        let webAudio = location.protocol !== "file:" && !!(window.AudioContext || window.webkitAudioContext);

        const voz = () => (CARPETAS[prefs.leer("voz", "mejorada")] ? prefs.leer("voz", "mejorada") : "mejorada");
        const carpeta = () => CARPETAS[voz()];
        const volumen = () => Number(prefs.leer("volumen", 1)) || 1;

        function contexto() {
            if (!webAudio) return null;
            if (!ctx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                ctx = new AC();
                ganancia = ctx.createGain();
                // Limitador suave: permite subir por encima del 100 % sin distorsionar
                const lim = ctx.createDynamicsCompressor();
                lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 12;
                lim.attack.value = 0.002; lim.release.value = 0.12;
                ganancia.connect(lim); lim.connect(ctx.destination);
                ganancia.gain.value = volumen();
            }
            return ctx;
        }

        async function desbloquear() {
            const c = contexto();
            if (c && c.state !== "running") { try { await c.resume(); } catch {} }
            return !c || c.state === "running";
        }

        const faltan = new Set(); // carpetas que no existen en el servidor (p. ej. no subidas a GitHub)
        const urlDe = (n, c = carpeta()) => `${faltan.has(c) ? CARPETAS.original : c}/${n}.mp3`;

        function buffer(n) {
            const url = urlDe(n);
            if (cache.has(url)) return cache.get(url);
            const pedir = u => fetch(u).then(r => { if (!r.ok) throw Object.assign(new Error(`${u}: ${r.status}`), { status: r.status }); return r.arrayBuffer(); });
            const p = pedir(url)
                .catch(err => {
                    // Si falta la voz mejorada, usamos la original en vez de quedarnos mudos
                    if (err.status === 404 && !url.startsWith(CARPETAS.original + "/")) {
                        if (!faltan.has(carpeta())) console.warn(`No se encuentra ${carpeta()}/: uso la voz original`);
                        faltan.add(carpeta());
                        return pedir(urlDe(n));
                    }
                    throw err;
                })
                .then(ab => contexto().decodeAudioData(ab));
            cache.set(url, p);
            p.catch(() => cache.delete(url));
            return p;
        }

        async function precargar() {
            if (!contexto()) return;
            try { await buffer(1); } catch {}
            let i = 2;
            const trabajador = async () => { while (i <= TOTAL) { const n = i++; try { await buffer(n); } catch {} } };
            await Promise.all([trabajador(), trabajador(), trabajador(), trabajador()]);
        }

        function parar() {
            try { fuente?.stop(); } catch {}
            fuente = null;
            try { elemento.pause(); } catch {}
        }

        async function decir(n) {
            parar();
            if (contexto()) {
                try {
                    if (!(await desbloquear())) return; // sin gesto del usuario el navegador no deja sonar
                    const b = await buffer(n);
                    const s = ctx.createBufferSource();
                    s.buffer = b; s.connect(ganancia); s.start();
                    fuente = s;
                    // Devuelve una promesa que se cumple cuando termina la voz
                    return new Promise(res => { s.onended = res; setTimeout(res, (b.duration + 1) * 1000); });
                } catch (e) { console.warn("Web Audio no disponible, uso <audio>", e); }
            }
            elemento.src = urlDe(n);
            elemento.volume = Math.min(1, volumen());
            return new Promise(res => {
                elemento.onended = res;
                elemento.play().catch(res);
                setTimeout(res, 8000);
            });
        }

        /* ---------- Música de fondo: suena en bucle y baja cuando se canta ---------- */
        const musica = (() => {
            const el = new Audio();
            el.preload = "auto";
            let nodo = null, g = null, temporizador = null, urlActual = "", objetoURL = "";
            // Lista de canciones (premios.js → window.MUSICA). Se reproducen en orden y vuelven a empezar.
            const lista = () => (Array.isArray(window.MUSICA) && window.MUSICA.length ? window.MUSICA : ["musica/fondo.mp3"]);
            let indice = 0, propia = false, fallos = 0;
            const vol = () => Number(prefs.leer("musica-vol", 0.35));
            const baja = () => Number(prefs.leer("musica-baja", 0.2));   // fracción del volumen mientras se canta
            let bajada = false;

            el.addEventListener("ended", () => {
                // Con varias partes, al acabar una empieza la siguiente
                if (el.loop) return;
                indice = (indice + 1) % lista().length;
                cargar().then(() => el.play().catch(() => {}));
            });
            el.addEventListener("playing", () => { fallos = 0; });
            el.addEventListener("error", () => {
                if (!urlActual) return;
                if (!propia && lista().length > 1 && fallos < lista().length) {
                    fallos++;
                    indice = (indice + 1) % lista().length;
                    cargar().then(() => el.play().catch(() => {}));
                    return;
                }
                aviso(`No encuentro la música (${urlActual.startsWith("blob:") ? "canción elegida en Ajustes" : urlActual}). Revisa la carpeta musica/`, 6000);
            });

            async function fuenteMusica() {
                try {
                    const blob = await almacen.leer("musica");
                    if (blob) {
                        propia = true;
                        if (!objetoURL) objetoURL = URL.createObjectURL(blob);
                        return { url: objetoURL, nombre: blob.name || "canción elegida" };
                    }
                } catch {}
                propia = false;
                const l = lista();
                return { url: l[indice % l.length], nombre: l.length > 1 ? `musica/ (${l.length} partes seguidas)` : l[0] };
            }

            function conectar() {
                const c = contexto();
                if (!c || nodo) return;
                try {
                    nodo = c.createMediaElementSource(el);
                    g = c.createGain();
                    g.gain.value = bajada ? vol() * baja() : vol();
                    nodo.connect(g); g.connect(c.destination);
                } catch (e) { console.warn("Música sin Web Audio", e); nodo = null; g = null; }
            }

            function rampa(valor, segundos) {
                if (g && ctx) {
                    const t = ctx.currentTime;
                    g.gain.cancelScheduledValues(t);
                    g.gain.setValueAtTime(g.gain.value, t);
                    g.gain.linearRampToValueAtTime(valor, t + segundos);
                } else {
                    el.volume = Math.max(0, Math.min(1, valor));
                }
            }

            async function cargar() {
                const f = await fuenteMusica();
                el.loop = propia || lista().length === 1;
                if (f.url !== urlActual) { urlActual = f.url; el.src = f.url; }
                return f;
            }

            return {
                async encender() {
                    await cargar();
                    conectar();
                    await desbloquear();
                    if (!g) el.volume = bajada ? vol() * baja() : vol();
                    try { await el.play(); } catch (e) { if (e.name !== "AbortError") console.warn("Música:", e); }
                },
                apagar() { el.pause(); },
                sonando: () => !el.paused,
                bajar() {
                    clearTimeout(temporizador);
                    bajada = true;
                    rampa(vol() * baja(), 0.35);
                },
                subir(retardo = 500) {
                    clearTimeout(temporizador);
                    temporizador = setTimeout(() => { bajada = false; rampa(vol(), 1.6); }, retardo);
                },
                aplicarVolumen() { rampa(bajada ? vol() * baja() : vol(), 0.2); },
                async cambiarArchivo(fichero) {
                    if (fichero) await almacen.guardar("musica", fichero); else await almacen.borrar("musica");
                    if (objetoURL) { URL.revokeObjectURL(objetoURL); objetoURL = ""; }
                    const sonaba = !el.paused;
                    const f = await cargar();
                    if (sonaba) { try { await el.play(); } catch {} }
                    return f.nombre;
                },
                async nombre() { return (await fuenteMusica()).nombre; }
            };
        })();

        /* Canta un número bajando la música mientras habla */
        async function cantar(n) {
            const conMusica = musica.sonando();
            if (conMusica) musica.bajar();
            try { await decir(n); } finally { if (conMusica) musica.subir(450); }
        }

        function tono(notas) {
            const c = contexto();
            if (!c || c.state !== "running") return;
            const t0 = c.currentTime + 0.02;
            notas.forEach(({ f, t = 0, d = 0.35, v = 0.2, tipo = "sine" }) => {
                const o = c.createOscillator(), g = c.createGain();
                o.type = tipo; o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, t0 + t);
                g.gain.exponentialRampToValueAtTime(v, t0 + t + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + d);
                o.connect(g); g.connect(ganancia);
                o.start(t0 + t); o.stop(t0 + t + d + 0.05);
            });
        }

        const efectos = () => prefs.leer("efectos", true);
        return {
            desbloquear, precargar, decir, parar, cantar, musica,
            voz,
            cambiarVoz(v) { prefs.guardar("voz", v); cache.clear(); precargar(); },
            cambiarVolumen(v) { prefs.guardar("volumen", v); if (ganancia) ganancia.gain.value = v; elemento.volume = Math.min(1, v); },
            volumen,
            tic() { if (efectos()) tono([{ f: 1900, d: 0.035, v: 0.035, tipo: "triangle" }]); },
            campanilla() { if (efectos()) tono([{ f: 1318.5, d: 0.55, v: 0.16 }, { f: 1975.5, t: 0.07, d: 0.7, v: 0.1 }]); },
            fanfarria(tipo) {
                if (!efectos()) return;
                if (musica.sonando()) { musica.bajar(); musica.subir(1800); }
                const T = "triangle";
                const base = tipo === "bingo"
                    ? [[523.3, 0], [659.3, .12], [784, .24], [1046.5, .36], [784, .52], [1046.5, .64]]
                    : [[659.3, 0], [784, .12], [987.8, .24]];
                tono(base.map(([f, t], i) => ({ f, t, d: i === base.length - 1 ? 0.9 : 0.22, v: 0.16, tipo: T })));
            }
        };
    })();

    /* ----------------------------------------------------------------- Avisos */
    function aviso(texto, ms = 2600) {
        let caja = document.querySelector(".avisos");
        if (!caja) { caja = document.createElement("div"); caja.className = "avisos"; document.body.appendChild(caja); }
        const el = document.createElement("div");
        el.className = "aviso"; el.textContent = texto;
        caja.appendChild(el);
        setTimeout(() => { el.classList.add("sale"); setTimeout(() => el.remove(), 400); }, ms);
    }

    /* ----------------------------------------------------------- FLIP helper */
    function flip(contenedor, cambiar) {
        const antes = new Map();
        contenedor.querySelectorAll("[data-n]").forEach(el => antes.set(el.dataset.n, el.getBoundingClientRect()));
        cambiar();
        if (movimientoReducido) return;
        contenedor.querySelectorAll("[data-n]").forEach((el, i) => {
            const r0 = antes.get(el.dataset.n), r1 = el.getBoundingClientRect();
            if (r0) {
                const dx = r0.left - r1.left, dy = r0.top - r1.top;
                if (dx || dy) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }],
                    { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" });
            } else {
                el.animate([{ transform: "scale(.2) rotate(-45deg)", opacity: 0 }, { transform: "none", opacity: 1 }],
                    { duration: 560, delay: i * 30, easing: "cubic-bezier(.34,1.56,.64,1)", fill: "backwards" });
            }
        });
    }

    /* ------------------------------------------------------------ Mini bola */
    const miniBola = (n, extra = "") => `<span class="mbola ${extra}" data-n="${n}"><b>${pad(n)}</b></span>`;

    /* ------------------------------------------------------------- Escenario */
    class Escenario {
        constructor(o) {
            this.o = o;
            this.mostrado = [];
            this.pendiente = null;
            this.animando = false;
            this.primera = true;
            this.construirCarton();
        }

        construirCarton() {
            const f = document.createDocumentFragment();
            for (let n = 1; n <= TOTAL; n++) {
                const c = document.createElement("div");
                c.className = "celda";
                c.dataset.numero = n;
                c.style.setProperty("--i", ((n - 1) % 10) + Math.floor((n - 1) / 10));
                c.innerHTML = `<span>${pad(n)}</span>`;
                f.appendChild(c);
            }
            this.o.carton.appendChild(f);
            this.o.carton.classList.add("entrando");
            setTimeout(() => this.o.carton.classList.remove("entrando"), 1800);
        }

        sonidoActivo() { return prefs.leer("sonido-" + PAGINA, PAGINA === "control"); }

        procesar(lista) {
            this.pendiente = lista;
            if (!this.animando) this.siguiente();
        }

        async siguiente() {
            const lista = this.pendiente;
            this.pendiente = null;
            if (!lista) return;
            const nueva = lista.length === this.mostrado.length + 1 && mismaLista(lista.slice(1), this.mostrado);
            if (nueva && !this.primera) {
                this.animando = true;
                this.o.alCambiarAnimacion?.(true);
                try { await this.revelar(lista); } catch (e) { console.error(e); this.pintar(lista); }
                this.animando = false;
                this.o.alCambiarAnimacion?.(false);
            } else {
                this.pintar(lista);
            }
            this.primera = false;
            if (this.pendiente) this.siguiente();
        }

        pintar(lista) {
            this.mostrado = lista.slice();
            const ult = lista[0];
            this.o.numero.textContent = ult ? pad(ult) : "--";
            if (this.o.letras) {
                const t = ult ? enLetras(ult) : "Esperando la primera bola";
                this.o.letras.textContent = t.charAt(0).toUpperCase() + t.slice(1);
            }
            this.o.bola.classList.toggle("vacia", !ult);
            this.marcarCarton(lista);
            this.pintarUltimas(lista);
            this.pintarContador(lista);
        }

        marcarCarton(lista) {
            const salidas = new Set(lista);
            this.o.carton.querySelectorAll(".celda").forEach(c => {
                const n = Number(c.dataset.numero);
                c.classList.toggle("salida", salidas.has(n));
                c.classList.toggle("ultima", n === lista[0]);
            });
        }

        pintarUltimas(lista) {
            const caja = this.o.ultimas;
            if (!caja) return;
            const max = this.o.maxUltimas || 8;
            flip(caja, () => {
                caja.innerHTML = lista.length > 1
                    ? lista.slice(1, max + 1).map(n => miniBola(n)).join("")
                    : `<span class="ultimas-vacio">Aquí irán apareciendo las bolas anteriores</span>`;
            });
        }

        pintarContador(lista) {
            const { contador, progreso, restantes } = this.o;
            if (contador) contador.textContent = String(lista.length);
            if (progreso) progreso.style.transform = `scaleX(${lista.length / TOTAL})`;
            if (restantes) {
                const r = TOTAL - lista.length;
                restantes.textContent = r === 0 ? "bombo vacío" : `(quedan ${r})`;
            }
        }

        /* La etiqueta blanca se desliza por la superficie de la bola: parece que rueda */
        async revelar(lista) {
            const n = lista[0];
            const { bola, etiqueta, numero, letras } = this.o;
            const lento = !movimientoReducido;
            const sonido = this.sonidoActivo();

            bola.classList.remove("vacia");
            letras?.classList.add("oculto");

            if (lento) {
                bola.classList.add("rodando");
                const pasos = [70, 70, 80, 90, 105, 125, 150, 185];
                for (const ms of pasos) {
                    await etiqueta.animate(
                        [{ transform: "none" }, { transform: "translate(118%, -8%) scale(.55, .9)" }],
                        { duration: ms, easing: "cubic-bezier(.5,0,1,1)" }).finished;
                    let r; do { r = 1 + Math.floor(Math.random() * TOTAL); } while (r === n);
                    numero.textContent = pad(r);
                    if (sonido) audio.tic();
                    await etiqueta.animate(
                        [{ transform: "translate(-118%, 8%) scale(.55, .9)" }, { transform: "none" }],
                        { duration: ms, easing: "cubic-bezier(0,0,.5,1)" }).finished;
                }
                await etiqueta.animate(
                    [{ transform: "none" }, { transform: "translate(118%, -8%) scale(.55, .9)" }],
                    { duration: 210, easing: "cubic-bezier(.5,0,1,1)" }).finished;
                numero.textContent = pad(n);
                bola.classList.remove("rodando");
                etiqueta.animate([
                    { transform: "translate(-118%, 8%) scale(.55, .9)" },
                    { transform: "translate(7%, -1%) scale(1.02)", offset: .7 },
                    { transform: "none" }
                ], { duration: 620, easing: "cubic-bezier(.2,.8,.3,1)" });
                bola.animate([
                    { transform: "none" }, { transform: "scale(1.045, .955)", offset: .55 },
                    { transform: "scale(.985, 1.015)", offset: .8 }, { transform: "none" }
                ], { duration: 640, delay: 300, easing: "ease-out" });
                setTimeout(() => this.onda(bola.parentElement), 380);
            } else {
                numero.textContent = pad(n);
            }

            if (sonido) setTimeout(() => {
                if (audio.musica.sonando()) audio.musica.bajar();
                audio.campanilla();
                setTimeout(() => audio.cantar(n), 160);
            }, lento ? 380 : 0);

            if (letras) {
                setTimeout(() => {
                    const t = enLetras(n);
                    letras.textContent = t.charAt(0).toUpperCase() + t.slice(1);
                    letras.classList.remove("oculto");
                    if (lento) letras.animate([{ transform: "translateY(10px)", opacity: 0 }, { transform: "none", opacity: 1 }],
                        { duration: 500, easing: "cubic-bezier(.2,.8,.2,1)" });
                }, lento ? 450 : 0);
            }

            await esperar(lento ? 1000 : 50);
            const celda = this.o.carton.querySelector(`[data-numero="${n}"]`);
            if (lento && celda) await this.volar(etiqueta, celda.firstElementChild, n);

            this.pintar(lista);
            if (lento && celda) {
                celda.firstElementChild.animate(
                    [{ transform: "scale(1.35)" }, { transform: "scale(.92)" }, { transform: "none" }],
                    { duration: 520, easing: "cubic-bezier(.34,1.56,.64,1)" });
                this.onda(celda, "onda-celda");
            }
            await esperar(lento ? 250 : 0);
        }

        onda(host, clase = "onda") {
            const o = document.createElement("span");
            o.className = clase;
            host.appendChild(o);
            o.addEventListener("animationend", () => o.remove());
        }

        volar(origen, destino, n) {
            const a = origen.getBoundingClientRect(), b = destino.getBoundingClientRect();
            const lado = Math.min(a.width * .7, 150);
            const ficha = document.createElement("div");
            ficha.className = "volando";
            ficha.innerHTML = miniBola(n);
            ficha.style.cssText = `width:${lado}px;height:${lado}px;left:${a.left + a.width / 2 - lado / 2}px;top:${a.top + a.height / 2 - lado / 2}px;--t:${lado}px`;
            document.body.appendChild(ficha);
            const dx = b.left + b.width / 2 - (a.left + a.width / 2);
            const dy = b.top + b.height / 2 - (a.top + a.height / 2);
            const esc = b.width / lado;
            const anim = ficha.animate([
                { transform: "translate(0,0) scale(.6)", opacity: 0 },
                { transform: `translate(${dx * .3}px,${dy * .3 - 70}px) scale(1) rotate(120deg)`, opacity: 1, offset: .35 },
                { transform: `translate(${dx}px,${dy}px) scale(${esc}) rotate(360deg)`, opacity: 1 }
            ], { duration: 800, easing: "cubic-bezier(.45,0,.2,1)" });
            return anim.finished.then(() => ficha.remove());
        }
    }

    /* ------------------------------------------- Lluvia de bolas (física 2D) */
    const TONOS = {
        rojo:  ["#ff8b80", "#f2463b", "#E3241B", "#7a0b06"],
        azul:  ["#9cc0ff", "#4a86ee", "#1E63D6", "#0a2c6e"],
        verde: ["#8fe3b3", "#37b872", "#1B9A57", "#09462a"]
    };
    function lluviaDeBolas(lienzo, numeros) {
        const ctx = lienzo.getContext("2d");
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        let W, H;
        const medir = () => {
            W = innerWidth; H = innerHeight;
            lienzo.width = W * dpr; lienzo.height = H * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        medir();
        const R = Math.max(18, Math.min(42, W * .024));

        // Sprite de cada bola dibujado una vez
        const sprites = new Map();
        const sprite = n => {
            if (sprites.has(n)) return sprites.get(n);
            const s = Math.ceil(R * 2 * dpr) + 4, c = document.createElement("canvas");
            c.width = c.height = s;
            const g = c.getContext("2d"), m = s / 2, r = R * dpr;
            let gr = g.createRadialGradient(m - r * .35, m - r * .45, r * .05, m, m, r);
            const col = TONOS[document.documentElement.dataset.carton] || TONOS.rojo;
            gr.addColorStop(0, col[0]); gr.addColorStop(.3, col[1]); gr.addColorStop(.65, col[2]); gr.addColorStop(1, col[3]);
            g.fillStyle = gr; g.beginPath(); g.arc(m, m, r, 0, Math.PI * 2); g.fill();
            gr = g.createRadialGradient(m - r * .12, m - r * .15, 0, m, m, r * .6);
            gr.addColorStop(0, "#ffffff"); gr.addColorStop(1, "#ececea");
            g.fillStyle = gr; g.beginPath(); g.arc(m, m, r * .58, 0, Math.PI * 2); g.fill();
            g.fillStyle = "#0B0B0C";
            g.font = `800 ${r * .52}px "Inter Variable", Inter, system-ui, sans-serif`;
            g.textAlign = "center"; g.textBaseline = "middle";
            g.fillText(pad(n), m, m + r * .03);
            sprites.set(n, c);
            return c;
        };
        const brillo = (() => {
            const s = Math.ceil(R * 2 * dpr) + 4, c = document.createElement("canvas");
            c.width = c.height = s;
            const g = c.getContext("2d"), m = s / 2, r = R * dpr;
            const gr = g.createRadialGradient(m - r * .38, m - r * .5, 0, m - r * .38, m - r * .5, r * .45);
            gr.addColorStop(0, "rgba(255,255,255,.75)"); gr.addColorStop(1, "rgba(255,255,255,0)");
            g.fillStyle = gr; g.fillRect(0, 0, s, s);
            return c;
        })();

        const bolas = [];
        numeros.forEach((n, i) => setTimeout(() => bolas.push({
            n, x: R + Math.random() * (W - 2 * R), y: -R - Math.random() * 80,
            vx: (Math.random() - .5) * 4, vy: Math.random() * 2, a: Math.random() * 6.28
        }), i * (1600 / numeros.length)));

        let raf = 0, vivo = true;
        const G = .45, REBOTE = .42;
        const paso = () => {
            for (const b of bolas) {
                b.vy += G; b.x += b.vx; b.y += b.vy;
                if (b.y > H - R) { b.y = H - R; b.vy *= -REBOTE; b.vx *= .96; }
                if (b.x < R) { b.x = R; b.vx *= -REBOTE; }
                if (b.x > W - R) { b.x = W - R; b.vx *= -REBOTE; }
            }
            for (let i = 0; i < bolas.length; i++) for (let j = i + 1; j < bolas.length; j++) {
                const p = bolas[i], q = bolas[j];
                const dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy, min = 2 * R;
                if (d2 > 0 && d2 < min * min) {
                    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, solape = (min - d) / 2;
                    p.x -= nx * solape; p.y -= ny * solape; q.x += nx * solape; q.y += ny * solape;
                    const rv = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
                    if (rv < 0) {
                        const imp = -(1 + REBOTE) * rv / 2;
                        p.vx -= imp * nx; p.vy -= imp * ny; q.vx += imp * nx; q.vy += imp * ny;
                    }
                }
            }
            ctx.clearRect(0, 0, W, H);
            const s = R * 2 + 4 / dpr;
            for (const b of bolas) {
                b.a += b.vx / R;
                ctx.save(); ctx.translate(b.x, b.y);
                ctx.globalAlpha = .18; ctx.fillStyle = "#000";
                ctx.beginPath(); ctx.ellipse(0, R * .95, R * .8, R * .18, 0, 0, Math.PI * 2); ctx.fill();
                ctx.globalAlpha = 1;
                ctx.rotate(b.a); ctx.drawImage(sprite(b.n), -s / 2, -s / 2, s, s);
                ctx.rotate(-b.a); ctx.drawImage(brillo, -s / 2, -s / 2, s, s);
                ctx.restore();
            }
            if (vivo) raf = requestAnimationFrame(paso);
        };
        paso();
        addEventListener("resize", medir);
        return () => { vivo = false; cancelAnimationFrame(raf); removeEventListener("resize", medir); };
    }

    /* ------------------------------------------------------ Overlays / show */
    let overlayActual = null, cierreAuto = null, pararLluvia = null;

    function cerrarOverlay() {
        clearTimeout(cierreAuto);
        if (!overlayActual) return;
        const o = overlayActual;
        overlayActual = null;
        o.classList.add("saliendo");
        setTimeout(() => { pararLluvia?.(); pararLluvia = null; o.remove(); }, 500);
    }

    function abrirOverlay(html, clase, duracion) {
        if (overlayActual) { pararLluvia?.(); pararLluvia = null; overlayActual.remove(); overlayActual = null; }
        clearTimeout(cierreAuto);
        const o = document.createElement("div");
        o.className = "overlay " + clase;
        o.innerHTML = `<canvas class="lluvia"></canvas>${html}`;
        document.body.appendChild(o);
        overlayActual = o;
        o.addEventListener("click", () => cerrarOverlay());
        if (duracion) cierreAuto = setTimeout(cerrarOverlay, duracion);
        return o;
    }

    function llover(o, salidas, cuantas) {
        if (movimientoReducido) return;
        const base = salidas.length ? salidas.slice() : [];
        while (base.length < cuantas) base.push(1 + Math.floor(Math.random() * TOTAL));
        const nums = base.sort(() => Math.random() - .5).slice(0, cuantas);
        pararLluvia = lluviaDeBolas(o.querySelector(".lluvia"), nums);
    }

    const conSonido = () => prefs.leer("sonido-" + PAGINA, PAGINA === "control");

    /* modo "antiquina": el cartón es bueno si NINGUNO de sus números ha salido */
    function comprobar(numeros, salidas, modo = "normal") {
        const anti = modo === "antiquina";
        const set = new Set(salidas);
        const lista = [...new Set(limpiar(numeros))];
        const bueno = n => anti ? !set.has(n) : set.has(n);
        const malos = lista.filter(n => !bueno(n));
        const ok = lista.length > 0 && malos.length === 0;
        const PASO = 260, INICIO = 500;
        const fin = INICIO + lista.length * PASO + 200;
        const TIC = `<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
        const CRUZ = `<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
        const fichas = lista.map((n, i) => `
            <div class="comp-item ${bueno(n) ? "si" : "no"}${anti ? " anti" : ""}" style="--d:${INICIO + i * PASO}ms">
                <span class="comp-bola"><b>${pad(n)}</b></span>
                <span class="comp-marca">${bueno(n) ? TIC : CRUZ}</span>
            </div>`).join("");
        let titulo, detalle;
        if (anti) {
            titulo = ok ? "Antiquina correcta" : malos.length === 1 ? "Ha salido un número" : `Han salido ${malos.length} números`;
            detalle = ok ? `No ha salido ninguno de los ${lista.length} números` : `Ya habían salido: ${malos.map(pad).join(", ")}`;
        } else {
            titulo = ok ? "Cartón correcto" : malos.length === 1 ? "Falta un número" : `Faltan ${malos.length} números`;
            detalle = ok ? `Han salido los ${lista.length} números` : `Han salido ${lista.length - malos.length} de ${lista.length} · no ha salido ${malos.map(pad).join(", ")}`;
        }
        const o = abrirOverlay(`
            <div class="comp-tarjeta" style="--fin:${fin}ms;--dur:${fin - INICIO}ms">
                <div class="comp-progreso"><span></span></div>
                <div class="comp-cabeza">
                    <span class="comp-etiqueta">${anti ? "Comprobación de antiquina" : "Comprobación de cartón"}</span>
                    <span class="comp-cuenta">${anti ? "no debe haber salido ninguno" : `${lista.length} números`}</span>
                </div>
                <div class="comp-rejilla">${fichas}</div>
                <div class="comp-veredicto ${ok ? "ok" : "ko"}">
                    <span class="comp-icono">${ok
                        ? `<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
                        : `<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`}</span>
                    <div><strong>${titulo}</strong><span>${detalle}</span></div>
                </div>
            </div>`, "comprobacion", 20000);
        o.querySelector(".comp-tarjeta").addEventListener("click", e => e.stopPropagation());
        lista.forEach((n, i) => setTimeout(() => { if (o.isConnected && conSonido()) audio.tic(); }, INICIO + i * PASO));
        setTimeout(() => {
            if (!o.isConnected) return;
            if (ok) { llover(o, salidas, 40); if (conSonido()) audio.fanfarria("bingo"); }
        }, fin);
        return { ok, malos, total: lista.length };
    }

    /* Anuncio al cambiar de paso: qué se juega, el premio (con foto) y qué cartón */
    function anunciar(info, anterior) {
        if (info.fin) {
            const o = abrirOverlay(`
                <div class="cel">
                    <h2 class="cel-palabra"><span class="mascara"><span>Fin del bingo</span></span></h2>
                    <p class="cel-sub">Gracias por jugar. Felices fiestas.</p>
                </div>`, "celebracion", 15000);
            llover(o, [], 60);
            return;
        }
        const nueva = !anterior || anterior.fin || anterior.partida !== info.partida;
        const mismasBolas = nueva && info.p.continua && anterior && anterior.partida === info.partida - 1;
        let fase, texto;
        if (info.fase === "antiquina") {
            fase = "Antiquina";
            texto = `Todos de pie con el cartón ${info.nombreCarton}. Si sale uno de tus números, siéntate. Gana el último que quede de pie.`;
        } else if (info.fase === "linea") {
            fase = "Se juega la línea";
            texto = mismasBolas
                ? `Seguimos con el cartón ${info.nombreCarton} y con las bolas que ya han salido.`
                : nueva ? `Preparad el cartón ${info.nombreCarton}. Las bolas vuelven al bombo.` : `Seguimos con el cartón ${info.nombreCarton}.`;
        } else {
            fase = "Se juega el bingo";
            texto = `Mismo cartón ${info.nombreCarton} y mismas bolas. Ahora hay que completar el cartón entero.`;
        }
        const o = abrirOverlay(`
            <div class="anuncio" data-carton="${info.carton}">
                ${contenedorFoto(fotoDe(info), "anuncio-foto", info.premio)}
                <div class="anuncio-texto">
                    <p class="anuncio-partida"><i class="muestra"></i>Partida ${info.partida + 1} de ${info.total}, cartón ${info.nombreCarton}</p>
                    <h2 class="anuncio-titulo">${info.premio}</h2>
                    <p class="anuncio-fase">${fase}</p>
                    <p class="anuncio-sub">${texto}</p>
                </div>
            </div>`, "anunciando", 11000);
        o.querySelector(".anuncio").addEventListener("click", () => cerrarOverlay());
        if (conSonido()) audio.campanilla();
    }

    function celebrar(tipo, salidas = [], premio = "", foto = "") {
        const palabra = NOMBRE_FASE[tipo] || "Bingo";
        const o = abrirOverlay(`
            <div class="cel">
                <h2 class="cel-palabra"><span class="mascara"><span>¡${palabra}!</span></span></h2>
                ${premio ? `<div class="cel-premio">${foto ? contenedorFoto(foto, "cel-foto", premio) : ""}<p>Premio: ${premio}</p></div>` : ""}
                <p class="cel-sub">Comprobando cartón<span class="puntos"><i></i><i></i><i></i></span></p>
            </div>`, "celebracion", 12000);
        if (conSonido()) audio.fanfarria(tipo === "linea" ? "linea" : "bingo");
        llover(o, salidas, tipo === "linea" ? 26 : Math.min(90, Math.max(60, salidas.length)));
    }

    function manejarEvento(ev, salidas, modo = () => "normal") {
        if (!ev) return;
        if (["linea", "bingo", "antiquina"].includes(ev.tipo)) celebrar(ev.tipo, salidas(), ev.premio || "", ev.foto || "");
        else if (ev.tipo === "comprobacion") comprobar(ev.numeros, salidas(), ev.modo || modo());
        else if (ev.tipo === "cerrar") cerrarOverlay();
    }

    /* ------------------------------------------------------------------ Nieve */
    function nieve(lienzo) {
        const ctx = lienzo.getContext("2d");
        let copos = [], raf = 0, activo = false;
        const redimensionar = () => {
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            lienzo.width = innerWidth * dpr; lienzo.height = innerHeight * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        const nuevo = arriba => ({
            x: Math.random() * innerWidth, y: arriba ? -10 : Math.random() * innerHeight,
            r: .8 + Math.random() * 2.2, v: .2 + Math.random() * .5, d: Math.random() * 6.28, a: .12 + Math.random() * .22
        });
        const paso = () => {
            ctx.clearRect(0, 0, innerWidth, innerHeight);
            ctx.fillStyle = "#8B8B85";
            for (const c of copos) {
                c.y += c.v; c.d += .008; c.x += Math.sin(c.d) * .25;
                if (c.y > innerHeight + 10) Object.assign(c, nuevo(true));
                ctx.globalAlpha = c.a;
                ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 6.28); ctx.fill();
            }
            raf = requestAnimationFrame(paso);
        };
        addEventListener("resize", redimensionar);
        return {
            activar(on) {
                if (on === activo || movimientoReducido) return;
                activo = on;
                lienzo.classList.toggle("visible", on);
                if (on) { redimensionar(); copos = Array.from({ length: 70 }, () => nuevo(false)); paso(); }
                else { cancelAnimationFrame(raf); ctx.clearRect(0, 0, innerWidth, innerHeight); }
            }
        };
    }

    /* ---------------------------------------------------------------- Export */
    window.BINGO = {
        TOTAL, prefs, pad, enLetras, limpiar, esperar, aviso, miniBola,
        get hayFirebase() { return !!db && !modoLocal; },
        iniciar({ pagina }) { PAGINA = pagina; document.documentElement.dataset.pagina = pagina; },
        suscribirEstado, guardarEstado, suscribirEvento, emitirEvento,
        audio, Escenario, celebrar, comprobar, cerrarOverlay, manejarEvento, nieve,
        PREMIOS, PASOS, infoPaso, fotoDe, vaciaBombo, suscribirPaso, guardarPaso, aplicarTema, pintarPrograma, pintarAhora, anunciar
    };
})();
