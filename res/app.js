// import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
// import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-database.js";

// // --- Configuration Firebase (mise à jour avec ton projet réel) ---
// const firebaseConfig = {
//   apiKey: "AIzaSyBV-2i8-gJyeyF06646UHAFYAzFqzFchRs",
//   authDomain: "vehicletracker-6625d.firebaseapp.com",
//   databaseURL: "https://vehicletracker-6625d-default-rtdb.europe-west1.firebasedatabase.app",
//   projectId: "vehicletracker-6625d",
//   storageBucket: "vehicletracker-6625d.firebasestorage.app",
//   messagingSenderId: "892725270862",
//   appId: "1:892725270862:web:97377f1df446198ca3661f",
//   measurementId: "G-GWXF8V58LB"
// };

// // --- Initialisation ---
// const app = initializeApp(firebaseConfig);
// const db = getDatabase(app);

// // Variables globales
// let map;
// let vehicleMarker;

// // Initialisation au chargement
// document.addEventListener('DOMContentLoaded', () => {
//     initMap();
//     setupFirebaseListeners();
// });

// function initMap() {
//     map = new google.maps.Map(document.getElementById('map'), {
//         center: { lat: 36.8065, lng: 10.1815 },
//         zoom: 12
//     });
// }

// function setupFirebaseListeners() {
//     // Données en temps réel
//     const currentDataRef = ref(db, 'vehicleData/current');
//     onValue(currentDataRef, (snapshot) => {
//         const data = snapshot.val();
//         if (data) {
//             updateDashboard(data);
//             updateMap(data);
//             checkAlerts(data);
//         }
//     });

//     // Historique
//     const historyRef = ref(db, 'vehicleData/history');
//     onValue(historyRef, (snapshot) => {
//         const history = snapshot.val();
//         if (history) updateHistoryTable(history);
//     });
// }

// function updateDashboard(data) {
//     document.getElementById('temp-gauge').textContent = data.temperature + ' °C';
//     document.getElementById('hum-gauge').textContent = data.humidity + ' %';
//     document.getElementById('gps-data').textContent = 
//         `Lat: ${data.latitude}, Lng: ${data.longitude}`;
// }

// function updateMap(data) {
//     const pos = { lat: parseFloat(data.latitude), lng: parseFloat(data.longitude) };

//     if (vehicleMarker) {
//         vehicleMarker.setPosition(pos);
//     } else {
//         vehicleMarker = new google.maps.Marker({
//             position: pos,
//             map: map,
//             title: "Véhicule",
//             icon: { url: "https://maps.google.com/mapfiles/ms/icons/red-dot.png" }
//         });
//     }

//     map.setCenter(pos);
// }

// function updateHistoryTable(history) {
//     const tbody = document.getElementById('history-body');
//     tbody.innerHTML = '';

//     Object.values(history).slice(-10).forEach(entry => {
//         const row = document.createElement('tr');
//         row.innerHTML = `
//             <td>${new Date(entry.timestamp).toLocaleTimeString()}</td>
//             <td>${entry.temperature} °C</td>
//             <td>${entry.humidity} %</td>
//             <td>${entry.latitude}, ${entry.longitude}</td>
//             <td>${entry.altitude || '--'} m</td>
//         `;
//         tbody.appendChild(row);
//     });
// }

// function checkAlerts(data) {
//     const red = document.getElementById('led-red');
//     const orange = document.getElementById('led-orange');
//     const blue = document.getElementById('led-blue');

//     red.classList.remove('active');
//     orange.classList.remove('active');
//     blue.classList.remove('active');

//     if (data.temperature > 60 || data.humidity > 80) red.classList.add('active');
//     else if (data.temperature > 40 || data.humidity > 70) orange.classList.add('active');
//     else blue.classList.add('active');
// }
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-database.js";

// --- Configuration Firebase (unchanged) ---
const firebaseConfig = {
  apiKey: "AIzaSyBV-2i8-gJyeyF06646UHAFYAzFqzFchRs",
  authDomain: "vehicletracker-6625d.firebaseapp.com",
  databaseURL: "https://vehicletracker-6625d-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "vehicletracker-6625d",
  storageBucket: "vehicletracker-6625d.firebasestorage.app",
  messagingSenderId: "892725270862",
  appId: "1:892725270862:web:97377f1df446198ca3661f",
  measurementId: "G-GWXF8V58LB"
};

// --- Init Firebase ---
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// --- Global variables ---
let map;
let vehicleMarker;

document.addEventListener('DOMContentLoaded', () => {
    initMap();
    setupFirebaseListeners();
});

// 🗺️ Initialize Leaflet Map
function initMap() {
    // Center initial position (e.g. Tunis)
    map = L.map('map').setView([36.8065, 10.1815], 12);

    // Add OpenStreetMap tiles
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
    }).addTo(map);
}

// 📡 Listen to Firebase data
function setupFirebaseListeners() {
    const currentDataRef = ref(db, 'vehicleData/current');
    onValue(currentDataRef, (snapshot) => {
        const data = snapshot.val();
        if (data) {
            updateDashboard(data);
            updateMap(data);
            checkAlerts(data);
        }
    });

    const historyRef = ref(db, 'vehicleData/history');
    onValue(historyRef, (snapshot) => {
        const history = snapshot.val();
        if (history) updateHistoryTable(history);
    });
}

// 🧭 Update Dashboard
function updateDashboard(data) {
    document.getElementById('temp-gauge').textContent = data.temperature + ' °C';
    document.getElementById('hum-gauge').textContent = data.humidity + ' %';
    document.getElementById('gps-data').textContent = 
        `Lat: ${data.latitude}, Lng: ${data.longitude}`;
}

// 📍 Update Leaflet Marker
function updateMap(data) {
    const pos = [parseFloat(data.latitude), parseFloat(data.longitude)];

    if (vehicleMarker) {
        vehicleMarker.setLatLng(pos);
    } else {
        vehicleMarker = L.marker(pos, { title: "Véhicule" }).addTo(map);
    }

    map.setView(pos, map.getZoom());
}

// 📊 Update History Table
function updateHistoryTable(history) {
    const tbody = document.getElementById('history-body');
    tbody.innerHTML = '';

    Object.values(history).slice(-10).forEach(entry => {
        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${new Date(entry.timestamp).toLocaleTimeString()}</td>
            <td>${entry.temperature} °C</td>
            <td>${entry.humidity} %</td>
            <td>${entry.latitude}, ${entry.longitude}</td>
            <td>${entry.altitude || '--'} m</td>
        `;
        tbody.appendChild(row);
    });
}

// 🚨 LED Alert Logic
function checkAlerts(data) {
    const red = document.getElementById('led-red');
    const orange = document.getElementById('led-orange');
    const blue = document.getElementById('led-blue');

    red.classList.remove('active');
    orange.classList.remove('active');
    blue.classList.remove('active');

    if (data.temperature > 60 || data.humidity > 80) red.classList.add('active');
    else if (data.temperature > 40 || data.humidity > 70) orange.classList.add('active');
    else blue.classList.add('active');
}