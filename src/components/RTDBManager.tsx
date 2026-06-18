import React, { useState, useEffect } from "react";
import { rtdb } from "../firebase";
import { ref, onValue, set, remove, push } from "firebase/database";
import { LogEntry } from "../types";
import { 
  Network, Plus, Trash2, Edit2, ChevronRight, ChevronDown, Check, X, AlertCircle, FileCode, FolderKanban, RefreshCw
} from "lucide-react";

interface RTDBManagerProps {
  onLog: (log: Omit<LogEntry, "id" | "timestamp">) => void;
}

export const RTDBManager: React.FC<RTDBManagerProps> = ({ onLog }) => {
  const [dbData, setDbData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState<string | null>(null);
  
  // Create / Edit variables
  const [newPath, setNewPath] = useState("");
  const [newVal, setNewVal] = useState("");
  const [newValType, setNewValType] = useState<"string" | "number" | "boolean" | "json">("string");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [isHumanReadableRTDB, setIsHumanReadableRTDB] = useState<boolean>(true);

  // Expanded nodes tracker for the visual schema tree
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    "/": true,
  });

  // Track key pulse alerts
  const [pulsingKeys, setPulsingKeys] = useState<Record<string, boolean>>({});

  // Realtime subscription listener
  useEffect(() => {
    if (!rtdb) {
      setLoading(false);
      setErrorText("Realtime Database reference is uninitialized. Configure valid database credentials.");
      return;
    }

    setLoading(true);
    setStatusMsg(null);
    const dbRef = ref(rtdb, "/");

    const unsubscribe = onValue(
      dbRef,
      (snapshot) => {
        const val = snapshot.val();
        setDbData(val);
        setLoading(false);
        setErrorText(null);
        onLog({
          dbType: "rtdb",
          operation: "read",
          path: "/",
          status: "success",
          details: `Synced live RTDB tree. Root keys count: ${val ? Object.keys(val).length : 0}`,
        });

        // Trigger flash effect for responsive updates
        const randId = `pulse_${Date.now()}`;
        setPulsingKeys((prev) => ({ ...prev, [randId]: true }));
        setTimeout(() => {
          setPulsingKeys((prev) => {
            const copy = { ...prev };
            delete copy[randId];
            return copy;
          });
        }, 1200);
      },
      (err) => {
        setLoading(false);
        setErrorText(err.message);
        onLog({
          dbType: "rtdb",
          operation: "read",
          path: "/",
          status: "error",
          details: `RTDB stream failure: ${err.message}`,
        });
      }
    );

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleTrigger = (e: Event) => {
      const customEvent = e as CustomEvent<{ format: "csv" | "json" }>;
      if (!dbData) {
        alert("No Realtime Database records loaded to export.");
        return;
      }
      
      const isJson = customEvent.detail && customEvent.detail.format === "json";
      if (isJson) {
        const blob = new Blob([JSON.stringify(dbData, null, 2)], { type: "application/json;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.setAttribute("href", url);
        link.setAttribute("download", `safihub_rtdb_export_${new Date().toISOString().split('T')[0]}.json`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        try {
          const csvRows: string[] = [];
          if (typeof dbData === "object" && dbData !== null) {
            const keys = Object.keys(dbData);
            const headers = ["Path/Key", "Type", "Value"];
            csvRows.push(headers.join(","));
            
            keys.forEach(key => {
              const val = dbData[key];
              const typeStr = typeof val;
              const valStr = typeStr === "object" ? JSON.stringify(val) : String(val);
              csvRows.push(`"${key.replace(/"/g, '""')}"` + "," + `"${typeStr}"` + "," + `"${valStr.replace(/"/g, '""')}"`);
            });
          } else {
            csvRows.push("Value");
            csvRows.push(`"${String(dbData).replace(/"/g, '""')}"`);
          }
          
          const blob = new Blob([csvRows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.setAttribute("href", url);
          link.setAttribute("download", `safihub_rtdb_export_${new Date().toISOString().split('T')[0]}.csv`);
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        } catch (err: any) {
          alert(`Failed to convert hierarchical tree to CSV: ${err.message}. Try exporting as JSON.`);
        }
      }
    };
    window.addEventListener("safihub-export-trigger", handleTrigger);
    return () => window.removeEventListener("safihub-export-trigger", handleTrigger);
  }, [dbData]);

  const handleToggleNode = (path: string) => {
    setExpandedNodes((prev) => ({
      ...prev,
      [path]: !prev[path],
    }));
  };

  // Set / edit values inside nodes
  const handleWriteRTDBValue = async (targetPath: string, rawVal: string, type: string) => {
    setStatusMsg(null);
    const cleanPath = targetPath.trim().replace(/^\/+/g, "");
    const nodeRef = ref(rtdb, cleanPath ? `/${cleanPath}` : "/");

    let finalVal: any = rawVal;
    if (type === "number") finalVal = Number(rawVal) || 0;
    else if (type === "boolean") finalVal = rawVal.toLowerCase() === "true";
    else if (type === "json") {
      try {
        finalVal = JSON.parse(rawVal);
      } catch (e) {
        setStatusMsg({ type: "error", msg: "Invalid JSON format entered for payload." });
        return;
      }
    }

    try {
      await set(nodeRef, finalVal);
      setStatusMsg({ type: "success", msg: `Value successfully written to path '/${cleanPath}'` });
      onLog({
        dbType: "rtdb",
        operation: "update",
        path: `/${cleanPath}`,
        status: "success",
        details: `Updated payload to type [${type}] successfully.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "error", msg: `Write Blocked: ${err.message}` });
      onLog({
        dbType: "rtdb",
        operation: "update",
        path: `/${cleanPath}`,
        status: "error",
        details: err.message,
      });
    }
  };

  // Push values
  const handlePushRTDBValue = async (targetParentPath: string, rawVal: string, type: string) => {
    setStatusMsg(null);
    const cleanPath = targetParentPath.trim().replace(/^\/+/g, "");
    const parentRef = ref(rtdb, cleanPath ? `/${cleanPath}` : "/");

    let finalVal: any = rawVal;
    if (type === "number") finalVal = Number(rawVal) || 0;
    else if (type === "boolean") finalVal = rawVal.toLowerCase() === "true";
    else if (type === "json") {
      try {
        finalVal = JSON.parse(rawVal);
      } catch (e) {
        setStatusMsg({ type: "error", msg: "Invalid JSON format entered." });
        return;
      }
    }

    try {
      const newRef = push(parentRef);
      await set(newRef, finalVal);
      setStatusMsg({ type: "success", msg: `Pushed item to path '/${cleanPath}/${newRef.key}'` });
      onLog({
        dbType: "rtdb",
        operation: "create",
        path: `/${cleanPath}/${newRef.key}`,
        status: "success",
        details: `Push generated child item successfully.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "error", msg: `Push Blocked: ${err.message}` });
    }
  };

  // Delete node subtree
  const handleDeleteRTDBNode = async (targetPath: string) => {
    if (!confirm(`Are you sure you want to delete node path "${targetPath}" from Realtime Database?`)) return;
    setStatusMsg(null);
    const cleanPath = targetPath.trim().replace(/^\/+/g, "");
    const nodeRef = ref(rtdb, `/${cleanPath}`);

    try {
      await remove(nodeRef);
      setStatusMsg({ type: "success", msg: `Deleted node '/${cleanPath}'` });
      onLog({
        dbType: "rtdb",
        operation: "delete",
        path: `/${cleanPath}`,
        status: "success",
        details: `Successfully removed node path.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "error", msg: `Delete Blocked: ${err.message}` });
      onLog({
        dbType: "rtdb",
        operation: "delete",
        path: `/${cleanPath}`,
        status: "error",
        details: err.message,
      });
    }
  };

  // Setup seed mocks
  const handleSeedMockData = async () => {
    try {
      const dbRef = ref(rtdb, "/");
      const seedPayload = {
        meta: {
          app_name: "SafiHub",
          version: "1.2.0",
          status: "healthy",
          last_cron_run: new Date().toISOString()
        },
        presence: {
          uid_101: { status: "online", device: "Desktop", last_pulse: Date.now() },
          uid_102: { status: "offline", device: "iOS", last_pulse: Date.now() - 360000 }
        },
        live_sessions: {
          session_300: {
            host: "Safi Support User",
            room_limit: 12,
            active_participants: 3,
            tags: ["general", "onboarding"]
          }
        },
        stats: {
          total_users: 1240,
          api_hits: 28450,
          active_streams: 4
        }
      };
      await set(dbRef, seedPayload);
      setStatusMsg({ type: "success", msg: "RTDB seed payload generated successfully!" });
    } catch (err: any) {
      setStatusMsg({ type: "error", msg: `Seed failed: ${err.message}. Check Database Rules.` });
    }
  };

  // Recursive Tree renderer for interactive JSON views
  const renderJsonNode = (currentVal: any, currentPath: string, keyName: string, depth: number) => {
    const isObject = currentVal !== null && typeof currentVal === "object";
    const nodeExpanded = expandedNodes[currentPath] || false;
    
    if (isObject) {
      const keys = Object.keys(currentVal);
      return (
        <div key={currentPath} className="pl-4 border-l border-slate-100 mt-1 select-text">
          <div className="flex items-center justify-between py-1 hover:bg-slate-50 px-2 rounded-lg group">
            <div 
              className="flex items-center gap-1.5 cursor-pointer flex-1 overflow-hidden" 
              onClick={() => handleToggleNode(currentPath)}
            >
              {nodeExpanded ? (
                <ChevronDown className="w-3.5 h-3.5 text-teal-600 font-bold" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-teal-600 font-bold" />
              )}
              <FolderKanban className="w-4 h-4 text-slate-450 shrink-0" />
              <span className="text-xs font-mono font-bold text-slate-700">{keyName}</span>
              <span className="text-[10px] text-slate-400 font-mono">({keys.length} keys)</span>
            </div>
            
            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0">
              <button
                onClick={() => {
                  setNewPath(`${currentPath}/`);
                  setStatusMsg({ type: "success", msg: `Selected path focus: ${currentPath}` });
                }}
                className="p-1 text-[10px] text-teal-600 hover:text-teal-700 hover:bg-teal-50 rounded-md transition-colors flex items-center gap-1 cursor-pointer font-bold font-sans"
                title="Focus this path"
              >
                <Plus className="w-3.5 h-3.5" /> Fast Focus
              </button>
              {currentPath !== "/" && (
                <button
                  onClick={() => handleDeleteRTDBNode(currentPath)}
                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-slate-100 rounded-md transition-all cursor-pointer"
                  title="Remove Node Subtree"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {nodeExpanded && (
            <div className="space-y-1">
              {keys.map((k) => renderJsonNode(currentVal[k], `${currentPath}/${k}`, k, depth + 1))}
            </div>
          )}
        </div>
      );
    } else {
      // Leaf Node (primitive value)
      const valueType = typeof currentVal;
      return (
        <div 
          key={currentPath} 
          className="pl-4 border-l border-slate-100 py-1 flex items-center justify-between hover:bg-slate-50 px-2 rounded-lg group mt-1 select-text"
        >
          <div className="flex items-start gap-1.5 flex-1 min-w-0 pr-2">
            <FileCode className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div className="min-w-0 select-text">
              <span className="text-xs font-mono font-bold text-slate-700">{keyName}</span>
              <span className="text-[9px] font-mono px-1 bg-slate-100 text-slate-500 rounded mx-1.5 font-bold uppercase">
                {valueType}
              </span>
              <span className="text-xs font-mono text-teal-700 break-all leading-normal select-all font-medium">
                {String(currentVal)}
              </span>
            </div>
          </div>

          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 shrink-0">
            <button
              onClick={() => {
                setNewPath(currentPath);
                setNewVal(String(currentVal));
                setNewValType(valueType as any);
                setStatusMsg({ type: "success", msg: `Editing value at path: ${currentPath}` });
              }}
              className="p-1 text-slate-400 hover:text-teal-600 hover:bg-slate-150 rounded-md transition-colors cursor-pointer"
              title="Edit value"
            >
              <Edit2 className="w-3 h-3" />
            </button>
            <button
              onClick={() => handleDeleteRTDBNode(currentPath)}
              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-slate-150 rounded-md transition-colors cursor-pointer"
              title="Delete node key"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }
  };

  const isTreePulseActive = Object.keys(pulsingKeys).length > 0;

  const getValueByPath = (obj: any, pathStr: string) => {
    if (!obj) return null;
    const parts = pathStr.split("/").filter((p) => p !== "");
    let current = obj;
    for (const part of parts) {
      if (current && typeof current === "object" && part in current) {
        current = current[part];
      } else {
        return null;
      }
    }
    return current;
  };

  const focusedValue = getValueByPath(dbData, newPath);
  const isFocusedObj = focusedValue !== null && typeof focusedValue === "object";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" id="rtdb_layout">
      {/* Visual JSON schema Tree columns */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl h-[520px] flex flex-col overflow-hidden relative shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
          <div>
            <h3 className="font-sans font-bold text-sm text-slate-800 flex items-center gap-2">
              <span>Realtime JSON Tree View</span>
              {isTreePulseActive && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-mono border border-emerald-150 font-bold animate-pulse">
                  <RefreshCw className="w-2.5 h-2.5 animate-spin" /> LIVE UPDATE RECEIVING
                </span>
              )}
            </h3>
            <p className="text-[10px] text-slate-500 font-sans mt-0.5">Hierarchical sync paths (Realtime Database WS)</p>
          </div>
          
          <button
            onClick={handleSeedMockData}
            className="px-2.5 py-1.5 text-teal-700 hover:text-white font-sans text-xs font-semibold border border-teal-200 hover:border-teal-500 rounded-lg bg-teal-50/50 hover:bg-teal-600 transition-colors cursor-pointer shadow-sm"
            id="seed_rtdb_trigger"
          >
            Seed Sample Data
          </button>
        </div>

        {errorText && (
          <div className="p-3.5 bg-rose-50 border-b border-rose-150 text-rose-800 text-[11px] font-sans flex items-start gap-1.5 select-text">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <p className="font-bold">Security rules block / Database offline</p>
              <p className="leading-snug mt-0.5">{errorText}. Make sure your Realtime Database rules allow read access.</p>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 py-3 select-text" id="rtdb_tree_container">
          {loading ? (
            <div className="h-full flex flex-col justify-center items-center text-center text-slate-500 gap-2">
              <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
              <p className="text-xs font-sans">Connecting to live socket stream...</p>
            </div>
          ) : !dbData ? (
            <div className="h-full flex flex-col justify-center items-center text-center text-slate-450 p-6 gap-2">
              <Network className="w-10 h-10 text-slate-300" />
              <div>
                <p className="text-xs font-sans font-bold text-slate-600">Database tree is empty</p>
                <p className="text-[10px] text-slate-400 max-w-[280px] mt-0.5">
                  Ready to stream. Click "Seed Sample Data" or use the console modifier below to load JSON.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              {renderJsonNode(dbData, "/", "/", 0)}
            </div>
          )}
        </div>
      </div>

      {/* Write / Edit Node Control Console */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl h-[520px] flex flex-col justify-between overflow-hidden shadow-sm">
        <div>
          <div className="px-5 py-3.5 border-b border-slate-100 shrink-0 bg-slate-50/50">
            <h3 className="font-sans font-bold text-sm text-slate-800 flex items-center gap-1.5">
              <span>Write & Push Editor Console</span>
            </h3>
            <p className="text-[10px] text-slate-500 font-sans mt-0.5">Add, modify, and expand paths in real time</p>
          </div>

          {/* Feedback logs */}
          {statusMsg && (
            <div
              className={`m-5 p-3 border rounded-lg text-[11px] font-sans flex items-start gap-2 ${
                statusMsg.type === "success"
                  ? "bg-emerald-50 border-emerald-150 text-emerald-800"
                  : "bg-rose-50 border-rose-150 text-rose-800"
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-bold">{statusMsg.type === "success" ? "Success: " : "Warning: "}</span>
                <span className="leading-snug">{statusMsg.msg}</span>
              </div>
              <button onClick={() => setStatusMsg(null)} className="text-slate-400 hover:text-slate-600 shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="p-5 space-y-4 font-sans text-slate-755 select-text flex-1 overflow-y-auto max-h-[380px] scrollbar-thin">
            {/* Target Path fields */}
            <div className="space-y-1 select-text">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                Target Node Path (starts from root /)
              </label>
              <div className="flex gap-1.5">
                <span className="px-3 bg-slate-105 border border-slate-205 text-teal-700 text-xs font-mono rounded-lg flex items-center font-bold">
                  /
                </span>
                <input
                  type="text"
                  placeholder="e.g. meta/status or presence/uid_101"
                  value={newPath}
                  onChange={(e) => setNewPath(e.target.value)}
                  className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-teal-500 font-bold"
                  id="target_rtdb_path_input"
                />
              </div>
              <p className="text-[9px] text-slate-400 leading-normal">
                Format: Separate hierarchy elements with slashes. Click any node in the tree to focus its path.
              </p>
            </div>

            {/* Human-Readable Mode Toggle */}
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 pb-1">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider font-sans">
                Inspector Mode
              </span>
              <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] font-sans font-semibold select-none">
                <button
                  type="button"
                  onClick={() => setIsHumanReadableRTDB(true)}
                  className={`px-2 py-1 rounded transition-all cursor-pointer flex items-center gap-1 ${
                    isHumanReadableRTDB 
                      ? "bg-white text-teal-700 shadow-sm border border-slate-200/50 font-extrabold" 
                      : "text-slate-450 hover:text-slate-700"
                  }`}
                >
                  👥 Human Table
                </button>
                <button
                  type="button"
                  onClick={() => setIsHumanReadableRTDB(false)}
                  className={`px-2 py-1 rounded transition-all cursor-pointer flex items-center gap-1 ${
                    !isHumanReadableRTDB 
                      ? "bg-white text-slate-800 shadow-sm border border-slate-200/50 font-extrabold" 
                      : "text-slate-450 hover:text-slate-705"
                  }`}
                >
                  🧬 Raw Payload
                </button>
              </div>
            </div>

            {isHumanReadableRTDB && isFocusedObj ? (
              /* Beautiful active card-list list of sub-properties for non-technical users */
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-teal-600 uppercase tracking-wide">
                    Parameters Card-List ({Object.keys(focusedValue).length} fields)
                  </span>
                  <span className="text-[9px] text-slate-400 font-mono">/{newPath || "root"}</span>
                </div>

                <div className="space-y-2.5">
                  {Object.keys(focusedValue).map((subKey) => {
                    const subVal = focusedValue[subKey];
                    const subType = typeof subVal;
                    const isSubObj = subVal !== null && subType === "object";

                    return (
                      <div key={subKey} className="p-3 bg-white border border-slate-200 rounded-2xl space-y-2 shadow-sm hover:border-teal-200 transition-all select-all">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                          <span className="font-mono text-xs font-bold text-slate-800">
                            {subKey}
                          </span>
                          <span className="text-[8px] font-mono font-bold bg-teal-50 text-teal-700 px-1.5 py-0.5 rounded uppercase font-sans">
                            {subType}
                          </span>
                        </div>

                        {isSubObj ? (
                          <div className="text-[10px] font-mono text-slate-500 bg-slate-50 p-2 rounded-xl border border-slate-150 truncate">
                            {JSON.stringify(subVal)}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <input
                              type={subType === "number" ? "number" : "text"}
                              defaultValue={String(subVal)}
                              onBlur={(e) => {
                                const resolvedLeafPath = newPath 
                                  ? `${newPath.trim().replace(/^\/+|\/+$/g, "")}/${subKey}`
                                  : subKey;
                                handleWriteRTDBValue(resolvedLeafPath, e.target.value, subType);
                              }}
                              className="w-full px-3 py-1.5 bg-slate-50/50 hover:bg-white focus:bg-white outline-none border border-slate-200 text-xs rounded-xl font-mono text-teal-900 font-bold"
                              placeholder="Empty value"
                            />
                            <p className="text-[9px] text-slate-400 italic font-sans pl-1">Autosaved on blur</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Fallback traditional Raw schema code blocks */
              <div className="space-y-4">
                {/* Type selector */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                    Value Data Type
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(["string", "number", "boolean", "json"] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setNewValType(type)}
                        className={`py-1 rounded text-[11px] uppercase border transition-all cursor-pointer font-bold ${
                          newValType === type
                            ? "bg-teal-50 border-teal-200 text-teal-700 font-bold"
                            : "bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700"
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Value payload editor */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                    Value Payload
                  </label>
                  {newValType === "json" ? (
                    <textarea
                      value={newVal}
                      onChange={(e) => setNewVal(e.target.value)}
                      placeholder='{\n  "status": "online",\n  "active": true\n}'
                      rows={4}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 text-teal-800 text-xs rounded-lg font-mono focus:outline-none focus:border-teal-500 leading-normal"
                      id="target_rtdb_val_json"
                    />
                  ) : newValType === "boolean" ? (
                    <select
                      value={newVal}
                      onChange={(e) => setNewVal(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-850 text-xs rounded-lg focus:outline-none focus:border-teal-500 font-sans"
                      id="target_rtdb_val_bool"
                    >
                      <option value="">-- Choose Option --</option>
                      <option value="true">True</option>
                      <option value="false">False</option>
                    </select>
                  ) : (
                    <input
                      type={newValType === "number" ? "number" : "text"}
                      placeholder={newValType === "number" ? "e.g. 100" : "Enter literal value"}
                      value={newVal}
                      onChange={(e) => setNewVal(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none focus:border-teal-500"
                      id="target_rtdb_val_text"
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Action button panel */}
        <div className="p-4 bg-slate-50/80 border-t border-slate-100 grid grid-cols-2 gap-3 shrink-0">
          <button
            onClick={() => handleWriteRTDBValue(newPath, newVal, newValType)}
            className="py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-sans font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
            id="write_val_rtdb_btn"
          >
            <Check className="w-4 h-4" />
            Set Values (set)
          </button>
          
          <button
            onClick={() => handlePushRTDBValue(newPath, newVal, newValType)}
            className="py-2 border border-teal-200 bg-white hover:bg-teal-50 text-teal-700 rounded-lg text-xs font-sans font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-sm"
            id="push_val_rtdb_btn"
          >
            <Plus className="w-4 h-4" />
            Push Children (push)
          </button>
        </div>
      </div>
    </div>
  );
};
