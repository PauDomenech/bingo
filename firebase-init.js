/* Configuración de Firebase compartida por la pantalla de control y la de invitados */
(() => {
    if (typeof firebase === "undefined") {
        console.warn("Firebase no se ha cargado: se sincroniza solo entre pestañas de este navegador.");
        return;
    }
    const firebaseConfig = {
        apiKey: "AIzaSyAO5SdwiG0gEDzHJ3dZ4Las9HoeuwOMhNU",
        authDomain: "bingo-72ff0.firebaseapp.com",
        databaseURL: "https://bingo-72ff0-default-rtdb.europe-west1.firebasedatabase.app",
        projectId: "bingo-72ff0",
        storageBucket: "bingo-72ff0.appspot.com",
        messagingSenderId: "350724186302",
        appId: "1:350724186302:web:5f0bcea952f78632df7eef"
    };
    firebase.initializeApp(firebaseConfig);
    window.db = firebase.database();
})();
