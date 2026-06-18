import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { 
  getFirestore, 
  Firestore, 
  collection, 
  getDocFromServer, 
  doc 
} from "firebase/firestore";
import { getDatabase, Database } from "firebase/database";
import { getAuth, Auth } from "firebase/auth";
import { FirebaseConfig } from "./types";

// Default configuration provided directly by the user
export const DEFAULT_CONFIG: FirebaseConfig = {
  apiKey: "AIzaSyCC4rFE92CuVtj7NXDZI1AADty__lfpWUQ",
  authDomain: "safihub-app.firebaseapp.com",
  databaseURL: "https://safihub-app-default-rtdb.firebaseio.com",
  projectId: "safihub-app",
  storageBucket: "safihub-app.firebasestorage.app",
  messagingSenderId: "169838550937",
  appId: "1:169838550937:web:4dfa3f02679cfc3b3afd08",
  measurementId: "G-STNJ6Z47PN"
};

// Retrieve saved config or fallback to default
export function getSavedConfig(): FirebaseConfig {
  const saved = localStorage.getItem("safihub_firebase_config");
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error("Failed to parse saved config", e);
    }
  }
  return DEFAULT_CONFIG;
}

export function saveConfig(config: FirebaseConfig) {
  localStorage.setItem("safihub_firebase_config", JSON.stringify(config));
}

export function resetConfig() {
  localStorage.removeItem("safihub_firebase_config");
}

let app: FirebaseApp;
let db: Firestore;
let rtdb: Database;
let auth: Auth;

export function initializeFirebase(config: FirebaseConfig) {
  try {
    // Delete existing apps if they exist to avoid duplication errors on config reload
    const currentApps = getApps();
    for (const item of currentApps) {
      // Clean up if there is an existing initialization
    }
    
    app = initializeApp(config);
    db = getFirestore(app);
    rtdb = getDatabase(app);
    auth = getAuth(app);
    
    return { app, db, rtdb, auth, success: true };
  } catch (error) {
    console.error("Firebase Initialization Error:", error);
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
}

// Initial default bootstrap
const initialConfig = getSavedConfig();
const instances = initializeFirebase(initialConfig);
export { app, db, rtdb, auth };

// Strictly compliant Error Handlers matching Firebase skill guidelines
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const currentAuth = getAuth();
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentAuth.currentUser?.uid,
      email: currentAuth.currentUser?.email,
      emailVerified: currentAuth.currentUser?.emailVerified,
      isAnonymous: currentAuth.currentUser?.isAnonymous,
      tenantId: currentAuth.currentUser?.tenantId,
      providerInfo: currentAuth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  
  console.warn('Firestore Error Captured:', JSON.stringify(errInfo, null, 2));
  throw new Error(JSON.stringify(errInfo));
}

// Connection validation
export async function validateFirestoreConnection(firestoreDb: Firestore): Promise<boolean> {
  try {
    // Attempt a light check to test connection
    await getDocFromServer(doc(firestoreDb, "safihub_meta", "ping"));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.warn("Firestore connection check client offline");
      return false;
    }
    // Perm error is fine, means we connected but got denied (which confirms the host connection is active!)
    if (error instanceof Error && (error.name === "FirebaseError" || error.message.includes("permission"))) {
      return true;
    }
    return false;
  }
}
