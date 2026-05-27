/**
 * Amman Barber — Site Configuration Profile
 * 
 * Replace these placeholder strings with your actual Cloudinary & Firebase credentials.
 * This file is loaded globally as the window.AMMAN_CONFIG object.
 * See CLOUD_SETUP.md in the root directory for step-by-step instructions.
 */
window.AMMAN_CONFIG = {
  // ─── CLOUDINARY CONFIGURATION (Image & Media Hosting) ───
  cloudinary: {
    // Your Cloudinary cloud name (found on the main Dashboard)
    cloudName: "dwt371yix",
    
    // An UNSIGNED upload preset (configured in Settings -> Upload -> Upload Presets)
    // IMPORTANT: Make sure the preset is set to 'Unsigned' to allow secure uploads from the client.
    uploadPreset: "barber_shop_preset",
    
    // The base directory in Cloudinary where all assets will be stored
    folder: "amman-barber",
    
    // Max file size allowed for client-side uploads (default: 5MB)
    maxFileSizeMB: 5,
    
    // Allowed image file extensions
    allowedFormats: ["jpg", "jpeg", "png", "webp", "gif", "svg"],
  },

  // ─── FIREBASE CONFIGURATION (Database Synchronization) ───
  firebase: {
    // Your Firebase Web App API Key (found in Project Settings -> General -> Web App)
    apiKey: "AIzaSyAtiEYZPGedOHhFEvhnPQeyzBMO_X1BS9k",
    
    // Your Firebase Auth Domain (e.g. project-id.firebaseapp.com)
    authDomain: "amman-barber-shop.firebaseapp.com",
    
    // Your Firebase Project ID (e.g. amman-barber-cf)
    projectId: "amman-barber-shop",
    
    // Your Storage Bucket (e.g. project-id.appspot.com)
    storageBucket: "amman-barber-shop.firebasestorage.app",
    
    // Messaging Sender ID (numerical value)
    messagingSenderId: "768709873529",
    
    // Firebase App ID (e.g. 1:123456789:web:abcdef123456)
    appId: "1:768709873529:web:4980671720ff904b4c29a8",
  },

  // ─── FIRESTORE COLLECTION CONFIGURATION ───
  firestore: {
    // The Firestore collection name where site content is saved (default: site_content)
    collection: "site_content",
    
    // The primary document ID containing all synced website settings & media URLs
    documentId: "amman_barber",
  },
};
