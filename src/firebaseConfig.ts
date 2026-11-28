/**
 * Configuración de Firebase (consola de Firebase → Configuración del proyecto → "Tus apps" → app web → firebaseConfig).
 * Estos valores NO son secretos (Firebase los publica en el navegador); la seguridad la dan las reglas de
 * Firestore y Storage incluidas en la carpeta `firebase/`.
 * También se pueden dar como variables VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID,
 * VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID y VITE_FIREBASE_APP_ID.
 * Si apiKey y projectId quedan vacíos, la app funciona en modo local (datos solo en este navegador).
 */
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
};
