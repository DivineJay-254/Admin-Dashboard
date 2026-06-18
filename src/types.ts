export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  databaseURL?: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

export type DbType = "firestore" | "rtdb";

export interface LogEntry {
  id: string;
  timestamp: Date;
  dbType: DbType;
  operation: "create" | "read" | "update" | "delete" | "query" | "auth" | "system";
  path: string;
  status: "success" | "error";
  details: string;
}

export interface DatabaseMetrics {
  totalReads: number;
  totalWrites: number;
  totalDeletes: number;
  activeListeners: number;
  connected: boolean;
  latencyMs: number;
}
