/**
 * firebase-config.js
 * ==================
 * STEP 1: create a Firebase project (see README.md).
 * STEP 2: Firebase console -> Project settings -> Your apps -> Web app.
 * STEP 3: copy the "firebaseConfig" object from that page and paste the values
 *         below (keep the quotes, replace only the text inside them).
 *
 * STEP 4: enable Email/Password sign-in:
 *         Firebase console -> Build -> Authentication -> Sign-in method.
 *
 * STEP 5: download a service account key (Project settings -> Service
 *         accounts -> Generate new private key) and save it as
 *         server/serviceAccountKey.json. The Node.js server uses it to verify
 *         ID tokens. NEVER commit that file.
 *
 * While these fields are empty the frontend and backend both run in
 * clearly-labelled DEMO MODE: you can log in as one of the local sample
 * accounts so the feed, ranking and analytics can be demonstrated without a
 * Firebase project. Fill in the values below and demo mode is bypassed.
 */
window.FIREBASE_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: ''
};
