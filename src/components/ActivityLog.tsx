import React, { useState, useEffect } from "react";
import { LogEntry, FirebaseConfig } from "../types";
import { 
  Terminal, 
  RefreshCw, 
  Trash2, 
  Database, 
  AlertTriangle, 
  Users, 
  Calendar, 
  DollarSign, 
  Clock, 
  FileText, 
  CheckCircle2, 
  Sparkles, 
  TrendingUp,
  BrainCircuit,
  Search
} from "lucide-react";
import { collection, onSnapshot, query, addDoc, setDoc, doc, limit } from "firebase/firestore";
import { db } from "../firebase";

interface ActivityLogProps {
  logs: LogEntry[];
  onClearLogs: () => void;
  config?: FirebaseConfig;
}

interface HumanActivity {
  id: string;
  timestamp: Date;
  actorName: string;
  actorId: string;
  actionText: string;
  details: string;
  statusText?: string;
  statusColor?: "emerald" | "amber" | "rose" | "blue" | "slate";
  iconType: string;
  collection: string;
  docId: string;
}

export const ActivityLog: React.FC<ActivityLogProps> = ({ logs, onClearLogs, config }) => {
  const [activeTab, setActiveTab] = useState<"human" | "technical">("human");
  const [filterType, setFilterType] = useState<string>("all");
  const [activities, setActivities] = useState<HumanActivity[]>([]);
  const [isLoadingActivities, setIsLoadingActivities] = useState<boolean>(true);
  const [isSeeding, setIsSeeding] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Relative clock calculation
  const formatTimeAgo = (date: Date) => {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (diffMs < 0) return "Just now";
    
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return "Yesterday";
    return date.toLocaleDateString(undefined, { 
      month: "short", 
      day: "numeric", 
      hour: "2-digit", 
      minute: "2-digit" 
    });
  };

  // Automated snapshot listeners for all major SafiHub transactional paths
  useEffect(() => {
    if (!db) {
      setIsLoadingActivities(false);
      return;
    }
    
    setIsLoadingActivities(true);
    const collectionsToMonitor = [
      "users",
      "leave_requests",
      "salary_advance_requests",
      "overtime_clock_records",
      "documents",
      "tasks",
    ];

    const unsubscribes: (() => void)[] = [];
    const localData: Record<string, any[]> = {};
    let pendingCollections = collectionsToMonitor.length;

    const checkFinished = () => {
      pendingCollections -= 1;
      if (pendingCollections <= 0) {
        setIsLoadingActivities(false);
      }
    };

    collectionsToMonitor.forEach((colName) => {
      try {
        const q = query(collection(db, colName));
        const unsub = onSnapshot(
          q, 
          (snapshot) => {
            localData[colName] = snapshot.docs.map((docItem) => ({
              id: docItem.id,
              ...docItem.data()
            }));
            rebuildActivitiesFeed(localData);
            if (pendingCollections > 0) checkFinished();
          }, 
          (err) => {
            console.warn(`Observer skipped collection [/${colName}]:`, err.message);
            localData[colName] = [];
            rebuildActivitiesFeed(localData);
            if (pendingCollections > 0) checkFinished();
          }
        );
        unsubscribes.push(unsub);
      } catch (err) {
        console.error(`Snapshot failed on: ${colName}`, err);
        if (pendingCollections > 0) checkFinished();
      }
    });

    return () => {
      unsubscribes.forEach((unsub) => unsub());
    };
  }, [db, config]);

  const rebuildActivitiesFeed = (data: Record<string, any[]>) => {
    const feed: HumanActivity[] = [];
    const nameMap: Record<string, string> = {};

    // Build cached usernames/profile mapping
    if (data["users"]) {
      data["users"].forEach((u) => {
        if (u.id) {
          nameMap[u.id] = u.name || u.email || u.id;
        }
      });
    }

    const resolveName = (id?: string) => {
      if (!id) return "Staff Member";
      return nameMap[id] || id;
    };

    const parseDateHelper = (val: any): Date => {
      if (!val) return new Date();
      if (typeof val === "string") return new Date(val);
      if (val.seconds) return new Date(val.seconds * 1000);
      return new Date(val);
    };

    Object.keys(data).forEach((colName) => {
      const items = data[colName] || [];
      items.forEach((item) => {
        const actorId = item.employeeId || item.ownerId || item.assignee || item.id || "";
        let actorName = resolveName(actorId);
        let actionText = "";
        let details = "";
        let statusText = item.status || item.role || "";
        let statusColor: "emerald" | "amber" | "rose" | "blue" | "slate" = "slate";
        let iconType = "📝";
        const date = parseDateHelper(item.createdAt || item.updatedAt || item.disbursementDate || item.startDate);

        // Map collection layouts into premium readable human actions
        if (colName === "users") {
          actorName = item.name || item.email || item.id;
          actionText = "registered a workspace security profile";
          details = `Assigned Clearance Role: ${String(item.role || 'employee').toUpperCase()} • Contact parameters: ${item.email || 'None'}`;
          statusText = item.status || "active";
          statusColor = (item.status === "active") ? "emerald" : "rose";
          iconType = "👤";
        } else if (colName === "leave_requests") {
          actionText = `submitted a ${item.leaveType || 'annual'} leave request`;
          details = `Reason: "${item.reason || 'No detailed reason specified'}" • Coverage requested: ${item.startDate || 'N/A'} to ${item.endDate || 'N/A'}`;
          statusText = item.status || "pending";
          statusColor = (item.status === "approved") ? "emerald" : (item.status === "rejected" ? "rose" : "amber");
          iconType = "🌴";
        } else if (colName === "salary_advance_requests") {
          actionText = "filed a formal salary advance proposal";
          const formattedCash = item.amount ? `KES ${Number(item.amount).toLocaleString()}` : "KES 0";
          details = `Disbursement request of ${formattedCash} • Intended justification: "${item.justification || 'Domestic or personal contingency expenses'}"`;
          statusText = item.status || "pending";
          statusColor = (item.status === "approved") ? "emerald" : (item.status === "rejected" ? "rose" : "amber");
          iconType = "💰";
        } else if (colName === "overtime_clock_records") {
          actionText = "clocked overtime workspace hours";
          details = `Worked: ${item.hours || 0} extra hours • Description: "${item.description || 'Additional department support coverage'}"`;
          statusText = item.status || "pending";
          statusColor = (item.status === "approved") ? "emerald" : (item.status === "rejected" ? "rose" : "amber");
          iconType = "⏱️";
        } else if (colName === "documents") {
          actionText = `uploaded a statutory workspace document`;
          details = `Payslip document title: "${item.title || 'Payslip file'}" • Type classification: ${String(item.type || 'standard').toUpperCase()}`;
          statusText = item.type || "payslip";
          statusColor = "blue";
          iconType = "📂";
        } else if (colName === "tasks") {
          actionText = "updated an itemized assignment task";
          details = `Subject: "${item.title}" • Assigned: ${resolveName(item.assignee)} • Objective description: "${item.description || 'N/A'}"`;
          statusText = item.status || "pending";
          statusColor = (item.status === "completed" || item.status === "approved" || item.status === "active") ? "emerald" : (item.status === "rejected" ? "rose" : "amber");
          iconType = "📝";
        }

        feed.push({
          id: `${colName}_${item.id}`,
          timestamp: date,
          actorName,
          actorId,
          actionText,
          details,
          statusText,
          statusColor,
          iconType,
          collection: colName,
          docId: item.id
        });
      });
    });

    // Order from latest timestamps descending
    feed.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    setActivities(feed);
  };

  // Autogenerate sample activity data to give instant, premium showcase flow!
  const handleSeedMockData = async () => {
    if (!db) return;
    setIsSeeding(true);
    try {
      // 1. Seed users
      const sampleUsers = [
        { id: "user_09", name: "Jane Adhiambo", email: "jane.adhiambo@safihub.io", role: "employee", status: "active", createdAt: new Date(Date.now() - 3600000 * 5).toISOString() },
        { id: "user_12", name: "Silas Mwangi", email: "silas.m@safihub.io", role: "employee", status: "active", createdAt: new Date(Date.now() - 3600000 * 12).toISOString() },
        { id: "user_45", name: "Esther Alouch", email: "esther.alouch@safihub.io", role: "manager", status: "active", createdAt: new Date(Date.now() - 3600000 * 24).toISOString() }
      ];
      for (const u of sampleUsers) {
        await setDoc(doc(db, "users", u.id), u);
      }

      // 2. Seed leave requests
      const leaveRef = collection(db, "leave_requests");
      const sampleLeaves = [
        { employeeId: "user_09", leaveType: "annual", startDate: "2026-07-01", endDate: "2026-07-14", status: "pending", reason: "Annual emergency family trip", createdAt: new Date(Date.now() - 3600000 * 2).toISOString() },
        { employeeId: "user_12", leaveType: "sick", startDate: "2026-06-18", endDate: "2026-06-20", status: "approved", reason: "Medical outpatient review", createdAt: new Date(Date.now() - 3600000 * 8).toISOString() }
      ];
      for (const l of sampleLeaves) {
        await addDoc(leaveRef, l);
      }

      // 3. Seed salary advances
      const advanceRef = collection(db, "salary_advance_requests");
      const sampleAdvances = [
        { employeeId: "user_09", amount: 28000, justification: "Emergency household appliance repair", status: "pending", createdAt: new Date(Date.now() - 3600000 * 1).toISOString() },
        { employeeId: "user_12", amount: 15000, justification: "Academic tuition installment", status: "approved", createdAt: new Date(Date.now() - 3600000 * 4).toISOString() }
      ];
      for (const a of sampleAdvances) {
        await addDoc(advanceRef, a);
      }

      // 4. Seed Overtime
      const overtimeRef = collection(db, "overtime_clock_records");
      const sampleOvertime = [
        { employeeId: "user_12", hours: 5.5, description: "Setting up automated backup sync processes", status: "pending", createdAt: new Date(Date.now() - 180000).toISOString() }
      ];
      for (const o of sampleOvertime) {
        await addDoc(overtimeRef, o);
      }

      // 5. Seed tasks
      const tasksRef = collection(db, "tasks");
      const sampleTasks = [
        { title: "KRA Tax Sync Audit", description: "Audit KRA monthly statutory remittances and check database compliance logs.", assignee: "user_09", priority: "high", status: "pending", createdAt: new Date(Date.now() - 3600000 * 3).toISOString() }
      ];
      for (const t of sampleTasks) {
        await addDoc(tasksRef, t);
      }

      console.log("Mock data inserted successfully.");
    } catch (err: any) {
      console.error("Seed execution failed:", err);
    } finally {
      setIsSeeding(false);
    }
  };

  // Client filtering
  const filteredTechLogs = logs.filter((log) => {
    if (filterType === "all") return true;
    if (filterType === "firestore") return log.dbType === "firestore";
    if (filterType === "rtdb") return log.dbType === "rtdb";
    if (filterType === "errors") return log.status === "error";
    return true;
  });

  const filteredActivities = activities.filter((act) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      act.actorName.toLowerCase().includes(q) ||
      act.actionText.toLowerCase().includes(q) ||
      act.details.toLowerCase().includes(q) ||
      act.collection.toLowerCase().includes(q)
    );
  });

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden" id="workspace_activities_hub">
      
      {/* Upper header with tabs */}
      <div className="bg-slate-50 border-b border-slate-100 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 select-none">
        
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 border border-blue-100 rounded-xl text-blue-600">
            <TrendingUp className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h3 className="font-sans font-extrabold text-sm text-slate-800">
              SafiHub Real-Time Team Activities
            </h3>
            <p className="text-[11px] text-slate-500 font-sans mt-0.5 font-medium">
              Chrono-timeline displaying every team member's requests and audits one after another
            </p>
          </div>
        </div>

        {/* View Mode Select Tray */}
        <div className="flex bg-slate-200/60 p-1 rounded-xl border border-slate-250 gap-1 text-[11px] font-sans font-bold">
          <button
            onClick={() => setActiveTab("human")}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
              activeTab === "human"
                ? "bg-white text-blue-800 shadow-sm"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            👥 Team Activity Storyline
          </button>
          <button
            onClick={() => setActiveTab("technical")}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
              activeTab === "technical"
                ? "bg-white text-slate-800 shadow-sm font-bold"
                : "text-slate-500 hover:text-slate-850"
            }`}
            id="open_technical_logger_btn"
          >
            🔬 Tech Telemetry Logs
          </button>
        </div>

      </div>

      {/* Main Subcomponent view viewport */}
      <div className="p-5">
        
        {activeTab === "human" ? (
          <div className="space-y-4 animate-fade-in">
            
            {/* Action control bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-150 select-none">
              
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Filter storyline by name or task keyword..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9.5 pr-3 py-1.5 bg-white border border-slate-220 rounded-xl text-xs font-sans placeholder-slate-400 focus:outline-none focus:border-blue-400"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleSeedMockData}
                  disabled={isSeeding}
                  className="p-1.5 px-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold font-sans text-[10px] uppercase tracking-wider rounded-xl shadow-sm transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {isSeeding ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  )}
                  Seed Demo Team Activities
                </button>
              </div>
            </div>

            {/* List Stream */}
            {isLoadingActivities ? (
              <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-2 font-sans select-none border border-slate-150 border-dashed rounded-2xl bg-slate-25/20">
                <RefreshCw className="w-6 h-6 text-blue-500 animate-spin" />
                <p className="text-xs font-bold text-slate-700 mt-1">Downloading team storyline entries...</p>
                <p className="text-[10px] text-slate-400">Authenticating listener channels directly</p>
              </div>
            ) : filteredActivities.length === 0 ? (
              <div className="py-16 text-center text-slate-400 flex flex-col items-center justify-center gap-4 max-w-md mx-auto select-none border border-slate-150 border-dashed rounded-2xl bg-slate-30/10">
                <div className="p-3 bg-blue-50 text-blue-500 border border-blue-100 rounded-full">
                  <Users className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-bold text-slate-800">Timeline Empty</p>
                  <p className="text-[11px] text-slate-400 leading-relaxed px-5">
                    No actual team submission records found matching your filters. Click <strong>"Seed Demo Team Activities"</strong> above to instantly populate beautiful activities, or request leave/advances in the collection grids.
                  </p>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm max-h-[500px]" id="live_activity_sequence">
                <table className="min-w-full divide-y divide-slate-200 text-left font-sans text-xs">
                  <thead className="bg-slate-50 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider sticky top-0 z-10 select-none">
                    <tr>
                      <th className="px-5 py-3.5 bg-slate-50">Staff Member</th>
                      <th className="px-5 py-3.5 bg-slate-50">Collection Source</th>
                      <th className="px-5 py-3.5 bg-slate-50">Activity Log & Details</th>
                      <th className="px-5 py-3.5 bg-slate-50">Occurred</th>
                      <th className="px-5 py-3.5 bg-slate-50 text-right">Status State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredActivities.map((act) => (
                      <tr key={act.id} className="hover:bg-slate-50/50 transition-colors group">
                        {/* 1. Staff Member */}
                        <td className="px-5 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-150 flex items-center justify-center text-lg select-none shrink-0 group-hover:scale-105 transition-transform">
                              {act.iconType}
                            </div>
                            <div className="min-w-0">
                              <span className="font-extrabold text-slate-800 hover:text-blue-600 block truncate cursor-pointer select-all">
                                {act.actorName}
                              </span>
                              <span className="text-[9.5px] text-slate-400 font-mono block">
                                ID: {act.actorId.substring(0, 10)}...
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* 2. Collection Source */}
                        <td className="px-5 py-4 whitespace-nowrap">
                          <div className="space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded bg-blue-50/85 text-blue-700 border border-blue-100 text-[9px] font-extrabold font-mono uppercase">
                              /{act.collection}
                            </span>
                            <p className="text-[10px] text-slate-500 font-sans font-medium line-clamp-1 max-w-[150px]" title={act.actionText}>
                              {act.actionText}
                            </p>
                          </div>
                        </td>

                        {/* 3. Activity Log & Details */}
                        <td className="px-5 py-4">
                          <div className="max-w-[320px] lg:max-w-[450px]">
                            <p className="text-slate-700 font-medium leading-relaxed font-sans select-text hover:text-slate-900 transition-colors">
                              {act.details}
                            </p>
                            <span className="text-[8.5px] text-zinc-400 font-mono mt-1 block select-all">
                              Doc Key: {act.docId}
                            </span>
                          </div>
                        </td>

                        {/* 4. Occurred (Date) */}
                        <td className="px-5 py-4 whitespace-nowrap">
                          <div className="font-sans">
                            <span className="text-slate-600 font-bold block">
                              {formatTimeAgo(act.timestamp)}
                            </span>
                            <span className="text-[9.5px] text-slate-400 block mt-0.5">
                              {act.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </td>

                        {/* 5. Status State */}
                        <td className="px-5 py-4 whitespace-nowrap text-right">
                          {act.statusText ? (
                            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider select-none ${
                              act.statusColor === "emerald" ? "bg-emerald-50 text-emerald-700 border border-emerald-100" :
                              act.statusColor === "amber" ? "bg-amber-50 text-amber-700 border border-amber-100" :
                              act.statusColor === "rose" ? "bg-rose-50 text-rose-700 border border-rose-100" :
                              act.statusColor === "blue" ? "bg-blue-50 text-blue-700 border border-blue-100" :
                              "bg-slate-100 text-slate-650 border border-slate-200"
                            }`}>
                              {act.statusText}
                            </span>
                          ) : (
                            <span className="text-slate-350 font-sans italic">None</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </div>
        ) : (
          <div className="space-y-4 animate-fade-in">
            {/* Native Technical Packet Stream */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-150 select-none">
              <div className="flex items-center gap-1.5 text-xs text-slate-600 font-sans font-bold">
                <Terminal className="w-4 h-4 text-blue-600" />
                <span>Underlying Firebase Transactions Auditor</span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex bg-slate-205 p-0.5 border border-slate-220 rounded-lg text-[10px] font-sans font-semibold">
                  {(["all", "firestore", "rtdb", "errors"] as const).map((opt) => (
                    <button
                      key={opt}
                      onClick={() => setFilterType(opt)}
                      className={`px-2 py-1 rounded capitalize cursor-pointer transition-all ${
                        filterType === opt ? "bg-white text-slate-800 shadow-sm font-bold" : "text-slate-400 hover:text-slate-700"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>

                <button
                  onClick={onClearLogs}
                  className="p-1 px-2.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 text-[10px] font-sans font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Ledger
                </button>
              </div>
            </div>

            <div className="max-h-[350px] overflow-y-auto pr-1 space-y-2 font-mono text-[10.5px]" id="logs_stream">
              {filteredTechLogs.length === 0 ? (
                <div className="py-12 text-center text-slate-400 flex flex-col items-center justify-center gap-1.5 font-sans">
                  <RefreshCw className="w-5 h-5 text-slate-300 animate-spin" />
                  <p className="text-xs font-semibold">Awaiting database read/write transaction events...</p>
                </div>
              ) : (
                filteredTechLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`p-3 rounded-xl border flex items-start gap-2.5 transition-all select-text ${
                      log.status === "error"
                        ? "bg-rose-50 border-rose-150 text-rose-800"
                        : "bg-slate-50/50 border-slate-100 text-slate-600"
                    }`}
                  >
                    <div className="shrink-0 mt-0.5">
                      {log.status === "error" ? (
                        <AlertTriangle className="w-4 h-4 text-rose-500" />
                      ) : (
                        <Database className="w-4 h-4 text-blue-500" />
                      )}
                    </div>

                    <div className="flex-1 space-y-1 select-text">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className={`font-bold uppercase tracking-wider text-[9px] px-1 rounded ${
                          log.status === "error" 
                            ? "bg-rose-100 text-rose-700" 
                            : "bg-blue-100 text-blue-700"
                        }`}>
                          {log.operation}
                        </span>
                        <span className="text-slate-400 font-mono text-[9px] font-medium">
                          {log.timestamp.toLocaleTimeString()}
                        </span>
                      </div>

                      <p className="font-bold text-slate-700 truncate select-all">{log.path}</p>
                      <p className="opacity-95 leading-relaxed font-sans mt-0.5 text-xs">{log.details}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

          </div>
        )}

      </div>
    </div>
  );
};
