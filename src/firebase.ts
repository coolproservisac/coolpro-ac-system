import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAMsr8UKd6pbVxKVqB4NhEjrvylqjQCyxY",
  authDomain: "coolpro-ac-jakarta.firebaseapp.com",
  projectId: "coolpro-ac-jakarta",
  storageBucket: "coolpro-ac-jakarta.firebasestorage.app",
  messagingSenderId: "580485934381",
  appId: "1:580485934381:web:c9e31f486835afdc4b37a4"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
