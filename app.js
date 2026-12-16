/* Bingo ACEBSA — pantalla de control */
(() => {
    "use strict";
    const B = window.BINGO;
    B.iniciar({ pagina: "control" });

    const $ = s => document.querySelector(s);
    const btnSacar = $("#btnSacar");
    const txtSacar = btnSacar.querySelector(".btn-principal-txt");

    let estado = [];          // última lista recibida (más reciente primero)
    let info = B.infoPaso(0); // paso actual del programa de premios
    let pasoCargado = false;
    let bloqueado = false;    // evita sacar dos bolas a la vez
    let seguro = null;

    const escenario = new B.Escenario({
        bola: $("#bola"), etiqueta: $("#etiqueta"), numero: $("#numero"), letras: $("#letras"),
        carton: $("#carton"), ultimas: $("#ultimas"), maxUltimas: 10,
        contador: $("#contador"), progreso: $("#progreso"), restantes: $("#restantes"),
        alCambiarAnimacion: activa => {
            if (!activa) { bloqueado = false; clearTimeout(seguro); }
            refrescarBoton();
        }
    });

    function refrescarBoton() {
        const vacio = estado.length >= B.TOTAL;
        btnSacar.disabled = info.fin || vacio || bloqueado || escenario.animando;
        txtSacar.textContent = info.fin ? "Bingo terminado" : vacio ? "Bombo vacío"
            : (bloqueado || escenario.animando) ? "Girando…" : "Sacar bola";
        $("#btnDeshacer").disabled = estado.length === 0 || escenario.animando;
    }

    const TEXTO_CANTA = { linea: "¡Cantan línea!", bingo: "¡Cantan bingo!", antiquina: "¡Queda uno de pie!" };

    /* Texto del botón que da por buena la jugada y pasa a lo siguiente */
    function textoContinuar() {
        if (info.fin) return "Bingo terminado";
        const sig = B.infoPaso(info.paso + 1);
        if (info.fase === "linea") return "Línea válida: pasar a bingo";
        const que = info.fase === "antiquina" ? "Antiquina válida" : "Bingo válido";
        return sig.fin ? `${que}: terminar el bingo` : `${que}: seguir con ${sig.p.nombre}`;
    }

    function refrescarPartida() {
        const canta = $("#btnCanta");
        canta.firstChild.textContent = (TEXTO_CANTA[info.fase] || "¡Cantan!") + " ";
        canta.disabled = info.fin;
        $("#selPaso").value = String(info.paso);
        refrescarBoton();
    }

    B.suscribirEstado(lista => {
        estado = lista;
        escenario.procesar(lista);
        refrescarBoton();
    });
    B.suscribirEvento(ev => {
        // "anuncio": volver a enseñar el aviso de la partida en todas las pantallas
        if (ev?.tipo === "anuncio") { B.anunciar(info, null); return; }
        B.manejarEvento(ev, () => estado, () => info.fase);
    });
    B.suscribirPaso(n => {
        const anterior = info;
        info = B.infoPaso(n);
        B.aplicarTema(info);
        B.pintarPrograma($("#programa"), info);
        B.pintarAhora($("#ahora"), info);
        refrescarPartida();
        if (pasoCargado && anterior.paso !== info.paso) B.anunciar(info, anterior);
        pasoCargado = true;
    });

    /* --------------------------------------------------------------- Acciones */
    let audioListo = false;
    async function prepararAudio() {
        if (audioListo) return;
        audioListo = true;
        await B.audio.desbloquear();
        B.audio.precargar();
        if (B.prefs.leer("musica-control", true)) B.audio.musica.encender();
    }

    async function sacarBola() {
        if (info.fin || bloqueado || escenario.animando || estado.length >= B.TOTAL) return;
        prepararAudio();
        const salidas = new Set(estado);
        const bombo = [];
        for (let n = 1; n <= B.TOTAL; n++) if (!salidas.has(n)) bombo.push(n);
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        const n = bombo[arr[0] % bombo.length];

        bloqueado = true;
        refrescarBoton();
        // Por si Firebase no responde, no dejamos el botón bloqueado para siempre
        seguro = setTimeout(() => { bloqueado = false; refrescarBoton(); }, 6000);
        btnSacar.animate([{ transform: "scale(.96)" }, { transform: "none" }], { duration: 260, easing: "ease-out" });
        try { await B.guardarEstado([n, ...estado]); }
        catch { bloqueado = false; refrescarBoton(); }
    }

    async function confirmar(titulo, texto, boton = "Confirmar") {
        const dlg = $("#dlgConfirmar");
        $("#dlgTitulo").textContent = titulo;
        $("#dlgTexto").textContent = texto;
        $("#dlgSi").textContent = boton;
        dlg.showModal();
        return new Promise(res => dlg.addEventListener("close", () => res(dlg.returnValue === "si"), { once: true }));
    }

    async function deshacer() {
        if (!estado.length || escenario.animando) return;
        const ultima = estado[0];
        if (await confirmar("¿Deshacer la última bola?", `El ${B.pad(ultima)} volverá al bombo y se quitará del cartón en todas las pantallas.`, "Deshacer")) {
            B.audio.parar();
            await B.guardarEstado(estado.slice(1));
            B.aviso(`El ${B.pad(ultima)} ha vuelto al bombo`);
        }
    }

    async function reiniciar() {
        cerrarAjustes();
        if (await confirmar("¿Vaciar las bolas de esta partida?", "Se borran las bolas sacadas y las 90 vuelven al bombo. La partida en juego no cambia.", "Vaciar")) {
            B.audio.parar();
            await B.guardarEstado([]);
            B.emitirEvento({ tipo: "cerrar" });
            B.aviso("Bolas devueltas al bombo");
        }
    }

    async function empezarDeNuevo() {
        cerrarAjustes();
        const p = B.infoPaso(0);
        if (await confirmar("¿Empezar el bingo de nuevo?", `Se vacía el bombo y se vuelve a la partida 1 (${p.p.nombre}, cartón ${p.nombreCarton}).`, "Empezar de nuevo")) {
            B.audio.parar();
            const yaEnElPrimero = info.paso === 0;
            await B.guardarEstado([]);
            await B.guardarPaso(0);
            // Si ya estábamos en el paso 1 no hay cambio de paso: forzamos el aviso
            B.emitirEvento(yaEnElPrimero ? { tipo: "anuncio" } : { tipo: "cerrar" });
        }
    }

    /* Pasa al siguiente paso del programa (línea → bingo → siguiente partida) */
    async function avanzar() {
        if (info.fin) return;
        const sig = B.infoPaso(info.paso + 1);
        B.audio.parar();
        if (B.vaciaBombo(info.paso, sig.paso)) await B.guardarEstado([]);
        await B.guardarPaso(sig.paso);
    }

    /* ------------------------------------- Cantan → comprobar → continuar */
    const dlgComp = $("#dlgComprobar");
    const txtCarton = $("#txtCarton");
    const btnMostrar = $("#btnMostrarComp");
    const btnContinuar = $("#btnContinuar");
    const historial = [];      // cartones comprobados en esta ronda
    const leerNumeros = () => B.limpiar((txtCarton.value.match(/\d+/g) || []).map(Number));
    const modo = () => (info.fase === "antiquina" ? "antiquina" : "normal");

    function evaluar(nums) {
        const anti = modo() === "antiquina";
        const salidas = new Set(estado);
        const bueno = n => (anti ? !salidas.has(n) : salidas.has(n));
        const malos = nums.filter(n => !bueno(n));
        return { bueno, malos, ok: nums.length > 0 && malos.length === 0 };
    }

    function previaComprobacion() {
        const nums = [...new Set(leerNumeros())];
        const { bueno, malos } = evaluar(nums);
        const anti = modo() === "antiquina";
        const resumen = malos.length ? (anti ? `Han salido ${malos.length}` : `Faltan ${malos.length}`) : "Todo correcto";
        $("#compPrevia").innerHTML = nums.length
            ? nums.map(n => `<span class="comp-ficha mini ${bueno(n) ? "si" : "no"}">${B.pad(n)}</span>`).join("") +
              `<span class="comp-resumen ${malos.length ? "ko" : "ok"}">${resumen}</span>`
            : "";
        btnMostrar.disabled = nums.length === 0;
    }

    function pintarHistorial() {
        const lista = $("#compHistorial");
        lista.hidden = historial.length === 0;
        lista.innerHTML = historial.map((h, i) =>
            `<li class="${h.ok ? "ok" : "ko"}"><span>Cartón ${i + 1}</span><span>${h.nums.map(B.pad).join(" ")}</span><strong>${h.ok ? "Válido" : "No válido"}</strong></li>`).join("");
        const algunoValido = historial.some(h => h.ok);
        btnContinuar.disabled = !algunoValido;
        btnContinuar.textContent = textoContinuar();
        btnMostrar.textContent = historial.length ? "Comprobar otro cartón" : "Comprobar en pantalla";
        $("#compTexto").textContent = historial.length
            ? (algunoValido
                ? "Si alguien más la ha cantado, escribe su cartón y compruébalo. Cuando estén todos, pulsa Continuar."
                : "Ese cartón no vale. Comprueba otro o sigue jugando.")
            : (modo() === "antiquina"
                ? "Escribe los números del cartón de quien queda de pie. Es válida si no ha salido ninguno."
                : "Escribe los números del cartón, separados por espacios o comas, y compruébalo en pantalla.");
    }

    function abrirComprobar() {
        if (info.fin) return;
        historial.length = 0;
        txtCarton.value = "";
        $("#compTitulo").textContent = info.fase === "antiquina" ? "Comprobar antiquina" : `Comprobar ${info.nombreFase.toLowerCase()}`;
        $("#btnFalsa").textContent = `Nadie tiene ${info.fase === "antiquina" ? "la antiquina" : info.fase === "linea" ? "línea" : "bingo"}, seguir jugando`;
        pintarHistorial();
        previaComprobacion();
        if (!dlgComp.open) dlgComp.showModal();
        txtCarton.focus();
    }

    function comprobarEnPantalla() {
        const nums = [...new Set(leerNumeros())];
        if (!nums.length) return;
        historial.push({ nums, ok: evaluar(nums).ok });
        B.emitirEvento({ tipo: "comprobacion", numeros: nums, modo: modo() });
        txtCarton.value = "";
        previaComprobacion();
        pintarHistorial();
        txtCarton.focus();
    }

    const cantar = () => {
        if (info.fin) return;
        prepararAudio();
        B.emitirEvento({ tipo: info.fase, premio: info.premio, foto: B.fotoDe(info) });
        abrirComprobar();
    };

    txtCarton.addEventListener("input", previaComprobacion);
    btnMostrar.addEventListener("click", comprobarEnPantalla);
    txtCarton.addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); comprobarEnPantalla(); }
    });
    dlgComp.addEventListener("close", async () => {
        if (dlgComp.returnValue === "continuar") {
            B.emitirEvento({ tipo: "cerrar" });
            await avanzar();
        } else if (dlgComp.returnValue === "seguir-jugando") {
            B.emitirEvento({ tipo: "cerrar" });
        }
    });

    /* --------------------------------------------------------------- Ajustes */
    const ajustes = $("#ajustes"), velo = $("#velo");
    const abrirAjustes = () => { ajustes.classList.add("abierto"); velo.classList.add("visible"); ajustes.setAttribute("aria-hidden", "false"); };
    const cerrarAjustes = () => { ajustes.classList.remove("abierto"); velo.classList.remove("visible"); ajustes.setAttribute("aria-hidden", "true"); };
    $("#btnAjustes").addEventListener("click", abrirAjustes);
    velo.addEventListener("click", cerrarAjustes);
    ajustes.querySelector("[data-cerrar]").addEventListener("click", cerrarAjustes);

    const segVoz = $("#segVoz");
    const pintarVoz = () => segVoz.querySelectorAll("button").forEach(b => {
        const on = b.dataset.v === B.audio.voz();
        b.classList.toggle("activo", on); b.setAttribute("aria-checked", on);
    });
    segVoz.addEventListener("click", e => {
        const b = e.target.closest("button"); if (!b) return;
        B.audio.cambiarVoz(b.dataset.v); pintarVoz();
        prepararAudio().then(() => B.audio.cantar(estado[0] || 1 + Math.floor(Math.random() * 90)));
    });
    pintarVoz();

    const vol = $("#volumen"), volTxt = $("#volTxt");
    vol.value = B.audio.volumen();
    const pintarVol = () => (volTxt.textContent = Math.round(vol.value * 100) + " %");
    pintarVol();
    vol.addEventListener("input", () => { B.audio.cambiarVolumen(Number(vol.value)); pintarVol(); });
    $("#probarVoz").addEventListener("click", async () => {
        await prepararAudio();
        B.audio.cantar(estado[0] || 1 + Math.floor(Math.random() * 90));
    });

    /* Música de fondo */
    const musicaVol = $("#musicaVol"), musicaBaja = $("#musicaBaja");
    musicaVol.value = B.prefs.leer("musica-vol", 0.35);
    musicaBaja.value = B.prefs.leer("musica-baja", 0.2);
    const pintarMusica = () => {
        $("#musicaVolTxt").textContent = Math.round(musicaVol.value * 100) + " %";
        $("#musicaBajaTxt").textContent = Math.round(musicaBaja.value * 100) + " %";
    };
    pintarMusica();
    musicaVol.addEventListener("input", () => { B.prefs.guardar("musica-vol", Number(musicaVol.value)); B.audio.musica.aplicarVolumen(); pintarMusica(); });
    musicaBaja.addEventListener("input", () => { B.prefs.guardar("musica-baja", Number(musicaBaja.value)); B.audio.musica.aplicarVolumen(); pintarMusica(); });
    const pintarArchivo = async () => {
        const nombre = await B.audio.musica.nombre();
        $("#musicaArchivo").textContent = "Canción: " + nombre;
        $("#musicaQuitar").hidden = nombre.startsWith("musica/");
    };
    pintarArchivo();
    $("#musicaFichero").addEventListener("change", async e => {
        const f = e.target.files?.[0];
        if (!f) return;
        await B.audio.musica.cambiarArchivo(f);
        pintarArchivo();
        B.aviso("Canción guardada en este navegador");
    });
    $("#musicaQuitar").addEventListener("click", async () => { await B.audio.musica.cambiarArchivo(null); pintarArchivo(); });
    $("#musicaProbar").addEventListener("click", async () => {
        await prepararAudio();
        if (!B.audio.musica.sonando()) await B.audio.musica.encender();
        setTimeout(() => B.audio.cantar(estado[0] || 1 + Math.floor(Math.random() * 90)), 1200);
    });

    const enlazar = (id, clave, defecto, alCambiar) => {
        const el = $(id);
        el.checked = B.prefs.leer(clave, defecto);
        el.addEventListener("change", () => { B.prefs.guardar(clave, el.checked); alCambiar?.(el.checked); });
        alCambiar?.(el.checked);
    };
    const nieve = B.nieve($("#nieve"));
    enlazar("#optSonido", "sonido-control", true);
    enlazar("#optMusica", "musica-control", true, on => {
        if (!audioListo) return;
        on ? B.audio.musica.encender() : B.audio.musica.apagar();
    });
    enlazar("#optEfectos", "efectos", true);
    enlazar("#optNieve", "nieve", false, on => nieve.activar(on));

    // Selector de partida (para corregir)
    const selPaso = $("#selPaso");
    selPaso.innerHTML = B.PASOS.map((_, i) => {
        const p = B.infoPaso(i);
        return `<option value="${i}">${p.partida + 1}. ${p.p.nombre} · ${p.nombreFase} (${p.premio}) · cartón ${p.nombreCarton}</option>`;
    }).join("") + `<option value="${B.PASOS.length}">Fin del bingo</option>`;
    selPaso.addEventListener("change", () => B.guardarPaso(Number(selPaso.value)));
    $("#btnEmpezar").addEventListener("click", empezarDeNuevo);

    $("#estadoSync").textContent = B.hayFirebase ? "Sincronizado con Firebase" : "Sin Firebase: solo este navegador";
    $("#estadoSync").classList.toggle("ok", B.hayFirebase);

    /* ---------------------------------------------------------------- Eventos */
    btnSacar.addEventListener("click", sacarBola);
    $("#btnDeshacer").addEventListener("click", deshacer);
    $("#btnReset").addEventListener("click", reiniciar);
    $("#btnCanta").addEventListener("click", cantar);

    document.addEventListener("keydown", e => {
        if (document.querySelector("dialog[open]") || document.querySelector(".acceso")) return;
        if (e.target.closest("input, textarea, select")) return;
        const k = e.key.toLowerCase();
        if ((k === " " || k === "enter") && !e.target.closest("button, a")) { e.preventDefault(); sacarBola(); }
        else if (k === "l" || k === "b") cantar();
        else if (k === "c") { e.preventDefault(); abrirComprobar(); }
        else if (k === "r" && estado[0]) { prepararAudio().then(() => B.audio.cantar(estado[0])); }
        else if (k === "escape") { cerrarAjustes(); B.emitirEvento({ tipo: "cerrar" }); B.cerrarOverlay(); }
        else if (k === "z" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); deshacer(); }
    });
    // El primer clic en cualquier parte desbloquea el audio del navegador
    document.addEventListener("pointerdown", prepararAudio, { once: true });

    refrescarBoton();
})();
