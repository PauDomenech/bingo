/* Bingo ACEBSA — pantalla de invitados (proyector) */
(() => {
    "use strict";
    const B = window.BINGO;
    B.iniciar({ pagina: "invitados" });
    const $ = s => document.querySelector(s);

    let estado = [];
    const escenario = new B.Escenario({
        bola: $("#bola"), etiqueta: $("#etiqueta"), numero: $("#numero"), letras: $("#letras"),
        carton: $("#carton"), ultimas: $("#ultimas"), maxUltimas: 8,
        contador: $("#contador"), progreso: $("#progreso"), restantes: $("#restantes")
    });

    let info = B.infoPaso(0), pasoCargado = false;
    B.suscribirEstado(lista => { estado = lista; escenario.procesar(lista); });
    B.suscribirEvento(ev => {
        if (ev?.tipo === "anuncio") { B.anunciar(info, null); return; }
        B.manejarEvento(ev, () => estado, () => info.fase);
    });
    B.suscribirPaso(n => {
        const anterior = info;
        info = B.infoPaso(n);
        B.aplicarTema(info);
        B.pintarPrograma($("#programa"), info);
        B.pintarAhora($("#ahora"), info);
        if (pasoCargado && anterior.paso !== info.paso) B.anunciar(info, anterior);
        pasoCargado = true;
    });

    /* ----------------------------------------------------------------- Sonido */
    // En el proyector el sonido empieza apagado: el navegador exige un clic antes de reproducir.
    const CLAVE = "sonido-invitados";
    const pildora = $("#pildoraSonido");
    const btnSonido = $("#btnSonido");
    const ICONO_ON = `<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8v4h3l4 3V5L6 8H3z" fill="currentColor"/><path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    const ICONO_OFF = `<svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8v4h3l4 3V5L6 8H3z" fill="currentColor"/><path d="M13 8l4 4M17 8l-4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

    let desbloqueado = false;
    const pintarSonido = () => {
        const on = B.prefs.leer(CLAVE, false) && desbloqueado;
        btnSonido.innerHTML = on ? ICONO_ON : ICONO_OFF;
        btnSonido.classList.toggle("activo", on);
        pildora.hidden = on;
    };
    async function activarSonido(on) {
        B.prefs.guardar(CLAVE, on);
        if (on) {
            desbloqueado = await B.audio.desbloquear();
            B.audio.precargar();
            B.audio.campanilla();
            if (B.prefs.leer("musica-invitados", true)) B.audio.musica.encender();
            B.aviso("Sonido activado");
        } else {
            B.audio.parar();
            B.audio.musica.apagar();
            B.aviso("Sonido desactivado");
        }
        pintarSonido();
    }
    pildora.addEventListener("click", e => { e.stopPropagation(); activarSonido(true); });
    btnSonido.addEventListener("click", e => { e.stopPropagation(); activarSonido(!(B.prefs.leer(CLAVE, false) && desbloqueado)); });
    // Si ya estaba activado en una visita anterior, el primer clic en la página lo reactiva
    document.addEventListener("pointerdown", async () => {
        if (B.prefs.leer(CLAVE, false) && !desbloqueado) {
            desbloqueado = await B.audio.desbloquear();
            B.audio.precargar();
            if (B.prefs.leer("musica-invitados", true)) B.audio.musica.encender();
            pintarSonido();
        }
    }, { once: true });

    // Música de fondo en esta pantalla (solo suena si el sonido está activado)
    const btnMusica = $("#btnMusica");
    const pintarMusica = () => btnMusica.classList.toggle("activo", B.prefs.leer("musica-invitados", true));
    btnMusica.addEventListener("click", e => {
        e.stopPropagation();
        const on = !B.prefs.leer("musica-invitados", true);
        B.prefs.guardar("musica-invitados", on);
        if (on && desbloqueado && B.prefs.leer(CLAVE, false)) B.audio.musica.encender(); else B.audio.musica.apagar();
        B.aviso(on ? "Música activada" : "Música desactivada");
        pintarMusica();
    });
    pintarMusica();
    pintarSonido();

    /* ------------------------------------------------------- Nieve y pantalla */
    const nieve = B.nieve($("#nieve"));
    const pintarNieve = () => {
        const on = B.prefs.leer("nieve", false);
        nieve.activar(on);
        $("#btnNieve").classList.toggle("activo", on);
    };
    $("#btnNieve").addEventListener("click", () => { B.prefs.guardar("nieve", !B.prefs.leer("nieve", false)); pintarNieve(); });
    pintarNieve();

    const pantallaCompleta = () => {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.().catch(() => {});
    };
    $("#btnPantalla").addEventListener("click", pantallaCompleta);
    document.addEventListener("dblclick", pantallaCompleta);

    document.addEventListener("keydown", e => {
        const k = e.key.toLowerCase();
        if (k === "f") pantallaCompleta();
        else if (k === "m") activarSonido(!(B.prefs.leer(CLAVE, false) && desbloqueado));
        else if (k === "escape") B.cerrarOverlay();
    });

    // Los botones flotantes se esconden si el ratón no se mueve
    const flotante = $("#flotante");
    let oculto;
    const mostrar = () => {
        flotante.classList.add("visible");
        document.body.classList.remove("sin-cursor");
        clearTimeout(oculto);
        oculto = setTimeout(() => { flotante.classList.remove("visible"); document.body.classList.add("sin-cursor"); }, 2500);
    };
    document.addEventListener("pointermove", mostrar);
    mostrar();
})();
