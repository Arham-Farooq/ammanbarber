/**
 * Amman Barber — Site Configuration Profile Template [EXAMPLE]
 * 
 * Copy this file to 'amman-config.js' and fill in your actual credentials.
 * NEVER commit your real API keys to a public Git repository.
 */
window.AMMAN_CONFIG = {
  cloudinary: {
    cloudName: "YOUR_CLOUD_NAME",
    uploadPreset: "YOUR_UNSIGNED_UPLOAD_PRESET",
    folder: "amman-barber",
    maxFileSizeMB: 5,
    allowedFormats: ["jpg", "jpeg", "png", "webp", "gif", "svg"],
  },
  firebase: {
    apiKey: "YOUR_FIREBASE_API_KEY",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT_ID.appspot.com",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID",
  },
  firestore: {
    collection: "site_content",
    documentId: "amman_barber",
  },
};
