/* Bingo ACEBSA — pantalla de control */
(() => {
    "use strict";
    const B = window.BINGO;
    B.iniciar({ pagina: "control" });

    const $ = s => document.querySelector(s);
    const btnSacar = $("#btnSacar");
    const txtSacar = btnSacar.querySelector(".btn-principal-txt");

    let estado = [];          // última lista recibida (más reciente primero)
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
        btnSacar.disabled = vacio || bloqueado || escenario.animando;
        txtSacar.textContent = vacio ? "Bombo vacío" : (bloqueado || escenario.animando) ? "Girando…" : "Sacar bola";
        $("#btnDeshacer").disabled = estado.length === 0 || escenario.animando;
    }

    B.suscribirEstado(lista => {
        estado = lista;
        escenario.procesar(lista);
        refrescarBoton();
    });
    B.suscribirEvento(ev => B.manejarEvento(ev, () => estado));

    /* --------------------------------------------------------------- Acciones */
    let audioListo = false;
    async function prepararAudio() {
        if (audioListo) return;
        audioListo = true;
        await B.audio.desbloquear();
        B.audio.precargar();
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
        if (await confirmar("¿Reiniciar la partida?", "Se borran todas las bolas sacadas y las 90 vuelven al bombo.", "Reiniciar")) {
            B.audio.parar();
            await B.guardarEstado([]);
            B.emitirEvento({ tipo: "cerrar" });
            B.aviso("Partida reiniciada");
        }
    }

    const cantar = tipo => { prepararAudio(); B.emitirEvento({ tipo }); };

    /* ------------------------------------------------------ Comprobar cartón */
    const dlgComp = $("#dlgComprobar");
    const txtCarton = $("#txtCarton");
    const leerNumeros = () => B.limpiar((txtCarton.value.match(/\d+/g) || []).map(Number));

    function previaComprobacion() {
        const salidas = new Set(estado);
        const nums = [...new Set(leerNumeros())];
        const faltan = nums.filter(n => !salidas.has(n));
        $("#compPrevia").innerHTML = nums.length
            ? nums.map(n => `<span class="comp-ficha mini ${salidas.has(n) ? "si" : "no"}">${B.pad(n)}</span>`).join("") +
              `<span class="comp-resumen ${faltan.length ? "ko" : "ok"}">${faltan.length ? `Faltan ${faltan.length}` : "Todo correcto"}</span>`
            : "";
        $("#btnMostrarComp").disabled = nums.length === 0;
    }
    txtCarton.addEventListener("input", previaComprobacion);
    function abrirComprobar() {
        previaComprobacion();
        dlgComp.showModal();
        txtCarton.focus();
        txtCarton.select();
    }
    dlgComp.addEventListener("close", () => {
        if (dlgComp.returnValue === "mostrar") B.emitirEvento({ tipo: "comprobacion", numeros: leerNumeros() });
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
        prepararAudio().then(() => B.audio.decir(estado[0] || 1 + Math.floor(Math.random() * 90)));
    });
    pintarVoz();

    const vol = $("#volumen"), volTxt = $("#volTxt");
    vol.value = B.audio.volumen();
    const pintarVol = () => (volTxt.textContent = Math.round(vol.value * 100) + " %");
    pintarVol();
    vol.addEventListener("input", () => { B.audio.cambiarVolumen(Number(vol.value)); pintarVol(); });
    $("#probarVoz").addEventListener("click", async () => {
        await prepararAudio();
        B.audio.decir(estado[0] || 1 + Math.floor(Math.random() * 90));
    });

    const enlazar = (id, clave, defecto, alCambiar) => {
        const el = $(id);
        el.checked = B.prefs.leer(clave, defecto);
        el.addEventListener("change", () => { B.prefs.guardar(clave, el.checked); alCambiar?.(el.checked); });
        alCambiar?.(el.checked);
    };
    const nieve = B.nieve($("#nieve"));
    enlazar("#optSonido", "sonido-control", true);
    enlazar("#optEfectos", "efectos", true);
    enlazar("#optNieve", "nieve", false, on => nieve.activar(on));

    $("#estadoSync").textContent = B.hayFirebase ? "Sincronizado con Firebase" : "Sin Firebase: solo este navegador";
    $("#estadoSync").classList.toggle("ok", B.hayFirebase);

    /* ---------------------------------------------------------------- Eventos */
    btnSacar.addEventListener("click", sacarBola);
    $("#btnDeshacer").addEventListener("click", deshacer);
    $("#btnReset").addEventListener("click", reiniciar);
    $("#btnLinea").addEventListener("click", () => cantar("linea"));
    $("#btnBingo").addEventListener("click", () => cantar("bingo"));
    $("#btnComprobar").addEventListener("click", abrirComprobar);

    document.addEventListener("keydown", e => {
        if (document.querySelector("dialog[open]") || document.querySelector(".acceso")) return;
        if (e.target.closest("input, textarea, select")) return;
        const k = e.key.toLowerCase();
        if ((k === " " || k === "enter") && !e.target.closest("button, a")) { e.preventDefault(); sacarBola(); }
        else if (k === "l") cantar("linea");
        else if (k === "b") cantar("bingo");
        else if (k === "c") { e.preventDefault(); abrirComprobar(); }
        else if (k === "r" && estado[0]) { prepararAudio().then(() => B.audio.decir(estado[0])); }
        else if (k === "escape") { cerrarAjustes(); B.emitirEvento({ tipo: "cerrar" }); B.cerrarOverlay(); }
        else if (k === "z" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); deshacer(); }
    });
    // El primer clic en cualquier parte desbloquea el audio del navegador
    document.addEventListener("pointerdown", prepararAudio, { once: true });

    refrescarBoton();
})();
