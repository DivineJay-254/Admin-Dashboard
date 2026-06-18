import { useState, useEffect } from "react";
import { 
  getSavedConfig, 
  initializeFirebase 
} from "./firebase";
import { FirebaseConfig, DbType, LogEntry, DatabaseMetrics } from "./types";
import { QuickStats } from "./components/QuickStats";
import { FirestoreManager } from "./components/FirestoreManager";
import { RTDBManager } from "./components/RTDBManager";
import { ActivityLog } from "./components/ActivityLog";
import { ConfigModal } from "./components/ConfigModal";
import { 
  Flame, Bolt, RefreshCw, Sparkles, CheckCircle2, FileSpreadsheet, Download
} from "lucide-react";

export default function App() {
  const [config, setConfig] = useState<FirebaseConfig>(getSavedConfig());
  const [dbType, setDbType] = useState<DbType>("firestore");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);

  // Live session metrics tracker
  const [metrics, setMetrics] = useState<DatabaseMetrics>({
    totalReads: 0,
    totalWrites: 0,
    totalDeletes: 0,
    activeListeners: 2,
    connected: true,
    latencyMs: 120,
  });

  // Hot Reload Firebase instances when configuration changes are saved by the user
  const handleConfigUpdate = (newConfig: FirebaseConfig) => {
    setConfig(newConfig);
    setIsInitializing(true);
    const res = initializeFirebase(newConfig);
    setIsInitializing(false);

    handleAddLog({
      dbType: "firestore",
      operation: "system",
      path: "firebaseConfig",
      status: res.success ? "success" : "error",
      details: res.success 
        ? `Reinitialized client App. Connected to Project ID: ${newConfig.projectId}` 
        : `Hot reload failure: ${res.error}`
    });
  };

  const triggerExport = (format: "csv" | "json") => {
    window.dispatchEvent(new CustomEvent("safihub-export-trigger", { detail: { format } }));
  };

  // Setup initial status logs
  useEffect(() => {
    handleAddLog({
      dbType: "firestore",
      operation: "system",
      path: "state/init",
      status: "success",
      details: "SafiHub open platform initialized directly. Running with bypass-auth administrative permission.",
    });
  }, [config]);

  // Network latency check ping sim
  useEffect(() => {
    const interval = setInterval(() => {
      const start = Date.now();
      fetch(`https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents?pageSize=1`, {
        method: "GET",
      })
        .then(() => {
          const latency = Date.now() - start;
          setMetrics((prev) => ({ 
            ...prev, 
            latencyMs: Math.min(latency, 250),
            connected: true 
          }));
        })
        .catch(() => {
          setMetrics((prev) => ({ 
            ...prev, 
            connected: false 
          }));
        });
    }, 15000);

    return () => clearInterval(interval);
  }, [config]);

  // Utility to push activities
  const handleAddLog = (entry: Omit<LogEntry, "id" | "timestamp">) => {
    const fullEntry: LogEntry = {
      ...entry,
      id: `log_${Date.now()}_${Math.random().toString(36).substring(3, 8)}`,
      timestamp: new Date(),
    };
    
    setLogs((prev) => [fullEntry, ...prev]);

    // Update global counter metrics
    setMetrics((prev) => {
      const update = { ...prev };
      if (entry.operation === "read" || entry.operation === "query") {
        update.totalReads += 1;
      } else if (entry.operation === "create" || entry.operation === "update") {
        update.totalWrites += 1;
      } else if (entry.operation === "delete") {
        update.totalDeletes += 1;
      }
      return update;
    });
  };

  const handleClearLogs = () => {
    setLogs([]);
  };

  // Extracted total paths count
  const collectionsLoaded = dbType === "firestore" ? 4 : 4;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-800 flex flex-col font-sans select-none antialiased">
      
      {/* Header bar */}
      <header className="border-b border-slate-205 bg-white/95 backdrop-blur-md sticky top-0 z-40 px-6 py-4 flex items-center justify-between" id="app_header">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-orange-50 text-orange-600 border border-orange-100 shadow-sm">
            <Flame className="w-5 h-5 text-orange-500 animate-pulse" id="flame_icon" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-sans font-extrabold text-base text-slate-800 tracking-tight">SafiHub Real-Time Workspace</h1>
              <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono font-bold select-none">
                v1.2
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-sans mt-0.5 font-medium">Cloud Firestore and Realtime Database live administration workspace</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Public Connection Widget */}
          <div className="bg-emerald-50 border border-emerald-200 p-1.5 px-3 rounded-xl flex items-center gap-2 text-xs text-emerald-800 shadow-sm select-none">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="font-bold font-sans">Open Platform • Shared Access</span>
          </div>

          {/* Export Data buttons segment */}
          <div className="bg-slate-100 p-1 border border-slate-200 rounded-xl flex items-center shadow-xs select-none">
            <span className="text-[10px] text-slate-500 font-sans font-bold uppercase tracking-wider px-2 select-none hidden md:inline-block">
              Export:
            </span>
            <button
              onClick={() => triggerExport("csv")}
              className="p-1 px-2.5 bg-transparent hover:bg-white text-slate-700 hover:text-emerald-700 rounded-lg transition-all cursor-pointer text-xs font-sans font-bold flex items-center gap-1"
              title="Export current view dataset as CSV"
              id="header_export_csv_btn"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>CSV</span>
            </button>
            <div className="w-[1px] h-3.5 bg-slate-200 mx-1"></div>
            <button
              onClick={() => triggerExport("json")}
              className="p-1 px-2.5 bg-transparent hover:bg-white text-slate-700 hover:text-blue-700 rounded-lg transition-all cursor-pointer text-xs font-sans font-bold flex items-center gap-1"
              title="Export current view dataset as JSON"
              id="header_export_json_btn"
            >
              <Download className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span>JSON</span>
            </button>
          </div>

          <button
            onClick={() => setIsConfigOpen(true)}
            className="p-2 border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 rounded-xl transition-all cursor-pointer shadow-sm flex items-center gap-1.5 text-xs font-sans font-bold"
            id="open_config_modal_btn"
          >
            <Bolt className="w-4 h-4 text-blue-600" />
            Config Settings
          </button>
        </div>
      </header>

      {/* Main viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6" id="dashboard_main">
        
        {/* Loading overlay */}
        {isInitializing && (
          <div className="fixed inset-0 bg-slate-900/35 backdrop-blur-sm z-50 flex flex-col justify-center items-center gap-3">
            <RefreshCw className="w-9 h-9 text-blue-600 animate-spin" />
            <p className="text-xs font-sans text-slate-800 font-bold">Applying credentials configuration...</p>
          </div>
        )}

        {/* Quick statistics upper grid */}
        <QuickStats
          metrics={metrics}
          projectId={config.projectId}
          dbType={dbType}
          onChangeDbType={setDbType}
          collectionsCount={collectionsLoaded}
        />

        {/* Selected DB Panel view container */}
        <section className="min-h-[520px]" id="db_main_workspace">
          {dbType === "firestore" ? (
            <FirestoreManager onLog={handleAddLog} />
          ) : (
            <RTDBManager onLog={handleAddLog} />
          )}
        </section>

        {/* Operations logger block */}
        <ActivityLog logs={logs} onClearLogs={handleClearLogs} config={config} />

      </main>

      {/* Configuration modal */}
      {isConfigOpen && (
        <ConfigModal
          currentConfig={config}
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          onUpdate={handleConfigUpdate}
        />
      )}

      {/* Footer credits bar */}
      <footer className="mt-auto border-t border-slate-105 bg-white px-6 py-4.5" id="app_footer font-sans">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3">
          <p className="text-[10px] text-slate-450 font-sans font-bold uppercase tracking-wider">
            SafiHub Live Data Supervisor • Designed with professional design principles • Port 3000
          </p>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <p className="text-[10px] text-slate-500 font-mono select-text font-bold uppercase tracking-wider">
              Gateway channel active
            </p>
          </div>
        </div>
      </footer>

    </div>
  );
}
