class RiskPredictor {
    constructor() {
        this.model = null;
        this.isTrained = false;
        this.trainingHistory = [];
        this.riskZones = new Map();
        this.modelSource = 'untrained'; // 'kaggle', 'iot', 'untrained'
    }

    async init() {
        try {
            // Essayer de charger un modèle sauvegardé
            const models = await tf.io.listModels();
            if (models['localstorage://risk-model']) {
                this.model = await tf.loadLayersModel('localstorage://risk-model');
                this.isTrained = true;
                this.modelSource = 'pretrained';
                console.log('✅ Modèle TensorFlow.js chargé depuis le stockage local');
            } else {
                this.model = this.createModel();
                console.log('✅ Nouveau modèle TensorFlow.js initialisé');
            }

            this.loadRiskZones();
            return true;
        } catch (error) {
            console.error('❌ Erreur initialisation modèle:', error);
            // Créer un nouveau modèle en cas d'erreur
            this.model = this.createModel();
            return false;
        }
    }

    createModel() {
        const model = tf.sequential();
        
        // Architecture améliorée
        model.add(tf.layers.dense({
            units: 64,
            activation: 'relu',
            inputShape: [6]
        }));
        
        model.add(tf.layers.dropout({ rate: 0.3 }));
        model.add(tf.layers.dense({ units: 32, activation: 'relu' }));
        model.add(tf.layers.dropout({ rate: 0.2 }));
        model.add(tf.layers.dense({ units: 16, activation: 'relu' }));
        
        // Couche de sortie
        model.add(tf.layers.dense({
            units: 3,
            activation: 'softmax'
        }));

        model.compile({
            optimizer: 'adam',
            loss: 'categoricalCrossentropy',
            metrics: ['accuracy']
        });

        return model;
    }

    prepareTrainingData(historicalData) {
        if (historicalData.length < 10) {
            console.warn('Données insuffisantes pour entraînement');
            return null;
        }

        const features = [];
        const labels = [];

        historicalData.forEach(entry => {
            // Vérifier si c'est un dataset Kaggle (avec label) ou IoT (sans label)
            const hasLabel = entry.label && Array.isArray(entry.label);
            
            const hour = new Date(entry.timestamp).getHours();
            const normalizedFeatures = [
                entry.temperature / 100,
                entry.humidity / 100,
                (parseFloat(entry.latitude) - 36) / 10,
                (parseFloat(entry.longitude) - 10) / 10,
                (entry.altitude || 0) / 1000,
                hour / 24
            ];

            features.push(normalizedFeatures);

            // Utiliser le label fourni ou générer un label basé sur les règles
            let riskLevel;
            if (hasLabel) {
                riskLevel = entry.label;
            } else {
                // Génération de label pour les données IoT
                if (entry.temperature > 60 || entry.humidity > 80) {
                    riskLevel = [1, 0, 0]; // Élevé
                } else if (entry.temperature > 40 || entry.humidity > 70) {
                    riskLevel = [0, 1, 0]; // Moyen
                } else {
                    riskLevel = [0, 0, 1]; // Faible
                }
            }

            labels.push(riskLevel);
        });

        return {
            features: tf.tensor2d(features),
            labels: tf.tensor2d(labels)
        };
    }

    async trainModel(historicalData) {
        const trainingData = this.prepareTrainingData(historicalData);
        if (!trainingData) return false;

        try {
            console.log(`🎯 Début entraînement sur ${historicalData.length} échantillons`);
            
            await this.model.fit(trainingData.features, trainingData.labels, {
                epochs: 100,
                batchSize: 32,
                validationSplit: 0.2,
                callbacks: {
                    onEpochEnd: (epoch, logs) => {
                        if (epoch % 25 === 0) {
                            console.log(`Epoch ${epoch}: loss = ${logs.loss.toFixed(4)}, accuracy = ${logs.acc.toFixed(4)}`);
                        }
                    }
                }
            });

            this.isTrained = true;
            this.modelSource = historicalData[0].label ? 'kaggle' : 'iot';
            this.trainingHistory = historicalData;
            
            console.log('🎯 Modèle entraîné avec succès');
            
            // Nettoyer la mémoire
            trainingData.features.dispose();
            trainingData.labels.dispose();
            
            return true;
        } catch (error) {
            console.error('Erreur entraînement:', error);
            return false;
        }
    }

    async predictRisk(currentData) {
        // Si le modèle n'est pas entraîné, utiliser les règles de secours
        if (!this.isTrained) {
            const fallback = this.fallbackPrediction(currentData);
            fallback.source = 'Règles (modèle non entraîné)';
            return fallback;
        }

        try {
            const hour = new Date(currentData.timestamp).getHours();
            const input = tf.tensor2d([[
                currentData.temperature / 100,
                currentData.humidity / 100,
                (parseFloat(currentData.latitude) - 36) / 10,
                (parseFloat(currentData.longitude) - 10) / 10,
                (currentData.altitude || 0) / 1000,
                hour / 24
            ]]);

            const prediction = this.model.predict(input);
            const results = await prediction.data();
            
            const riskLevels = ['Faible', 'Moyen', 'Élevé'];
            const maxIndex = results.indexOf(Math.max(...results));
            const confidence = results[maxIndex];

            // Nettoyer
            input.dispose();
            prediction.dispose();

            return {
                level: riskLevels[maxIndex],
                confidence: confidence,
                details: results,
                factors: this.analyzeRiskFactors(currentData, results),
                source: `ML (${this.modelSource})`
            };
            
        } catch (error) {
            console.error('Erreur prédiction ML, utilisation des règles:', error);
            const fallback = this.fallbackPrediction(currentData);
            fallback.source = 'Règles (erreur ML)';
            return fallback;
        }
    }

    fallbackPrediction(data) {
        let riskLevel = 'Faible';
        let confidence = 0.7;
        let factors = [];

        if (data.temperature > 60 || data.humidity > 80) {
            riskLevel = 'Élevé';
            confidence = 0.9;
            factors = ['Température élevée', 'Humidité critique'];
        } else if (data.temperature > 40 || data.humidity > 70) {
            riskLevel = 'Moyen';
            confidence = 0.8;
            factors = ['Température modérée', 'Humidité élevée'];
        } else {
            factors = ['Conditions normales'];
        }

        // Vérifier les zones à risque
        const zoneRisk = this.checkRiskZones(data.latitude, data.longitude);
        if (zoneRisk > 0) {
            riskLevel = zoneRisk === 2 ? 'Élevé' : 'Moyen';
            confidence = Math.max(confidence, 0.85);
            factors.push('Zone à risque identifiée');
        }

        return {
            level: riskLevel,
            confidence: confidence,
            details: [0, 0, 0],
            factors: factors
        };
    }

    analyzeRiskFactors(data, predictions) {
        const factors = [];
        
        if (data.temperature > 40) {
            factors.push(`🌡️ Température élevée (${data.temperature}°C)`);
        }
        if (data.humidity > 70) {
            factors.push(`💧 Humidité élevée (${data.humidity}%)`);
        }
        
        const zoneRisk = this.checkRiskZones(data.latitude, data.longitude);
        if (zoneRisk > 0) {
            factors.push(`📍 Zone à risque (niveau ${zoneRisk})`);
        }

        // Analyser l'heure
        const hour = new Date(data.timestamp).getHours();
        if (hour >= 20 || hour <= 6) {
            factors.push('🌙 Conduite nocturne');
        }

        // Facteurs basés sur les prédictions ML
        if (this.isTrained) {
            if (predictions[2] > 0.7) {
                factors.push('🤖 Pattern à haut risque détecté');
            } else if (predictions[1] > 0.6) {
                factors.push('🤖 Pattern à risque modéré détecté');
            }
        }

        return factors.length > 0 ? factors : ['✅ Conditions optimales'];
    }

    loadRiskZones() {
        this.riskZones.set('36.8065,10.1815', { risk: 2, description: 'Carrefour accidentogène' });
        this.riskZones.set('36.8080,10.1830', { risk: 1, description: 'Route glissante' });
        this.riskZones.set('36.8050,10.1800', { risk: 2, description: 'Zone travaux' });
    }

    checkRiskZones(lat, lng) {
        const precision = 0.001;
        for (let [zoneKey, zoneData] of this.riskZones) {
            const [zoneLat, zoneLng] = zoneKey.split(',').map(Number);
            const distance = Math.sqrt(
                Math.pow(lat - zoneLat, 2) + Math.pow(lng - zoneLng, 2)
            );
            
            if (distance < precision) {
                return zoneData.risk;
            }
        }
        return 0;
    }

    addRiskZone(lat, lng, riskLevel = 1, description = 'Zone à risque') {
        const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
        this.riskZones.set(key, { risk: riskLevel, description });
    }

    getModelStatus() {
        return {
            isTrained: this.isTrained,
            trainingSamples: this.trainingHistory.length,
            riskZonesCount: this.riskZones.size,
            source: this.modelSource
        };
    }
}

export { RiskPredictor };