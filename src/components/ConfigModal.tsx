import React, { useState } from "react";
import { FirebaseConfig } from "../types";
import { DEFAULT_CONFIG, resetConfig, saveConfig } from "../firebase";
import { X, RotateCcw, Save, ShieldAlert, Key, Database, Link, Check, RefreshCw } from "lucide-react";
import { motion } from "motion/react";

interface ConfigModalProps {
  currentConfig: FirebaseConfig;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (config: FirebaseConfig) => void;
}

export const ConfigModal: React.FC<ConfigModalProps> = ({
  currentConfig,
  isOpen,
  onClose,
  onUpdate,
}) => {
  const [config, setConfig] = useState<FirebaseConfig>({ ...currentConfig });
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; msg: string } | null>(null);

  if (!isOpen) return null;

  const handleChange = (field: keyof FirebaseConfig, val: string) => {
    setConfig((prev) => ({ ...prev, [field]: val }));
  };

  const handleSave = () => {
    saveConfig(config);
    onUpdate(config);
    onClose();
  };

  const handleReset = () => {
    if (confirm("Reset configuration to default Safihub project details?")) {
      setConfig({ ...DEFAULT_CONFIG });
      resetConfig();
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const response = await fetch(`https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents`, {
        method: "GET",
      });
      if (response.ok || response.status === 403 || response.status === 401) {
        setTestResult({
          success: true,
          msg: `Connected successfully! (Server status: ${response.status})`,
        });
      } else {
        setTestResult({
          success: false,
          msg: `Network check failed. Status: ${response.status}`,
        });
      }
    } catch (err) {
      setTestResult({
        success: false,
        msg: err instanceof Error ? err.message : "Network lookup failed",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xl flex flex-col"
        id="config_modal_container"
      >
        <div className="px-6 py-4.5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 rounded-lg">
              <Database className="w-5 h-5 text-blue-600" id="db_icon" />
            </div>
            <div>
              <h3 className="font-sans font-bold text-base text-slate-800">Firebase Project Credentials</h3>
              <p className="text-[11px] text-slate-500 font-sans mt-0.5">Edit config values used to subscribe to firestore & RTDB endpoints</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            id="close-config-modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 max-h-[70vh]">
          <div className="p-3.5 bg-blue-50/50 border border-blue-105 rounded-xl flex gap-3 text-xs text-blue-800">
            <ShieldAlert className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed font-sans">
              Firebase client SDK credentials are non-sensitive public reference keys. Secure document read/write authorization is handled directly using Firebase Security Rules configured in your Firebase Console.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-450 font-sans flex items-center gap-1 uppercase tracking-wider">
                <Key className="w-3 h-3 text-slate-400" /> API KEY ID
              </label>
              <input
                type="text"
                value={config.apiKey}
                onChange={(e) => handleChange("apiKey", e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500 focus:bg-white transition-all"
                id="apiKey_input"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-455 font-sans flex items-center gap-1 uppercase tracking-wider">
                <Database className="w-3 h-3 text-slate-400" /> PROJECT ID
              </label>
              <input
                type="text"
                value={config.projectId}
                onChange={(e) => handleChange("projectId", e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500 focus:bg-white"
                id="projectId_input"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-455 font-sans flex items-center gap-1 uppercase tracking-wider">
                <Link className="w-3 h-3 text-slate-400" /> RTDB INSTANCE URL
              </label>
              <input
                type="text"
                value={config.databaseURL || ""}
                onChange={(e) => handleChange("databaseURL", e.target.value)}
                placeholder="https://your-database-rtdb.firebaseio.com"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white"
                id="databaseURL_input"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-455 font-sans flex items-center gap-1 uppercase tracking-wider">
                <Key className="w-3 h-3 text-slate-400" /> AUTH CONTEXT DOMAIN
              </label>
              <input
                type="text"
                value={config.authDomain}
                onChange={(e) => handleChange("authDomain", e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500 focus:bg-white"
                id="authDomain_input"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-455 font-sans flex items-center gap-1 uppercase tracking-wider">
                <Database className="w-3 h-3 text-slate-400" /> STORAGE BUCKET REF
              </label>
              <input
                type="text"
                value={config.storageBucket}
                onChange={(e) => handleChange("storageBucket", e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500 focus:bg-white"
                id="storageBucket_input"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-455 font-sans flex items-center gap-1 uppercase tracking-wider">
                <Key className="w-3 h-3 text-slate-400" /> IDENTIFIER APP ID
              </label>
              <input
                type="text"
                value={config.appId}
                onChange={(e) => handleChange("appId", e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500 focus:bg-white"
                id="appId_input"
              />
            </div>
          </div>

          {testResult && (
            <div
              className={`p-3.5 border rounded-xl text-xs font-sans flex items-start gap-2.5 ${
                testResult.success
                  ? "bg-emerald-50 border-emerald-150 text-emerald-850"
                  : "bg-rose-50 border-rose-150 text-rose-850"
              }`}
            >
              {testResult.success ? (
                <Check className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              )}
              <div>
                <p className="font-bold">{testResult.success ? "Check Completed" : "Service Warning"}</p>
                <p className="mt-0.5 opacity-90 leading-relaxed font-sans">{testResult.msg}</p>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <button
            onClick={handleReset}
            className="w-full sm:w-auto px-4 py-2 border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-lg text-xs font-sans font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm bg-white"
            id="reset_config_btn"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default project
          </button>

          <div className="w-full sm:w-auto flex items-center gap-3">
            <button
              onClick={handleTestConnection}
              disabled={testing}
              className="flex-1 sm:flex-initial px-4 py-2 border border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-lg text-xs font-sans font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm bg-white"
              id="test_conn_btn"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`} />
              Verify reachability
            </button>
            <button
              onClick={handleSave}
              className="flex-1 sm:flex-initial px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-sans font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              id="save_config_btn"
            >
              <Save className="w-3.5 h-3.5" />
              Save Config
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
