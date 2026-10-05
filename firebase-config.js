// ── Firebase Configuration for CareCompanion ─────────────────────────
// Replace the values below with your Firebase Web App configuration from:
// https://console.firebase.google.com/ -> Project Settings -> General -> Your apps -> Web app (</>)

(function () {
  'use strict';

  const DEFAULT_FIREBASE_CONFIG = {
    apiKey: 'AIzaSyCSjO8c4EHKMjMzBH2tnDrHKm4IuSt23x8',
    authDomain: 'carecompanion-5c010.firebaseapp.com',
    projectId: 'carecompanion-5c010',
    storageBucket: 'carecompanion-5c010.firebasestorage.app',
    messagingSenderId: '533717768802',
    appId: '1:533717768802:web:7574e054a28ce0c0e24f3b',
    measurementId: 'G-7B56TF7ZJT'
  };

  // Check if configuration exists in APP_CONFIG (config.js) or localStorage
  function getActiveFirebaseConfig() {
    if (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.FIREBASE_CONFIG) {
      if (isFirebaseConfigured(window.APP_CONFIG.FIREBASE_CONFIG)) {
        return window.APP_CONFIG.FIREBASE_CONFIG;
      }
    }
    try {
      const saved = localStorage.getItem('cc_firebase_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && isFirebaseConfigured(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Could not read saved Firebase config:', e);
    }
    return DEFAULT_FIREBASE_CONFIG;
  }

  const firebaseConfig = getActiveFirebaseConfig();

  function isFirebaseConfigured(config = firebaseConfig) {
    return Boolean(
      config &&
      config.apiKey &&
      !config.apiKey.includes('YOUR_FIREBASE_API_KEY') &&
      config.projectId &&
      !config.projectId.includes('YOUR_PROJECT_ID')
    );
  }

  // Initialize Firebase if valid configuration exists and Firebase SDK is loaded
  let auth = null;
  let db = null;
  let firebaseInitialized = false;

  function initializeCareCompanionFirebase(config = getActiveFirebaseConfig()) {
    if (typeof firebase === 'undefined') {
      console.warn('Firebase SDK not loaded.');
      return false;
    }

    if (!isFirebaseConfigured(config)) {
      console.info('Firebase is awaiting credentials. Please configure in firebase-config.js or through the in-app setup.');
      return false;
    }

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(config);
      } else {
        // If already initialized with different config, get default app
        firebase.app();
      }
      auth = firebase.auth();
      db = firebase.firestore();
      firebaseInitialized = true;
      console.log('Firebase initialized successfully for project:', config.projectId);
      return true;
    } catch (err) {
      console.error('Firebase initialization error:', err);
      return false;
    }
  }

  // Attempt initialization on load
  if (typeof firebase !== 'undefined') {
    initializeCareCompanionFirebase(firebaseConfig);
  }

  // Global accessor for application
  window.CareCompanionFirebase = {
    getAuth: () => auth,
    getDb: () => db,
    getConfig: () => getActiveFirebaseConfig(),
    isConfigured: () => isFirebaseConfigured(getActiveFirebaseConfig()),
    isInitialized: () => firebaseInitialized,
    saveCustomConfig: (newConfig) => {
      try {
        localStorage.setItem('cc_firebase_config', JSON.stringify(newConfig));
        return initializeCareCompanionFirebase(newConfig);
      } catch (e) {
        console.error('Failed to save Firebase config:', e);
        return false;
      }
    },
    resetConfig: () => {
      localStorage.removeItem('cc_firebase_config');
      location.reload();
    }
  };
})();
