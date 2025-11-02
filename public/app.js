import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
import { getDatabase, ref, onValue, set, get } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-database.js";
import { RiskPredictor } from './ml-predictor.js';

// Configuration Firebase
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

// Initialisation
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// Variables globales
let map;
let vehicleMarker;
let riskPredictor;
let riskChart;
const riskHistory = [];
let historicalData = [];
let loadedDataset = []; // Stocke les données du CSV Kaggle
let autoTrainingEnabled = false;

// Initialisation au chargement
document.addEventListener('DOMContentLoaded', async () => {
  await initApplication();
  setupEventListeners();
});

async function initApplication() {
  console.log('🚀 Initialisation du système de prédiction...');
  
  // Initialiser le prédicteur
  riskPredictor = new RiskPredictor();
  const mlSuccess = await riskPredictor.init();
  
  if (mlSuccess) {
    document.getElementById('model-status').textContent = 'Modèle initialisé';
    // Tenter de charger un dataset public automatiquement
    await tryLoadPublicDataset();
  } else {
    document.getElementById('model-status').textContent = 'Mode secours activé';
  }
  
  initMap();
  initRiskChart();
  setupFirebaseListeners();
  
  console.log('✅ Application complètement initialisée');
}

function setupEventListeners() {
  document.getElementById('btn-load-dataset').addEventListener('click', loadCSVData);
  document.getElementById('btn-train-model').addEventListener('click', trainModelWithHistory);
  document.getElementById('btn-simulate-risk').addEventListener('click', simulateRiskZone);
  document.getElementById('btn-auto-train').addEventListener('click', toggleAutoTraining);
  document.getElementById('btn-clear-model').addEventListener('click', clearModelStorage);
}

async function tryLoadPublicDataset() {
  const statusElement = document.getElementById('training-status');
  
  // URLs de datasets publics (exemple - à remplacer par des vrais URLs)
  const publicDatasets = [
    'https://raw.githubusercontent.com/datasets/transportation-accidents/main/data/accidents.csv',
    // Ajouter d'autres URLs de datasets publics ici
  ];
  
  for (const datasetUrl of publicDatasets) {
    try {
      statusElement.textContent = '🌐 Tentative de chargement dataset public...';
      const response = await fetch(datasetUrl);
      
      if (response.ok) {
        const csvText = await response.text();
        const results = Papa.parse(csvText, {
          header: true,
          dynamicTyping: true,
          skipEmptyLines: true
        });
        
        if (results.data && results.data.length > 0) {
          loadedDataset = preprocessDataset(results.data);
          statusElement.textContent = `✅ Dataset public chargé (${loadedDataset.length} échantillons)`;
          console.log('📊 Dataset public chargé automatiquement');
          
          // Entraînement automatique si assez de données
          if (loadedDataset.length > 100) {
            setTimeout(() => {
              trainModelWithHistory();
              autoTrainingEnabled = true;
            }, 2000);
          }
          break;
        }
      }
    } catch (error) {
      console.log('Impossible de charger le dataset public:', datasetUrl);
    }
  }
}

function loadCSVData() {
  const fileInput = document.getElementById('dataset-file');
  const statusElement = document.getElementById('training-status');

  if (!fileInput.files.length) {
    alert('Veuillez sélectionner un fichier CSV avant de continuer.');
    return;
  }

  const file = fileInput.files[0];
  statusElement.textContent = '📂 Chargement du dataset en cours...';

  Papa.parse(file, {
    header: true,
    dynamicTyping: true,
    skipEmptyLines: true,
    complete: (results) => {
      console.log('✅ Dataset chargé:', results.data.length, 'lignes');
      loadedDataset = preprocessDataset(results.data);
      statusElement.textContent = `✅ Dataset chargé (${loadedDataset.length} échantillons)`;
      
      // Mettre à jour le statut du modèle
      updateModelStatusDisplay();
    },
    error: (error) => {
      console.error('Erreur lors du chargement CSV:', error);
      statusElement.textContent = '❌ Erreur de chargement du dataset';
    }
  });
}

function preprocessDataset(data) {
  const processed = [];

  data.forEach(row => {
    try {
      // Support pour différents formats de dataset
      let temperature, humidity, lat, lng, severity, timestamp;
      
      // Format US Accidents
      if (row['Temperature(F)'] !== undefined) {
        temperature = (row['Temperature(F)'] - 32) * 5/9; // Conversion en °C
        humidity = parseFloat(row['Humidity(%)']);
        lat = parseFloat(row['Start_Lat']);
        lng = parseFloat(row['Start_Lng']);
        severity = parseInt(row['Severity']);
        timestamp = row['Start_Time'];
      }
      // Format alternatif
      else if (row['temperature'] !== undefined) {
        temperature = parseFloat(row['temperature']);
        humidity = parseFloat(row['humidity']);
        lat = parseFloat(row['latitude']);
        lng = parseFloat(row['longitude']);
        severity = parseInt(row['severity'] || row['risk_level'] || 1);
        timestamp = row['timestamp'] || new Date().toISOString();
      } else {
        return; // Format non supporté
      }

      // Validation des données
      if (isNaN(temperature) || isNaN(humidity) || isNaN(lat) || isNaN(lng)) {
        return;
      }

      const hour = new Date(timestamp).getHours() || Math.floor(Math.random() * 24);

      // Label basé sur la sévérité (1-4) ou règles heuristiques
      let label;
      if (severity >= 4) {
        label = [1, 0, 0]; // Élevé
      } else if (severity === 3) {
        label = [0, 1, 0]; // Moyen
      } else {
        label = [0, 0, 1]; // Faible
      }

      processed.push({
        temperature,
        humidity,
        latitude: lat,
        longitude: lng,
        altitude: row['Altitude'] || row['altitude'] || 0,
        timestamp: timestamp || Date.now(),
        label
      });
    } catch (error) {
      console.warn('Ligne ignorée lors du prétraitement:', row, error);
    }
  });

  console.log(`📊 Dataset prétraité: ${processed.length} échantillons valides`);
  return processed;
}

function initMap() {
  map = L.map('map').setView([36.8065, 10.1815], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
  }).addTo(map);

  addRiskZonesToMap();
}

function addRiskZonesToMap() {
  const riskZones = [
    { lat: 36.8065, lng: 10.1815, risk: 2, description: 'Carrefour accidentogène' },
    { lat: 36.8080, lng: 10.1830, risk: 1, description: 'Route glissante' },
    { lat: 36.8050, lng: 10.1800, risk: 2, description: 'Zone travaux' }
  ];

  riskZones.forEach(zone => {
    const color = zone.risk === 2 ? 'red' : 'orange';
    const icon = L.divIcon({
      className: 'risk-marker',
      html: `<div style="background-color: ${color}; width: 20px; height: 20px; border-radius: 50%; border: 3px solid white;"></div>`,
      iconSize: [20, 20]
    });

    L.marker([zone.lat, zone.lng], { icon })
      .addTo(map)
      .bindPopup(`
        <strong>⚠️ Zone à Risque</strong><br>
        ${zone.description}<br>
        Niveau: ${zone.risk === 2 ? 'Élevé' : 'Moyen'}
      `);
  });
}

function initRiskChart() {
  const ctx = document.getElementById('risk-chart').getContext('2d');
  riskChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        {
          label: 'Risque Prédit',
          data: [],
          borderColor: '#ff6b6b',
          backgroundColor: 'rgba(255, 107, 107, 0.1)',
          borderWidth: 2,
          tension: 0.4,
          fill: true
        },
        {
          label: 'Confiance ML',
          data: [],
          borderColor: '#4ecdc4',
          backgroundColor: 'rgba(78, 205, 196, 0.1)',
          borderWidth: 2,
          tension: 0.4,
          fill: true
        }
      ]
    },
    options: {
      responsive: true,
      scales: {
        y: {
          beginAtZero: true,
          max: 1,
          title: {
            display: true,
            text: 'Niveau de Risque'
          }
        },
        x: {
          title: {
            display: true,
            text: 'Temps'
          }
        }
      }
    }
  });
}

function setupFirebaseListeners() {
  const currentRef = ref(db, 'vehicleData/current');
  onValue(currentRef, async (snapshot) => {
    const data = snapshot.val();
    if (data) {
      await updateDashboard(data);
      updateMap(data);
      await checkAlerts(data);
      await updateRiskChart(data);
      
      // Entraînement automatique si activé
      if (autoTrainingEnabled && historicalData.length % 10 === 0) {
        setTimeout(() => trainModelWithHistory(), 1000);
      }
    }
  });

  const historyRef = ref(db, 'vehicleData/history');
  onValue(historyRef, async (snapshot) => {
    const history = snapshot.val();
    if (history) {
      historicalData = Object.values(history);
      await updateHistoryTable(history);
      calculateStatistics(historicalData);
    }
  });
}

async function updateDashboard(data) {
  document.getElementById('temp-gauge').textContent = `${data.temperature} °C`;
  document.getElementById('hum-gauge').textContent = `${data.humidity} %`;
  document.getElementById('gps-data').textContent = `Lat: ${data.latitude}, Lng: ${data.longitude}`;

  const prediction = await riskPredictor.predictRisk(data);
  updateRiskPredictionDisplay(prediction, data);
}

function updateRiskPredictionDisplay(prediction, data) {
  const riskElement = document.getElementById('predicted-risk');
  const confidenceElement = document.getElementById('confidence');
  const factorsElement = document.getElementById('risk-factors-list');
  const explanationElement = document.getElementById('risk-explanation');

  riskElement.textContent = prediction.level;
  riskElement.className = `risk-${prediction.level.toLowerCase()}`;
  
  const conf = (prediction.confidence || 0);
  confidenceElement.textContent = `(${(conf * 100).toFixed(1)}% de confiance)`;

  const zoneFlag = prediction.factors && prediction.factors.some(f => f.toLowerCase().includes('zone'));
  factorsElement.innerHTML = `
    <div>🌡️ Température: <span id="factor-temp">${data.temperature}°C</span></div>
    <div>💧 Humidité: <span id="factor-hum">${data.humidity}%</span></div>
    <div>📍 Zone GPS: <span id="factor-zone">${zoneFlag ? '⚠️ Risque' : '✅ Sûre'}</span></div>
    <div>📈 Historique: <span id="factor-history">${historicalData.length} points</span></div>
    <div>🤖 Source: <span id="factor-source">${prediction.source || 'Règles'}</span></div>
  `;

  let explanation = '';
  switch(prediction.level) {
    case 'Élevé':
      explanation = '🚨 Risque élevé détecté! Conditions dangereuses. Ralentissez et soyez vigilant.';
      break;
    case 'Moyen':
      explanation = '⚠️ Risque modéré. Soyez prudent et adaptez votre conduite.';
      break;
    case 'Faible':
      explanation = '✅ Conditions optimales. Conduite sécuritaire.';
      break;
  }
  explanationElement.textContent = explanation;
}

function updateMap(data) {
  const pos = [parseFloat(data.latitude), parseFloat(data.longitude)];

  if (vehicleMarker) {
    vehicleMarker.setLatLng(pos);
  } else {
    const lastRisk = riskHistory.length > 0 ? riskHistory[riskHistory.length-1].level : 'Faible';
    const color = lastRisk === 'Élevé' ? 'red' : lastRisk === 'Moyen' ? 'orange' : 'blue';
    
    vehicleMarker = L.marker(pos, {
      title: "Véhicule",
      icon: L.divIcon({
        className: 'vehicle-marker',
        html: `<div style="background-color: ${color}; width: 25px; height: 25px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 5px rgba(0,0,0,0.3);"></div>`,
        iconSize: [25, 25]
      })
    }).addTo(map);

    vehicleMarker.bindPopup(`
      <strong>🚗 Véhicule Connecté</strong><br>
      Temp: ${data.temperature}°C<br>
      Hum: ${data.humidity}%<br>
      Dernier risque: ${lastRisk}
    `);
  }

  map.setView(pos, map.getZoom());
}

async function updateHistoryTable(history) {
  const tbody = document.getElementById('history-body');
  tbody.innerHTML = '';

  const entries = Object.values(history).slice(-10);

  for (const entry of entries) {
    const row = document.createElement('tr');

    let actualRisk = 'Faible';
    const tempNum = parseFloat(entry.temperature);
    const humNum = parseFloat(entry.humidity);
    if (tempNum > 60 || humNum > 80) actualRisk = 'Élevé';
    else if (tempNum > 40 || humNum > 70) actualRisk = 'Moyen';

    let predicted = await riskPredictor.predictRisk(entry);
    if (!predicted) predicted = { level: 'Faible', confidence: 0 };

    row.innerHTML = `
      <td>${new Date(entry.timestamp).toLocaleTimeString()}</td>
      <td>${isNaN(tempNum) ? entry.temperature : tempNum} °C</td>
      <td>${isNaN(humNum) ? entry.humidity : humNum} %</td>
      <td>${entry.latitude}, ${entry.longitude}</td>
      <td><span class="risk-${predicted.level.toLowerCase()}">${predicted.level}</span></td>
      <td><span class="risk-${actualRisk.toLowerCase()}">${actualRisk}</span></td>
    `;
    tbody.appendChild(row);
  }
}

async function checkAlerts(data) {
  const red = document.getElementById('led-red');
  const orange = document.getElementById('led-orange');
  const blue = document.getElementById('led-blue');

  red.classList.remove('active');
  orange.classList.remove('active');
  blue.classList.remove('active');

  const prediction = await riskPredictor.predictRisk(data);

  switch(prediction.level) {
    case 'Élevé':
      red.classList.add('active');
      break;
    case 'Moyen':
      orange.classList.add('active');
      break;
    case 'Faible':
      blue.classList.add('active');
      break;
  }

  updateAlertInFirebase(prediction.level, prediction.confidence);
}

function updateAlertInFirebase(level, confidence) {
  const alertRef = ref(db, 'alerts/current');
  set(alertRef, {
    level: level,
    confidence: confidence,
    timestamp: new Date().toISOString(),
    triggeredBy: 'ML Prediction'
  });
}

function calculateStatistics(data) {
  if (!data || data.length === 0) {
    document.getElementById('avg-temp').textContent = '--°C';
    document.getElementById('avg-hum').textContent = '--%';
    document.getElementById('incident-count').textContent = '0';
    return;
  }

  const temps = data.map(e => parseFloat(e.temperature) || 0);
  const hums = data.map(e => parseFloat(e.humidity) || 0);

  const avgTemp = temps.reduce((s, v) => s + v, 0) / temps.length;
  const avgHum = hums.reduce((s, v) => s + v, 0) / hums.length;

  document.getElementById('avg-temp').textContent = `${avgTemp.toFixed(1)}°C`;
  document.getElementById('avg-hum').textContent = `${avgHum.toFixed(1)}%`;
  document.getElementById('incident-count').textContent = data.length;
}

async function updateRiskChart(data) {
  const timestamp = new Date(data.timestamp).toLocaleTimeString();
  const prediction = await riskPredictor.predictRisk(data);

  let riskValue = 0;
  if (prediction.level === 'Faible') riskValue = 0.2;
  else if (prediction.level === 'Moyen') riskValue = 0.5;
  else if (prediction.level === 'Élevé') riskValue = 0.8;

  riskHistory.push({
    timestamp: timestamp,
    risk: riskValue,
    confidence: prediction.confidence || 0,
    level: prediction.level || 'Faible',
    source: prediction.source || 'rules'
  });

  if (riskHistory.length > 20) riskHistory.shift();

  if (!riskChart) return;

  riskChart.data.labels = riskHistory.map(item => item.timestamp);
  riskChart.data.datasets[0].data = riskHistory.map(item => item.risk);
  riskChart.data.datasets[1].data = riskHistory.map(item => item.confidence);
  riskChart.update();
}

async function trainModelWithHistory() {
  const statusElement = document.getElementById('training-status');
  statusElement.textContent = '🧠 Entraînement en cours...';

  // Utiliser le dataset Kaggle si disponible, sinon l'historique local
  const trainingSource = loadedDataset.length > 0 ? loadedDataset : historicalData;

  if (trainingSource.length < 10) {
    statusElement.textContent = '⚠️ Pas assez de données pour entraîner le modèle';
    return;
  }

  const success = await riskPredictor.trainModel(trainingSource);

  if (success) {
    statusElement.textContent = `✅ Modèle entraîné avec succès sur ${trainingSource.length} échantillons!`;
    statusElement.style.color = 'green';

    // Sauvegarde du modèle localement
    try {
      await riskPredictor.model.save('localstorage://risk-model');
      console.log('💾 Modèle sauvegardé dans le stockage local.');
    } catch (error) {
      console.warn('Impossible de sauvegarder le modèle:', error);
    }
  } else {
    statusElement.textContent = '❌ Échec de l\'entraînement';
    statusElement.style.color = 'red';
  }

  updateModelStatusDisplay();
}

function updateModelStatusDisplay() {
  const modelStatus = riskPredictor.getModelStatus();
  const trainingSource = loadedDataset.length > 0 ? 'Dataset Kaggle' : 'Données IoT';
  
  document.getElementById('model-status').textContent = 
    `Entraîné (${modelStatus.trainingSamples} échantillons, ${modelStatus.riskZonesCount} zones) - Source: ${trainingSource}`;
}

function simulateRiskZone() {
  const currentLat = 36.8065 + (Math.random() - 0.5) * 0.01;
  const currentLng = 10.1815 + (Math.random() - 0.5) * 0.01;
  
  riskPredictor.addRiskZone(currentLat, currentLng, 2, 'Zone à risque simulée');
  
  L.marker([currentLat, currentLng], {
    icon: L.divIcon({
      className: 'simulated-risk-marker',
      html: '<div style="background-color: purple; width: 15px; height: 15px; border-radius: 50%; border: 2px solid white;"></div>',
      iconSize: [15, 15]
    })
  })
  .addTo(map)
  .bindPopup('🎯 Zone à risque simulée<br>Utilisée pour tester les prédictions')
  .openPopup();

  alert(`Zone à risque simulée ajoutée à: ${currentLat.toFixed(4)}, ${currentLng.toFixed(4)}`);
}

function toggleAutoTraining() {
  autoTrainingEnabled = !autoTrainingEnabled;
  const btn = document.getElementById('btn-auto-train');
  const statusElement = document.getElementById('training-status');
  
  if (autoTrainingEnabled) {
    btn.textContent = '⏹️ Désactiver Auto-Entraînement';
    btn.style.background = '#dc3545';
    statusElement.textContent = '🔄 Auto-entraînement activé';
  } else {
    btn.textContent = '🔄 Activer Auto-Entraînement';
    btn.style.background = '#28a745';
    statusElement.textContent = '⏸️ Auto-entraînement désactivé';
  }
}

async function clearModelStorage() {
  try {
    await tf.io.removeModel('localstorage://risk-model');
    riskPredictor.isTrained = false;
    document.getElementById('model-status').textContent = 'Modèle réinitialisé';
    document.getElementById('training-status').textContent = '🗑️ Modèle local effacé';
    console.log('🧹 Modèle local effacé');
  } catch (error) {
    console.log('Aucun modèle à effacer');
  }
}

export default {};
