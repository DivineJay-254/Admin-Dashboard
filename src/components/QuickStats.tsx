import React from "react";
import { DatabaseMetrics } from "../types";
import { Database, Activity, Wifi, WifiOff, Layers } from "lucide-react";

interface QuickStatsProps {
  metrics: DatabaseMetrics;
  projectId: string;
  dbType: "firestore" | "rtdb";
  onChangeDbType: (type: "firestore" | "rtdb") => void;
  collectionsCount: number;
}

export const QuickStats: React.FC<QuickStatsProps> = ({
  metrics,
  projectId,
  dbType,
  onChangeDbType,
  collectionsCount,
}) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4" id="quick-stats-grid">
      {/* DB Engine Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-6 opacity-[0.02] pointer-events-none transition-transform group-hover:scale-110">
          <Database className="w-24 h-24 text-slate-900" />
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-sans">Active Engine</span>
          {dbType === "firestore" ? (
            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-mono font-medium border border-blue-100">
              NoSQL Firestore
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[10px] font-mono font-medium border border-teal-100">
              Realtime JSON
            </span>
          )}
        </div>
        <div className="mt-3 flex items-end gap-2 shrink-0">
          <button
            onClick={() => onChangeDbType("firestore")}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-sans font-semibold transition-all cursor-pointer ${
              dbType === "firestore"
                ? "bg-blue-600 text-white shadow-sm"
                : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
            }`}
            style={dbType === "firestore" ? { backgroundColor: "#2563eb" } : undefined}
            id="toggle_firestore"
          >
            Firestore
          </button>
          <button
            onClick={() => onChangeDbType("rtdb")}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-sans font-semibold transition-all cursor-pointer ${
              dbType === "rtdb"
                ? "bg-teal-600 text-white shadow-sm"
                : "bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100"
            }`}
            style={dbType === "rtdb" ? { backgroundColor: "#0d9488" } : undefined}
            id="toggle_rtdb"
          >
            Realtime DB
          </button>
        </div>
      </div>

      {/* Network / Connection Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-sans">Project Target</span>
          <div className="flex items-center gap-1.5">
            <span className="relative flex h-2 w-2">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${metrics.connected ? "bg-emerald-400" : "bg-rose-400"}`}></span>
              <span className={`relative inline-flex rounded-full h-2 w-2 ${metrics.connected ? "bg-emerald-500" : "bg-rose-500"}`}></span>
            </span>
            <span className="text-[10px] text-slate-500 font-sans font-medium">
              {metrics.connected ? "Real-time Live" : "Offline / Pending"}
            </span>
          </div>
        </div>
        <div className="mt-2.5">
          <h4 className="text-xs font-bold font-mono text-slate-800 uppercase truncate" title={projectId}>
            {projectId}
          </h4>
          <p className="text-[10px] text-slate-500 font-mono mt-1.5 flex items-center gap-1">
            {metrics.connected ? <Wifi className="w-3.5 h-3.5 text-emerald-500" /> : <WifiOff className="w-3.5 h-3.5 text-rose-500" />}
            Response latency: {metrics.latencyMs === 0 ? "Pending" : `${metrics.latencyMs}ms`}
          </p>
        </div>
      </div>

      {/* Dynamic Data Content Stats */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-sans">
            {dbType === "firestore" ? "Schema Entities" : "Root Subtrees"}
          </span>
          <Layers className="w-4 h-4 text-slate-400" />
        </div>
        <div className="mt-2.5">
          <div className="flex items-baseline gap-1.5">
            <p className="text-2xl font-extrabold font-sans text-slate-800" id="collections_count_val">
              {collectionsCount}
            </p>
            <p className="text-[11px] text-slate-500 font-sans font-medium">
              {dbType === "firestore" ? "monitored collections" : "JSON root key sets"}
            </p>
          </div>
          <p className="text-[10px] text-slate-400 font-sans mt-0.5">
            Synchronized to active UI stream listeners
          </p>
        </div>
      </div>

      {/* CRUD Counter Operations Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between shadow-sm relative overflow-hidden group">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-sans">Session Operations</span>
          <Activity className="w-4 h-4 text-blue-500 animate-pulse" />
        </div>
        <div className="mt-2">
          <div className="grid grid-cols-3 gap-1 divide-x divide-slate-100 text-center">
            <div>
              <p className="text-sm font-bold font-mono text-emerald-600">{metrics.totalWrites}</p>
              <p className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">Writes</p>
            </div>
            <div>
              <p className="text-sm font-bold font-mono text-blue-600">{metrics.totalReads}</p>
              <p className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">Reads</p>
            </div>
            <div>
              <p className="text-sm font-bold font-mono text-rose-600">{metrics.totalDeletes}</p>
              <p className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">Deletes</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
