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

    function textoSeguir() {
        if (info.fin) return "Bingo terminado";
        const sig = B.infoPaso(info.paso + 1);
        if (info.fase === "linea") return "Línea dada · pasar a bingo";
        if (sig.fin) return info.fase === "antiquina" ? "Antiquina dada · terminar" : "Bingo dado · terminar";
        return `${info.fase === "antiquina" ? "Antiquina dada" : "Bingo dado"} · seguir con ${sig.p.nombre}`;
    }

    function refrescarPartida() {
        const canta = $("#btnCanta");
        canta.firstChild.textContent = (TEXTO_CANTA[info.fase] || "¡Cantan!") + " ";
        canta.disabled = info.fin;
        $("#btnComprobar").disabled = info.fin;
        $("#txtSeguir").textContent = textoSeguir();
        $("#btnSeguir").disabled = info.fin;
        $("#selPaso").value = String(info.paso);
        refrescarBoton();
    }

    B.suscribirEstado(lista => {
        estado = lista;
        escenario.procesar(lista);
        refrescarBoton();
    });
    B.suscribirEvento(ev => B.manejarEvento(ev, () => estado, () => info.fase));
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
        if (bloqueado || escenario.animando || estado.length >= B.TOTAL) return;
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
            B.emitirEvento({ tipo: "cerrar" });
            await B.guardarEstado([]);
            await B.guardarPaso(0);
        }
    }

    const cantar = () => {
        if (info.fin) return;
        prepararAudio();
        B.emitirEvento({ tipo: info.fase, premio: info.premio, foto: B.fotoDe(info) });
    };

    /* Da por buena la línea / bingo / antiquina y pasa al siguiente paso del programa */
    async function seguir() {
        if (info.fin || escenario.animando) return;
        const sig = B.infoPaso(info.paso + 1);
        const vacia = B.vaciaBombo(info.paso, sig.paso);
        let titulo, texto;
        if (info.fase === "linea") {
            titulo = "¿Línea válida?";
            texto = `Pasamos a bingo (premio: ${info.p.bingo}) con el mismo cartón y las mismas bolas.`;
        } else if (sig.fin) {
            titulo = info.fase === "antiquina" ? "¿Antiquina válida?" : "¿Bingo válido?";
            texto = "Era la última partida: se termina el bingo.";
        } else {
            titulo = info.fase === "antiquina" ? "¿Antiquina válida?" : "¿Bingo válido?";
            texto = `Siguiente: ${sig.p.nombre}, cartón ${sig.nombreCarton}, jugando a ${sig.nombreFase.toLowerCase()}. ` +
                (vacia ? "Las bolas vuelven al bombo." : "Se sigue con las mismas bolas.");
        }
        if (!(await confirmar(titulo, texto, "Sí, seguir"))) return;
        B.audio.parar();
        B.emitirEvento({ tipo: "cerrar" });
        if (vacia) await B.guardarEstado([]);
        await B.guardarPaso(sig.paso);
    }

    /* ------------------------------------------------------ Comprobar cartón */
    const dlgComp = $("#dlgComprobar");
    const txtCarton = $("#txtCarton");
    const leerNumeros = () => B.limpiar((txtCarton.value.match(/\d+/g) || []).map(Number));

    function previaComprobacion() {
        const anti = info.fase === "antiquina";
        const salidas = new Set(estado);
        const nums = [...new Set(leerNumeros())];
        const bueno = n => anti ? !salidas.has(n) : salidas.has(n);
        const malos = nums.filter(n => !bueno(n));
        const resumen = malos.length ? (anti ? `Han salido ${malos.length}` : `Faltan ${malos.length}`) : "Todo correcto";
        $("#compPrevia").innerHTML = nums.length
            ? nums.map(n => `<span class="comp-ficha mini ${bueno(n) ? "si" : "no"}">${B.pad(n)}</span>`).join("") +
              `<span class="comp-resumen ${malos.length ? "ko" : "ok"}">${resumen}</span>`
            : "";
        $("#btnMostrarComp").disabled = nums.length === 0;
    }
    txtCarton.addEventListener("input", previaComprobacion);
    function abrirComprobar() {
        if (info.fin) return;
        const anti = info.fase === "antiquina";
        $("#dlgComprobar h3").textContent = anti ? "Comprobar antiquina" : "Comprobar cartón";
        $("#dlgComprobar p").textContent = anti
            ? "Escribe los números del cartón de quien queda de pie. Es válida si no ha salido ninguno."
            : "Escribe los números del cartón o de la línea cantada, separados por espacios o comas.";
        previaComprobacion();
        dlgComp.showModal();
        txtCarton.focus();
        txtCarton.select();
    }
    dlgComp.addEventListener("close", () => {
        if (dlgComp.returnValue === "mostrar") B.emitirEvento({ tipo: "comprobacion", numeros: leerNumeros(), modo: info.fase === "antiquina" ? "antiquina" : "normal" });
    });
    txtCarton.addEventListener("keydown", e => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (leerNumeros().length) dlgComp.close("mostrar"); }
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
        $("#musicaQuitar").hidden = nombre === "musica/fondo.mp3";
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
    $("#btnSeguir").addEventListener("click", seguir);
    $("#btnComprobar").addEventListener("click", abrirComprobar);

    document.addEventListener("keydown", e => {
        if (document.querySelector("dialog[open]") || document.querySelector(".acceso")) return;
        if (e.target.closest("input, textarea, select")) return;
        const k = e.key.toLowerCase();
        if ((k === " " || k === "enter") && !e.target.closest("button, a")) { e.preventDefault(); sacarBola(); }
        else if (k === "l" || k === "b") cantar();
        else if (k === "n") seguir();
        else if (k === "c") { e.preventDefault(); abrirComprobar(); }
        else if (k === "r" && estado[0]) { prepararAudio().then(() => B.audio.cantar(estado[0])); }
        else if (k === "escape") { cerrarAjustes(); B.emitirEvento({ tipo: "cerrar" }); B.cerrarOverlay(); }
        else if (k === "z" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); deshacer(); }
    });
    // El primer clic en cualquier parte desbloquea el audio del navegador
    document.addEventListener("pointerdown", prepararAudio, { once: true });

    refrescarBoton();
})();
