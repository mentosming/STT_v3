import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyATj6JbpbBfDczO95fEkuDAIS3tq57s2ow",
  authDomain: "hk-transcriber-v2.firebaseapp.com",
  projectId: "hk-transcriber-v2",
  storageBucket: "hk-transcriber-v2.firebasestorage.app",
  messagingSenderId: "944064620802",
  appId: "1:944064620802:web:9812b014eb5f270f0a3a1b"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);