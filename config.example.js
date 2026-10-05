// ── CareCompanion Configuration Template ──────────────────────────────
// Copy this file to `config.js` and insert your actual API keys:
//   cp config.example.js config.js

window.APP_CONFIG = {
  // Get your free Gemini API key from: https://aistudio.google.com/
  GEMINI_API_KEY: 'YOUR_GEMINI_API_KEY',

  // Get your Firebase Web App config from:
  // https://console.firebase.google.com/ -> Project Settings -> General -> Your apps
  FIREBASE_CONFIG: {
    apiKey: 'YOUR_FIREBASE_API_KEY',
    authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
    projectId: 'YOUR_PROJECT_ID',
    storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
    messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
    appId: 'YOUR_APP_ID',
    measurementId: 'YOUR_MEASUREMENT_ID'
  }
};
