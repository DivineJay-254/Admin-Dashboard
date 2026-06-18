import React, { useState, useEffect } from "react";
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  deleteDoc, 
  updateDoc, 
  query, 
  where, 
  orderBy, 
  limit, 
  Query, 
  DocumentData,
  WhereFilterOp
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { LogEntry } from "../types";
import { 
  Plus, Trash2, Edit2, ChevronRight, Layers, FileText, Check, AlertCircle, X, ArrowUpDown, Filter, Terminal, Copy,
  Search, Eye, Shield, Calendar, Clock, Sparkles, CheckCircle2, XCircle, User, DollarSign, Briefcase, RefreshCw, Send, AlertTriangle, ShieldAlert, Lock, Info,
  Download, FileSpreadsheet, ChevronDown
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface FirestoreManagerProps {
  onLog: (log: Omit<LogEntry, "id" | "timestamp">) => void;
}

export const FirestoreManager: React.FC<FirestoreManagerProps> = ({ onLog }) => {
  // We enrich collections to list all business schema assets defined in firestore.rules
  const [collections, setCollections] = useState<string[]>(() => {
    const saved = localStorage.getItem("safihub_firestore_collections_v3");
    if (saved) return JSON.parse(saved);
    return [
      "tasks",
      "users",
      "contracts",
      "leave_requests",
      "salary_advance_requests",
      "salary_advance_repayments",
      "overtime_clock_records",
      "documents",
      "notifications",
      "settings"
    ];
  });

  const [newCollectionName, setNewCollectionName] = useState("");
  const [selectedCollection, setSelectedCollection] = useState<string>("tasks");
  const [documents, setDocuments] = useState<Array<{ id: string; data: DocumentData }>>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  // Dynamic metrics state for document metadata logs
  const [collectionStats, setCollectionStats] = useState<Record<string, {
    count: number;
    avgSize: number;       // average estimate in Bytes
    lastModified: number;  // epoch timestamp
  }>>(() => {
    const now = Date.now();
    return {
      tasks: { count: 6, avgSize: 284, lastModified: now - 7200000 },
      users: { count: 8, avgSize: 322, lastModified: now - 18000000 },
      contracts: { count: 4, avgSize: 512, lastModified: now - 36000000 },
      leave_requests: { count: 7, avgSize: 188, lastModified: now - 3600000 },
      salary_advance_requests: { count: 5, avgSize: 295, lastModified: now - 14400000 },
      salary_advance_repayments: { count: 3, avgSize: 215, lastModified: now - 28800000 },
      overtime_clock_records: { count: 4, avgSize: 175, lastModified: now - 1800000 },
      documents: { count: 5, avgSize: 360, lastModified: now - 259200000 },
      notifications: { count: 9, avgSize: 144, lastModified: now - 600000 },
      settings: { count: 3, avgSize: 494, lastModified: now - 604800000 }
    };
  });

  const formatTimeAgo = (timestamp?: number | null) => {
    if (!timestamp) return "Never";
    const diff = Date.now() - timestamp;
    if (diff < 60000) return "Just now";
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  // View modes: 'friendly' for beautiful executive/manager summary, 'developer' for raw attributes JSON debugger, 'matrix' for aggregated user entity matrix
  const [viewMode, setViewMode] = useState<"friendly" | "developer" | "matrix">("matrix");

  // State variables for aggregated Entity Matrix view
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [allDocs, setAllDocs] = useState<any[]>([]);
  const [allOvertime, setAllOvertime] = useState<any[]>([]);
  const [allSalaryAdvances, setAllSalaryAdvances] = useState<any[]>([]);
  const [allLeaveRequests, setAllLeaveRequests] = useState<any[]>([]);
  const [allContracts, setAllContracts] = useState<any[]>([]);
  const [expandedUserRowId, setExpandedUserRowId] = useState<string | null>(null);
  const [matrixSearchQuery, setMatrixSearchQuery] = useState("");
  const [matrixRoleFilter, setMatrixRoleFilter] = useState("all");
  const [matrixStatusFilter, setMatrixStatusFilter] = useState("all");
  const [matrixActiveTabMap, setMatrixActiveTabMap] = useState<Record<string, "docs" | "overtime" | "salary" | "leaves">>({});

  // Direct User Creation Form inside matrix mode
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserRole, setNewUserRole] = useState("Software Engineer");
  const [newUserPhone, setNewUserPhone] = useState("");

  // Individual form builder states inside matrix row
  const [newMatrixDocTitle, setNewMatrixDocTitle] = useState("");
  const [newMatrixDocUrl, setNewMatrixDocUrl] = useState("");
  const [newMatrixDocType, setNewMatrixDocType] = useState("payslip");

  const [newMatrixOtHours, setNewMatrixOtHours] = useState("");
  const [newMatrixOtDesc, setNewMatrixOtDesc] = useState("");

  const [newMatrixAdvAmount, setNewMatrixAdvAmount] = useState("");
  const [newMatrixAdvJust, setNewMatrixAdvJust] = useState("");
  const [newMatrixAdvDate, setNewMatrixAdvDate] = useState("");

  const [newMatrixLeaveType, setNewMatrixLeaveType] = useState("annual");
  const [newMatrixLeaveStart, setNewMatrixLeaveStart] = useState("");
  const [newMatrixLeaveEnd, setNewMatrixLeaveEnd] = useState("");
  const [newMatrixLeaveReason, setNewMatrixLeaveReason] = useState("");

  // Query / Search / Filter properties
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isActiveFilter, setIsActiveFilter] = useState(false);
  
  // Developer inspector manual conditions
  const [filterField, setFilterField] = useState("");
  const [filterOp, setFilterOp] = useState<WhereFilterOp>("==");
  const [filterValue, setFilterValue] = useState("");
  const [sortByField, setSortByField] = useState("");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [limitCount, setLimitCount] = useState<number>(50);

  // Form creation mode properties
  const [isCreatingDoc, setIsCreatingDoc] = useState(false);
  const [newDocId, setNewDocId] = useState("");
  const [newDocDataJson, setNewDocDataJson] = useState('{\n  "title": "New Enterprise Assignment",\n  "description": "Establish baseline workspace for payroll audit logs",\n  "status": "pending",\n  "priority": "high",\n  "assignee": "alex@safihub.io"\n}');

  // Friendly individual input builder states (eliminates raw JSON syntax issues for non-technical users!)
  const [friendlyInputs, setFriendlyInputs] = useState<Record<string, any>>({});
  const [fieldTypes, setFieldTypes] = useState<Record<string, "string" | "number" | "boolean">>({});

  // In-line document attribute editor states
  const [editingFieldKey, setEditingFieldKey] = useState<string | null>(null);
  const [editingFieldValue, setEditingFieldValue] = useState<string>("");
  const [editingFieldType, setEditingFieldType] = useState<"string" | "number" | "boolean">("string");
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldVal, setNewFieldVal] = useState("");
  const [newFieldType, setNewFieldType] = useState<"string" | "number" | "boolean">("string");
  const [isHumanReadableFirestore, setIsHumanReadableFirestore] = useState<boolean>(true);

  // Deep property tree collapsible path state tracking
  const [expandedPaths, setExpandedPaths] = useState<Record<string, boolean>>({});
  const togglePathExpanded = (pathStr: string) => {
    setExpandedPaths((prev) => ({
      ...prev,
      [pathStr]: !prev[pathStr],
    }));
  };

  // Error/Success banner notification
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; msg: string } | null>(null);
  const [hasPermissionError, setHasPermissionError] = useState(false);

  // Sync collections definitions to local state
  useEffect(() => {
    localStorage.setItem("safihub_firestore_collections_v3", JSON.stringify(collections));
  }, [collections]);

  // Sync defaults whenever collection index changes to prevent manual typing
  useEffect(() => {
    setSelectedDocId(null);
    setSearchText("");
    setStatusFilter("all");
    setHasPermissionError(false);
    setStatusMessage(null);
    
    // Seed sensible interactive defaults for guided forms
    const defaults: Record<string, Record<string, any>> = {
      users: { email: "manager@safihub.io", name: "Jane Doe", role: "employee", status: "active", mustChangePassword: false },
      contracts: { employeeId: "user_09", employerId: "mngr_55", position: "Senior Analyst", salary: 75000, status: "active" },
      leave_requests: { employeeId: "user_09", employerId: "mngr_55", leaveType: "annual", startDate: "2026-07-01", endDate: "2026-07-14", status: "pending", reason: "Annual summer break" },
      salary_advance_requests: { employeeId: "user_09", employerId: "mngr_55", amount: 25000, disbursementDate: "2026-06-25", justification: "Emergency household repairs", status: "pending" },
      salary_advance_repayments: { employeeId: "user_09", employerId: "mngr_55", installmentAmount: 5000, remainingBalance: 20000, currency: "KES" },
      overtime_clock_records: { employeeId: "user_09", employerId: "mngr_55", hours: 6, status: "pending", description: "Completed data load backup over weekend" },
      documents: { ownerId: "user_09", employerId: "mngr_55", type: "payslip", title: "June 2026 Payslip", url: "https://safihub.io/payslip_01.pdf" },
      tasks: { title: "Audit Statutory Remittances", description: "Ensure automated KRA payroll deduction sync aligns clean with database ledger", status: "pending", priority: "high", assignee: "alex@safihub.io" },
      notifications: { message: "System maintenance scheduled for weekend sync", read: false, createdAt: new Date().toISOString() },
      settings: { theme: "light", enableSmsAlerts: true, maxAdvanceLimit: 50000 }
    };

    const selDefaults = defaults[selectedCollection] || { title: "Example Document Entry", status: "pending" };
    setFriendlyInputs(selDefaults);

    // Update raw JSON preview structure to match
    setNewDocDataJson(JSON.stringify(selDefaults, null, 2));
  }, [selectedCollection]);

  // Real-time listener for the User Entity Matrix
  useEffect(() => {
    if (!db) return;

    const unsubUsers = onSnapshot(collection(db, "users"), (snapshot) => {
      setAllUsers(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => console.warn("Users subscription error:", error));

    const unsubDocs = onSnapshot(collection(db, "documents"), (snapshot) => {
      setAllDocs(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => console.warn("Documents subscription error:", error));

    const unsubOt = onSnapshot(collection(db, "overtime_clock_records"), (snapshot) => {
      setAllOvertime(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => console.warn("Overtime subscription error:", error));

    const unsubSalary = onSnapshot(collection(db, "salary_advance_requests"), (snapshot) => {
      setAllSalaryAdvances(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => console.warn("Salary advances subscription error:", error));

    const unsubLeaves = onSnapshot(collection(db, "leave_requests"), (snapshot) => {
      setAllLeaveRequests(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => console.warn("Leave requests subscription error:", error));

    const unsubContracts = onSnapshot(collection(db, "contracts"), (snapshot) => {
      setAllContracts(snapshot.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (error) => console.warn("Contracts subscription error:", error));

    return () => {
      unsubUsers();
      unsubDocs();
      unsubOt();
      unsubSalary();
      unsubLeaves();
      unsubContracts();
    };
  }, [db]);

  // Seeding full system setup for instant playground validation
  const handleSeedMatrixData = async () => {
    try {
      setStatusMessage(null);
      // 1. Seed Users
      const usersData: Record<string, any> = {
        user_01: { name: "John Mwangi", email: "john.mwangi@safihub.io", role: "Software Engineer", status: "active", phone: "+254 712 345678" },
        user_02: { name: "Mary Wambui", email: "mary.wambui@safihub.io", role: "HR Lead", status: "active", phone: "+254 722 987654" },
        user_03: { name: "Abdi Ibrahim", email: "abdi.ibrahim@safihub.io", role: "Operation Lead", status: "active", phone: "+254 733 456123" },
        user_04: { name: "Jane Koech", email: "jane.koech@safihub.io", role: "Finance Officer", status: "active", phone: "+254 701 555888" },
        user_05: { name: "David Okoth", email: "david.okoth@safihub.io", role: "Security Engineer", status: "deactivated", phone: "+254 799 111222" },
      };

      for (const [id, data] of Object.entries(usersData)) {
        await setDoc(doc(db, "users", id), data);
      }

      // 2. Seed Contracts
      const contractsData: Record<string, any> = {
        contract_01: { employeeId: "user_01", employerId: "mngr_55", position: "Software Engineer", salary: 185000, status: "active" },
        contract_02: { employeeId: "user_02", employerId: "mngr_55", position: "HR Lead", salary: 140000, status: "active" },
        contract_03: { employeeId: "user_03", employerId: "mngr_55", position: "Operations Director", salary: 220000, status: "active" },
        contract_04: { employeeId: "user_04", employerId: "mngr_55", position: "Finance Controller", salary: 160000, status: "active" },
      };

      for (const [id, data] of Object.entries(contractsData)) {
        await setDoc(doc(db, "contracts", id), data);
      }

      // 3. Seed Documents
      const documentsData: Record<string, any> = {
        doc_01: { ownerId: "user_01", type: "payslip", title: "May 2026 Payslip - John Mwangi", url: "https://safihub.io/docs/pay_john_05.pdf", status: "verified" },
        doc_02: { ownerId: "user_02", type: "id_proof", title: "National ID Scan - Mary Wambui", url: "https://safihub.io/docs/id_mary_wambui.pdf", status: "verified" },
        doc_03: { ownerId: "user_03", type: "contract", title: "Employment Agreement - Abdi Ibrahim", url: "https://safihub.io/docs/contract_abdi.pdf", status: "verified" },
      };

      for (const [id, data] of Object.entries(documentsData)) {
        await setDoc(doc(db, "documents", id), data);
      }

      // 4. Seed Overtime Logs
      const overtimeData: Record<string, any> = {
        ot_01: { employeeId: "user_01", hours: 8, description: "Critical database backup transition", status: "approved", date: "2026-06-10" },
        ot_02: { employeeId: "user_02", hours: 4, description: "Off-hours staff reviews alignment", status: "pending", date: "2026-06-15" },
        ot_03: { employeeId: "user_04", hours: 6, description: "End of year financial balancing", status: "approved", date: "2026-06-12" },
      };

      for (const [id, data] of Object.entries(overtimeData)) {
        await setDoc(doc(db, "overtime_clock_records", id), data);
      }

      // 5. Seed Salary Advances
      const salaryAdvancesData: Record<string, any> = {
        adv_01: { employeeId: "user_01", amount: 45000, disbursementDate: "2026-06-25", justification: "Family emergency medical bill", status: "pending" },
        adv_02: { employeeId: "user_02", amount: 20000, disbursementDate: "2026-06-22", justification: "School fee payment structure", status: "approved" },
        adv_03: { employeeId: "user_04", amount: 35000, disbursementDate: "2026-06-26", justification: "Vehicle unexpected repair cost", status: "rejected" },
      };

      for (const [id, data] of Object.entries(salaryAdvancesData)) {
        await setDoc(doc(db, "salary_advance_requests", id), data);
      }

      // 6. Seed Leave Requests
      const leaveRequestsData: Record<string, any> = {
        leave_01: { employeeId: "user_01", leaveType: "annual", startDate: "2026-07-10", endDate: "2026-07-24", reason: "Rest and relaxation in Coast", status: "approved" },
        leave_02: { employeeId: "user_03", leaveType: "sick", startDate: "2026-06-18", endDate: "2026-06-20", reason: "Standard dental surgery recuperation", status: "pending" },
        leave_03: { employeeId: "user_04", leaveType: "study", startDate: "2026-08-01", endDate: "2026-08-15", reason: "Chartered accountant module 3 exams", status: "approved" },
      };

      for (const [id, data] of Object.entries(leaveRequestsData)) {
        await setDoc(doc(db, "leave_requests", id), data);
      }

      onLog({
        dbType: "firestore",
        operation: "system",
        path: "database/seeding",
        status: "success",
        details: "Batch loaded full sandbox system setup with users, contracts, docs, leaves, overtime and salary advances.",
      });

      setStatusMessage({ type: "success", msg: "Safihub aggregate playground seed data created successfully!" });
    } catch (err: any) {
      setStatusMessage({ type: "error", msg: `Database seed failed: ${err.message}` });
    }
  };

  // Matrix generic CRUD wrappers
  const handleMatrixDeleteDocOfCollection = async (colName: string, docId: string) => {
    if (!confirm(`Are you sure you want to permanently delete this record [${docId}] from /${colName}?`)) return;
    const docPath = `${colName}/${docId}`;
    try {
      await deleteDoc(doc(db, colName, docId));
      onLog({
        dbType: "firestore",
        operation: "delete",
        path: docPath,
        status: "success",
        details: `Deleted aggregate matrix record from collection /${colName}`,
      });
      setStatusMessage({ type: "success", msg: `Deleted record successfully.` });
    } catch (err: any) {
      onLog({
        dbType: "firestore",
        operation: "delete",
        path: docPath,
        status: "error",
        details: err.message,
      });
      setStatusMessage({ type: "error", msg: `Failed to delete: ${err.message}` });
    }
  };

  const handleMatrixChangeStatusOfCollection = async (colName: string, docId: string, value: string) => {
    const docPath = `${colName}/${docId}`;
    try {
      await updateDoc(doc(db, colName, docId), { status: value, updatedAt: new Date().toISOString() });
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Saved decision: Status set to ${value.toUpperCase()}`,
      });
      setStatusMessage({ type: "success", msg: `Updated state to "${value}" successfully.` });
    } catch (err: any) {
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "error",
        details: err.message,
      });
      setStatusMessage({ type: "error", msg: `Failed to update status: ${err.message}` });
    }
  };

  const handleMatrixCreateRecordForUser = async (colName: string, payload: Record<string, any>) => {
    const docId = `doc_${Date.now()}_${Math.random().toString(36).substring(3, 7)}`;
    const docPath = `${colName}/${docId}`;
    try {
      await setDoc(doc(db, colName, docId), {
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      onLog({
        dbType: "firestore",
        operation: "create",
        path: docPath,
        status: "success",
        details: `Created new linked ledger item in /${colName}`,
      });
      setStatusMessage({ type: "success", msg: `Successfully added record under owner registry.` });
    } catch (err: any) {
      onLog({
        dbType: "firestore",
        operation: "create",
        path: docPath,
        status: "error",
        details: err.message,
      });
      setStatusMessage({ type: "error", msg: `Failed to create item: ${err.message}` });
    }
  };

  const handleMatrixAddUserAndContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserEmail.trim()) {
      setStatusMessage({ type: "error", msg: "Please enter both User Name and Email." });
      return;
    }

    const userId = `user_${Date.now().toString().substring(8)}`;
    const userPath = `users/${userId}`;
    const contractId = `contract_${Date.now().toString().substring(8)}`;

    try {
      // Create user entry
      await setDoc(doc(db, "users", userId), {
        name: newUserName.trim(),
        email: newUserEmail.trim(),
        role: newUserRole,
        phone: newUserPhone.trim() || "N/A",
        status: "active"
      });

      // Create zeroed contract entry
      await setDoc(doc(db, "contracts", contractId), {
        employeeId: userId,
        employerId: "mngr_5ss",
        position: newUserRole,
        salary: 120000,
        status: "active"
      });

      onLog({
        dbType: "firestore",
        operation: "create",
        path: userPath,
        status: "success",
        details: `Registered User [${userId}] and matching active employment assignment contracts.`,
      });

      setStatusMessage({ type: "success", msg: `Successfully registered ${newUserName} as employee.` });
      setNewUserName("");
      setNewUserEmail("");
      setNewUserPhone("");
      setIsAddingUser(false);
    } catch (err: any) {
      setStatusMessage({ type: "error", msg: `Employee creation failed: ${err.message}` });
    }
  };

  const handleMatrixUpdateUserField = async (userId: string, fieldKey: string, value: any) => {
    const docPath = `users/${userId}`;
    try {
      await updateDoc(doc(db, "users", userId), { [fieldKey]: value });
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Updated user record attribute [${fieldKey}]`,
      });
      setStatusMessage({ type: "success", msg: `Employee record synchronized successfully.` });
    } catch (err: any) {
      setStatusMessage({ type: "error", msg: `Failed to update employee details: ${err.message}` });
    }
  };

  // Live Firebase snapshot monitor
  useEffect(() => {
    if (!db || !selectedCollection) return;

    setHasPermissionError(false);
    setStatusMessage(null);
    let firestoreQuery: Query<DocumentData> = collection(db, selectedCollection);

    try {
      // In advanced Dev mode, apply server queries. In Human mode, we load and search locally to stay incredibly responsive.
      if (viewMode === "developer" && isActiveFilter && filterField && filterValue) {
        let parsedVal: any = filterValue;
        if (filterValue.toLowerCase() === "true") parsedVal = true;
        else if (filterValue.toLowerCase() === "false") parsedVal = false;
        else if (!isNaN(Number(filterValue))) parsedVal = Number(filterValue);
        
        firestoreQuery = query(firestoreQuery, where(filterField, filterOp, parsedVal));
      }

      if (viewMode === "developer" && sortByField) {
        firestoreQuery = query(firestoreQuery, orderBy(sortByField, sortOrder));
      }

      if (limitCount > 0) {
        firestoreQuery = query(firestoreQuery, limit(limitCount));
      }
    } catch (err) {
      console.warn("Client query filter rejected:", err);
      setStatusMessage({ type: "error", msg: `Query syntax error: ${err instanceof Error ? err.message : String(err)}` });
      return;
    }

    const unsub = onSnapshot(
      firestoreQuery,
      (snapshot) => {
        const docs = snapshot.docs.map((d) => ({
          id: d.id,
          data: d.data(),
        }));
        setDocuments(docs);
        setHasPermissionError(false);

        // Compute stats for current collection live
        const count = docs.length;
        let totalSize = 0;
        let newestTimestamp = 0;

        docs.forEach(d => {
          const strStr = JSON.stringify(d.data);
          totalSize += strStr.length;

          const timeKeys = [
            "updatedAt", "timestamp", "createdAt", "updated_at", "created_at", "date", "approvedAt", "submittedAt"
          ];
          for (const tk of timeKeys) {
            const val = d.data[tk];
            if (val) {
              let parsedTime = 0;
              if (typeof val === "object" && val !== null && "seconds" in val) {
                parsedTime = (val as any).seconds * 1000;
              } else if (typeof val === "string" || typeof val === "number") {
                const epoch = new Date(val).getTime();
                if (!isNaN(epoch)) {
                  parsedTime = epoch;
                }
              }
              if (parsedTime > newestTimestamp) {
                newestTimestamp = parsedTime;
              }
            }
          }
        });

        if (newestTimestamp === 0 && count > 0) {
          newestTimestamp = Date.now();
        }

        const avgSize = count > 0 ? Math.round(totalSize / count) : 0;

        setCollectionStats(prev => ({
          ...prev,
          [selectedCollection]: {
            count,
            avgSize,
            lastModified: newestTimestamp || prev[selectedCollection]?.lastModified || Date.now()
          }
        }));

        onLog({
          dbType: "firestore",
          operation: "query",
          path: selectedCollection,
          status: "success",
          details: `Loaded ${docs.length} real-time records from collection: /${selectedCollection}`,
        });
      },
      (error) => {
        setHasPermissionError(true);
        setDocuments([]);
        const pathRef = selectedCollection;
        onLog({
          dbType: "firestore",
          operation: "query",
          path: pathRef,
          status: "error",
          details: `Listing blocked: ${error.message} (Check Firestore Security Rules permission details)`,
        });
        
        try {
          handleFirestoreError(error, OperationType.LIST, pathRef);
        } catch (_) {}
      }
    );

    return () => unsub();
  }, [selectedCollection, viewMode, isActiveFilter, filterField, filterOp, filterValue, sortByField, sortOrder, limitCount]);

  const handleAddCollection = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCollectionName.trim().replace(/[^a-zA-Z0-9_\-]/g, "");
    if (!cleaned) return;
    if (!collections.includes(cleaned)) {
      setCollections((prev) => [...prev, cleaned]);
    }
    setSelectedCollection(cleaned);
    setNewCollectionName("");
  };

  const handleDeleteCollectionDef = (col: string) => {
    if (confirm(`Remove collection identifier "${col}" from dashboard sidebar listing?`)) {
      const filtered = collections.filter((item) => item !== col);
      setCollections(filtered);
      if (selectedCollection === col && filtered.length > 0) {
        setSelectedCollection(filtered[0]);
      }
    }
  };

  const handleCreateDocument = async () => {
    setStatusMessage(null);
    let payload: any = {};

    if (viewMode === "friendly") {
      // Use the guided friendly inputs populated by the manager form
      payload = { ...friendlyInputs };
      payload.updatedAt = new Date().toISOString();
    } else {
      // Parse manual developer JSON text area
      try {
        payload = JSON.parse(newDocDataJson);
        Object.keys(payload).forEach((key) => {
          if (payload[key] === "server-timestamp") {
            payload[key] = new Date().toISOString();
          }
        });
      } catch (e) {
        setStatusMessage({ type: "error", msg: "Invalid payload format. Ensure valid JSON structure before saving." });
        return;
      }
    }

    const docId = newDocId.trim() || `doc_${Date.now()}`;
    const docPath = `${selectedCollection}/${docId}`;

    try {
      await setDoc(doc(db, selectedCollection, docId), payload);
      setStatusMessage({ type: "success", msg: `Successfully saved new entry [${docId}] to database.` });
      setNewDocId("");
      setIsCreatingDoc(false);
      setSelectedDocId(docId);
      onLog({
        dbType: "firestore",
        operation: "create",
        path: docPath,
        status: "success",
        details: `Created new Firestore record. Attributes count: ${Object.keys(payload).length}`,
      });
    } catch (error: any) {
      onLog({
        dbType: "firestore",
        operation: "create",
        path: docPath,
        status: "error",
        details: error.message || "Write transaction aborted due to credentials",
      });
      setStatusMessage({ 
        type: "error", 
        msg: `Write Denied: Firebase Security Rules prevented saving this doc at /${docPath}. Make sure you are signed in or conform to active security rule context requirements.` 
      });
    }
  };

  const handleDeleteDocument = async (id: string) => {
    if (!confirm(`Are you sure you want to permanently delete record "${id}" from collection /${selectedCollection}?`)) return;
    const docPath = `${selectedCollection}/${id}`;
    try {
      await deleteDoc(doc(db, selectedCollection, id));
      if (selectedDocId === id) setSelectedDocId(null);
      setStatusMessage({ type: "success", msg: `Successfully cleared record [${id}] from database.` });
      onLog({
        dbType: "firestore",
        operation: "delete",
        path: docPath,
        status: "success",
        details: `Deleted Firestore document from collection path /${selectedCollection}`,
      });
    } catch (error: any) {
      onLog({
        dbType: "firestore",
        operation: "delete",
        path: docPath,
        status: "error",
        details: error.message || "Delete rejected",
      });
      setStatusMessage({ type: "error", msg: `Delete Denied: Insufficient authorization permissions to remove /${docPath}.` });
    }
  };

  const handleUpdateField = async (fieldKey: string, newValue: any) => {
    if (!selectedDocId) return;
    const docPath = `${selectedCollection}/${selectedDocId}`;
    try {
      const docRef = doc(db, selectedCollection, selectedDocId);
      await updateDoc(docRef, { [fieldKey]: newValue });
      setStatusMessage({ type: "success", msg: `Updated attribute "${fieldKey}" successfully.` });
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Updated field [${fieldKey}]`,
      });
    } catch (error: any) {
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "error",
        details: error.message || "Update rejected",
      });
      setStatusMessage({ type: "error", msg: `Edit Denied: Security rules or data schema lock prevented changing "${fieldKey}".` });
    }
  };

  const handleQuickApproveReject = async (targetId: string, isApprove: boolean) => {
    const nextStatus = isApprove ? "approved" : "rejected";
    const docPath = `${selectedCollection}/${targetId}`;
    try {
      const docRef = doc(db, selectedCollection, targetId);
      await updateDoc(docRef, { status: nextStatus, updatedAt: new Date().toISOString() });
      setStatusMessage({ type: "success", msg: `Decision changed: Set status of ${targetId} to "${nextStatus}"` });
      
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Clerk action: Saved administrative decision: ${nextStatus.toUpperCase()}`,
      });
    } catch (err: any) {
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "error",
        details: `Clerk decision block: ${err.message}`,
      });
      setStatusMessage({ type: "error", msg: `Clerk Decision Rejected: Security rules denied setting status to "${nextStatus}".` });
    }
  };

  const handleDeleteField = async (fieldKey: string) => {
    if (!selectedDocId) return;
    const docPath = `${selectedCollection}/${selectedDocId}`;
    const selectedDoc = documents.find(d => d.id === selectedDocId);
    if (!selectedDoc) return;
    
    const prunedData = { ...selectedDoc.data };
    delete prunedData[fieldKey];

    try {
      await setDoc(doc(db, selectedCollection, selectedDocId), prunedData);
      setStatusMessage({ type: "success", msg: `Pruned attribute "${fieldKey}" from document schema.` });
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Cleared property key [${fieldKey}] from schema.`,
      });
    } catch (error: any) {
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "error",
        details: error.message || "Pruning rejected",
      });
      setStatusMessage({ type: "error", msg: "Action Denied: Rules prevented key pruning." });
    }
  };

  const parseValueByOriginalType = (originalVal: any, inputValue: string) => {
    if (typeof originalVal === "number") {
      return Number(inputValue) || 0;
    }
    if (typeof originalVal === "boolean") {
      return inputValue === "true";
    }
    if (originalVal !== null && typeof originalVal === "object" && "seconds" in originalVal) {
      const epoch = Date.parse(inputValue);
      if (!isNaN(epoch)) {
        return new Date(epoch);
      }
      return originalVal;
    }
    return inputValue;
  };

  const handleUpdateNestedField = async (path: string[], newValue: any) => {
    if (!selectedDocId || !activeDocDetail) return;
    const docPath = `${selectedCollection}/${selectedDocId}`;
    
    const setDeepValue = (obj: any, path: string[], value: any): any => {
      const result = JSON.parse(JSON.stringify(obj));
      let current = result;
      for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        if (Array.isArray(current)) {
          const idx = Number(key);
          if (isNaN(idx) || idx < 0 || idx >= current.length) return obj;
          current = current[idx];
        } else {
          if (!(key in current) || typeof current[key] !== "object" || current[key] === null) {
            current[key] = {};
          } else {
            current[key] = Array.isArray(current[key]) ? [...current[key]] : { ...current[key] };
          }
          current = current[key];
        }
      }
      const lastKey = path[path.length - 1];
      if (Array.isArray(current)) {
        const idx = Number(lastKey);
        if (!isNaN(idx) && idx >= 0 && idx < current.length) {
          current[idx] = value;
        }
      } else {
        current[lastKey] = value;
      }
      return result;
    };

    try {
      const updatedData = setDeepValue(activeDocDetail.data, path, newValue);
      const docRef = doc(db, selectedCollection, selectedDocId);
      await setDoc(docRef, updatedData);
      
      setStatusMessage({ type: "success", msg: `Updated attribute "${path.join(".")}" successfully.` });
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Updated nested key [${path.join(".")}]`,
      });
    } catch (error: any) {
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "error",
        details: error.message || "Update deep path rejected",
      });
      setStatusMessage({ type: "error", msg: `Edit Denied: Security rules or schema lock prevented modifying "${path.join(".")}".` });
    }
  };

  const handleDeleteNestedField = async (path: string[]) => {
    if (!selectedDocId || !activeDocDetail) return;
    const docPath = `${selectedCollection}/${selectedDocId}`;
    
    const removeDeepValue = (obj: any, path: string[]): any => {
      const result = JSON.parse(JSON.stringify(obj));
      let current = result;
      for (let i = 0; i < path.length - 1; i++) {
        const key = path[i];
        if (Array.isArray(current)) {
          const idx = Number(key);
          if (isNaN(idx) || idx < 0 || idx >= current.length) return obj;
          current = current[idx];
        } else {
          if (!(key in current) || typeof current[key] !== "object" || current[key] === null) {
            return obj;
          }
          current = current[key];
        }
      }
      const lastKey = path[path.length - 1];
      if (Array.isArray(current)) {
        const idx = Number(lastKey);
        if (!isNaN(idx) && idx >= 0 && idx < current.length) {
          current.splice(idx, 1);
        }
      } else {
        delete current[lastKey];
      }
      return result;
    };

    try {
      const updatedData = removeDeepValue(activeDocDetail.data, path);
      const docRef = doc(db, selectedCollection, selectedDocId);
      await setDoc(docRef, updatedData);
      
      setStatusMessage({ type: "success", msg: `Deleted attribute "${path.join(".")}" successfully.` });
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "success",
        details: `Deleted nested key [${path.join(".")}]`,
      });
    } catch (error: any) {
      onLog({
        dbType: "firestore",
        operation: "update",
        path: docPath,
        status: "error",
        details: error.message || "Delete deep path rejected",
      });
      setStatusMessage({ type: "error", msg: `Delete Denied: Security rules or schema lock prevented pruning "${path.join(".")}".` });
    }
  };

  const renderNestedProperties = (
    obj: any,
    path: string[] = [],
    depth: number = 0
  ): React.ReactNode => {
    if (obj === null || obj === undefined) return null;

    const sortedKeys = Object.keys(obj).sort();

    const getFieldTypeInfo = (val: any) => {
      if (val === null || val === undefined) return { label: "NULL", css: "bg-slate-100 text-slate-650 border-slate-200" };
      if (val !== null && typeof val === "object" && "seconds" in val) {
        return { label: "TIMESTAMP", css: "bg-amber-50 text-amber-700 border-amber-100" };
      }
      if (Array.isArray(val)) {
        return { label: "ARRAY", css: "bg-purple-50 text-purple-700 border-purple-150" };
      }
      if (typeof val === "object") {
        return { label: "MAP", css: "bg-sky-50 text-sky-700 border-sky-150" };
      }
      if (typeof val === "number") {
        return { label: "NUMBER", css: "bg-indigo-50 text-indigo-700 border-indigo-150" };
      }
      if (typeof val === "boolean") {
        return { label: "BOOLEAN", css: "bg-emerald-50 text-emerald-700 border-emerald-150" };
      }
      if (typeof val === "string") {
        if (val.match(/^\d{4}-\d{2}-\d{2}$/)) {
          return { label: "DATE", css: "bg-teal-50 text-teal-700 border-teal-150" };
        }
        if (val.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)) {
          return { label: "DATETIME", css: "bg-amber-50 text-amber-700 border-amber-150" };
        }
        return { label: "STRING", css: "bg-blue-50 text-blue-700 border-blue-150" };
      }
      return { label: "VALUE", css: "bg-slate-50 text-slate-700 border-slate-150" };
    };

    return (
      <div className={`space-y-1.5 ${depth > 0 ? "ml-3 lg:ml-5 pl-3 border-l border-slate-200/50" : ""}`}>
        {/* Render Table Header ONLY at the top level of hierarchy */}
        {depth === 0 && (
          <div className="hidden md:grid grid-cols-[1.5fr_0.8fr_2fr_0.4fr] gap-4 pb-2 border-b border-slate-200/60 text-[10px] font-extrabold text-slate-450 uppercase tracking-wider font-sans select-none">
            <div>PROPERTY & PATH</div>
            <div>TYPE</div>
            <div>VALUE / EDITOR</div>
            <div className="text-right">ACTIONS</div>
          </div>
        )}

        <div className="divide-y divide-slate-100">
          {sortedKeys.map((key) => {
            const currentPath = [...path, key];
            const val = obj[key];
            const pathString = currentPath.join(".");
            const { label: typeLabel, css: typeCss } = getFieldTypeInfo(val);

            const isTimestamp = val !== null && typeof val === "object" && "seconds" in val;
            const isObject = val !== null && typeof val === "object" && !isTimestamp;

            if (isObject) {
              const isArray = Array.isArray(val);
              const isExpanded = expandedPaths[pathString] !== false;
              const itemCount = isArray ? val.length : Object.keys(val).length;

              return (
                <div 
                  key={pathString} 
                  className="py-3.5 flex flex-col md:grid md:grid-cols-[1.5fr_0.8fr_2fr_0.4fr] gap-2 md:gap-4 items-start md:items-center hover:bg-slate-50/25 px-1 rounded-lg transition-all"
                >
                  {/* Column 1: Property Name & Path */}
                  <div className="flex items-center gap-2 min-w-0 w-full md:w-auto cursor-pointer select-none" onClick={() => togglePathExpanded(pathString)}>
                    <ChevronRight className={`w-3.5 h-3.5 text-slate-400 transform transition-transform duration-150 shrink-0 ${isExpanded ? "rotate-90 text-blue-500" : ""}`} />
                    <div className="min-w-0 flex-1">
                      <span className="text-xs font-bold text-slate-800 capitalize truncate block">
                        {key.replace(/_/g, " ")}
                      </span>
                      <span className="text-[8.5px] text-slate-450 font-mono block truncate select-all" title={pathString}>
                        {pathString}
                      </span>
                    </div>
                  </div>

                  {/* Column 2: Type badge */}
                  <div className="shrink-0">
                    <span className={`p-1 px-2 rounded-md text-[8.5px] font-extrabold font-mono select-none tracking-wide border ${typeCss}`}>
                      {typeLabel}
                    </span>
                  </div>

                  {/* Column 3: Inner Object / Array View/Editor */}
                  <div className="w-full">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => togglePathExpanded(pathString)}
                        className="py-1 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-extrabold text-slate-600 transition flex items-center gap-1.5 shadow-3xs cursor-pointer"
                      >
                        {isExpanded ? "Hide contents" : "Show contents"}
                        <span className="text-[9px] font-bold text-slate-400 font-mono">
                          ({itemCount} {isArray ? "items" : "fields"})
                        </span>
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 w-full bg-slate-50/20 border border-slate-150/60 rounded-xl p-3 space-y-3 shadow-3xs">
                        {isArray ? (
                          <div className="space-y-2.5">
                            {val.length === 0 ? (
                              <p className="text-[10px] text-slate-400 italic font-medium px-1">Empty list</p>
                            ) : (
                              val.map((item: any, idx: number) => {
                                const itemPath = [...currentPath, String(idx)];
                                const itemPathString = itemPath.join(".");
                                const isItemObject = item !== null && typeof item === "object";

                                if (isItemObject) {
                                  return (
                                    <div key={itemPathString} className="p-3 border border-slate-150 rounded-xl bg-white/70 space-y-2">
                                      <div className="flex items-center justify-between select-none">
                                        <span className="text-[9px] font-bold text-slate-400 font-mono uppercase bg-slate-100 px-1.5 py-0.5 rounded">
                                          Index {idx}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteNestedField(itemPath)}
                                          className="text-slate-400 hover:text-rose-500 p-0.5 rounded transition"
                                          title={`Delete item at index ${idx}`}
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                      {renderNestedProperties(item, itemPath, depth + 1)}
                                    </div>
                                  );
                                }

                                return (
                                  <div key={itemPathString} className="flex items-center gap-2 bg-white border border-slate-150 rounded-xl p-2.5">
                                    <span className="text-[10px] font-bold text-slate-400 font-mono w-10 shrink-0 text-center select-none">
                                      [{idx}]
                                    </span>
                                    <input
                                      type={typeof item === "number" ? "number" : "text"}
                                      defaultValue={String(item)}
                                      onBlur={(e) => {
                                        const parsed = parseValueByOriginalType(item, e.target.value);
                                        if (parsed !== item) {
                                          handleUpdateNestedField(itemPath, parsed);
                                        }
                                      }}
                                      className="flex-1 min-w-0 bg-slate-50 border border-slate-150 rounded-lg text-xs font-sans px-2 py-1 text-slate-800 outline-none focus:bg-white focus:border-blue-300 transition-all font-medium"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteNestedField(itemPath)}
                                      className="p-1 text-slate-450 hover:text-rose-500 rounded-lg transition"
                                      title="Delete item"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        ) : (
                          renderNestedProperties(val, currentPath, depth + 1)
                        )}
                      </div>
                    )}
                  </div>

                  {/* Column 4: Delete option */}
                  <div className="w-full md:w-auto text-right md:-mr-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDeleteNestedField(currentPath)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer flex items-center md:inline-flex gap-1.5 self-end"
                      title={`Delete entire map/array "${pathString}"`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="text-[10px] font-bold md:hidden">Delete Map Attribute</span>
                    </button>
                  </div>
                </div>
              );
            }

            let displayVal = String(val);
            let inputType = "text";
            let dateVal = "";

            if (isTimestamp) {
              const dateObj = new Date(val.seconds * 1000);
              displayVal = dateObj.toLocaleString();
              inputType = "datetime-local";
              const tzoffset = dateObj.getTimezoneOffset() * 60000;
              dateVal = (new Date(dateObj.getTime() - tzoffset)).toISOString().slice(0, -1).split(".")[0];
            } else if (typeof val === "number") {
              inputType = "number";
            } else if (typeof val === "boolean") {
              inputType = "boolean";
            } else if (typeof val === "string" && val.match(/^\d{4}-\d{2}-\d{2}$/)) {
              inputType = "date";
            } else if (typeof val === "string" && val.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)) {
              inputType = "datetime-local";
              dateVal = val.split(".")[0];
            }

            return (
              <div
                key={pathString}
                className="py-3 flex flex-col md:grid md:grid-cols-[1.5fr_0.8fr_2fr_0.4fr] gap-2 md:gap-4 items-start md:items-center hover:bg-slate-50/25 px-1 rounded-lg transition-all"
              >
                {/* Column 1: Property Name & Path */}
                <div className="min-w-0 w-full md:w-auto">
                  <span className="text-xs font-bold text-slate-800 capitalize block">
                    {key.replace(/_/g, " ").replace(/([A-Z])/g, " $1").trim()}
                  </span>
                  <span className="text-[8.5px] text-slate-450 font-mono block truncate select-all" title={pathString}>
                    {pathString}
                  </span>
                </div>

                {/* Column 2: Type badge */}
                <div className="shrink-0">
                  <span className={`p-1 px-2 rounded-md text-[8.5px] font-extrabold font-mono select-none tracking-wide border ${typeCss}`}>
                    {typeLabel}
                  </span>
                </div>

                {/* Column 3: Value/Editor */}
                <div className="w-full">
                  {inputType === "boolean" ? (
                    <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] font-sans font-extrabold select-none shrink-0 w-full sm:w-[160px]">
                      <button
                        type="button"
                        onClick={() => handleUpdateNestedField(currentPath, true)}
                        className={`flex-1 px-3 py-1 rounded transition-all text-center ${
                          val === true
                            ? "bg-emerald-600 text-white shadow-xs font-extrabold"
                            : "text-slate-550 hover:text-slate-800"
                        }`}
                      >
                        TRUE
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateNestedField(currentPath, false)}
                        className={`flex-1 px-3 py-1 rounded transition-all text-center ${
                          val === false
                            ? "bg-rose-600 text-white shadow-xs font-extrabold"
                            : "text-slate-555 hover:text-slate-800"
                        }`}
                      >
                        FALSE
                      </button>
                    </div>
                  ) : (
                    <input
                      type={inputType}
                      defaultValue={inputType.includes("date") ? (dateVal || displayVal) : displayVal}
                      onBlur={(e) => {
                        const nextVal = parseValueByOriginalType(val, e.target.value);
                        if (String(nextVal) !== String(val)) {
                          handleUpdateNestedField(currentPath, nextVal);
                        }
                      }}
                      className="w-full sm:w-[240px] bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 text-xs px-2.5 py-1.5 rounded-lg font-sans outline-none font-medium text-slate-850 focus:border-blue-300 focus:ring-1 focus:ring-blue-100 transition-all text-left"
                    />
                  )}
                </div>

                {/* Column 4: Actions (Trash) */}
                <div className="w-full md:w-auto text-right md:-mr-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDeleteNestedField(currentPath)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all cursor-pointer flex items-center md:inline-flex gap-1.5 self-end"
                    title={`Delete attribute "${pathString}"`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="text-[10px] font-bold md:hidden">Delete Attribute</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const handleAddNewField = () => {
    if (!newFieldName.trim() || !selectedDocId) return;
    let parsedVal: any = newFieldVal;
    if (newFieldType === "number") parsedVal = Number(newFieldVal) || 0;
    else if (newFieldType === "boolean") parsedVal = newFieldVal.toLowerCase() === "true";
    
    handleUpdateField(newFieldName.trim(), parsedVal);
    setNewFieldName("");
    setNewFieldVal("");
  };

  // Human Readable Title Map for sidebar items (makes standard collection names warm & descriptive)
  const getFriendlySidebarLabel = (colName: string) => {
    const formatting: Record<string, string> = {
      users: "👥 User Accounts",
      contracts: "💼 Work Contracts",
      leave_requests: "🌴 Leave Requests",
      salary_advance_requests: "💰 Salary Advances",
      salary_advance_repayments: "📊 Repayment Ledgers",
      overtime_clock_records: "⏱️ Overtime Logs",
      documents: "📂 Payslips & Docs",
      tasks: "📝 Tasks & Audits",
      notifications: "🔔 Alerts Sync",
      settings: "⚙️ System Configuration"
    };
    return formatting[colName] || `📁 ${colName.charAt(0).toUpperCase() + colName.slice(1)}`;
  };

  // Helper mapping parameters to friendly outputs
  const getReadableDocInfo = (col: string, docData: DocumentData, docId: string) => {
    let title = docId;
    let subtitle = "";
    let badgeText = docData.status || docData.role || "";
    let badgeColor = "slate";
    let amountStr = "";
    let dateStr = "";
    let desc = "";

    // Set colors for common statuses
    const statusLower = String(badgeText).toLowerCase();
    if (statusLower === "active" || statusLower === "approved" || statusLower === "success" || statusLower === "admin") {
      badgeColor = "emerald";
    } else if (statusLower === "pending" || statusLower === "processing" || statusLower === "employer") {
      badgeColor = "amber";
    } else if (statusLower === "rejected" || statusLower === "suspended" || statusLower === "inactive" || statusLower === "employee") {
      badgeColor = "rose";
    } else if (badgeText) {
      badgeColor = "blue";
    }

    if (docData.amount !== undefined) {
      amountStr = `KES ${Number(docData.amount).toLocaleString()}`;
    } else if (docData.salary !== undefined) {
      amountStr = `KES ${Number(docData.salary).toLocaleString()}`;
    } else if (docData.installmentAmount !== undefined) {
      amountStr = `KES ${Number(docData.installmentAmount).toLocaleString()}`;
    }

    if (docData.disbursementDate) {
      dateStr = docData.disbursementDate;
    } else if (docData.startDate) {
      dateStr = docData.startDate + (docData.endDate ? ` to ${docData.endDate}` : "");
    } else if (docData.createdAt) {
      dateStr = new Date(docData.createdAt).toLocaleDateString();
    } else if (docData.updatedAt) {
      dateStr = new Date(docData.updatedAt).toLocaleDateString();
    }

    if (col === "users") {
      title = docData.name || docData.email || docId;
      subtitle = docData.email || "";
      desc = `Access Role: ${docData.role ? docData.role.toUpperCase() : "STAFF"}`;
    } else if (col === "contracts") {
      title = docData.position || `Contract #${docId.substring(0, 8)}`;
      subtitle = `Worker Space: ${docData.employeeId || "Unassigned"}`;
      desc = `Contract base parameters synchronized`;
    } else if (col === "leave_requests") {
      title = `${String(docData.leaveType || 'annual').toUpperCase()} LEAVE REQUEST`;
      subtitle = `Applicant ID: ${docData.employeeId || "Staff"}`;
      desc = docData.reason ? `Justification: "${docData.reason}"` : "Formal leave coverage request details";
    } else if (col === "salary_advance_requests") {
      title = `Salary Advance (${amountStr})`;
      subtitle = `Employee Reference: ${docData.employeeId || "Staff"}`;
      desc = docData.justification ? `Reason: "${docData.justification}"` : "No special justification provided";
    } else if (col === "overtime_clock_records") {
      title = `Overtime Work Unit: ${docData.hours || 0} Hours`;
      subtitle = `Staff ID: ${docData.employeeId || "Staff"}`;
      desc = docData.description || "Overtime clock logger parameters";
    } else if (col === "documents") {
      title = docData.title || `${String(docData.type || 'Payslip').toUpperCase()} Upload`;
      subtitle = `Assigned To: ${docData.ownerId || "Staff"}`;
      desc = `Classified data type: ${docData.type || "Statutory Doc"}`;
    } else {
      title = docData.title || docData.name || docId;
      subtitle = docData.assignee || docData.email || "";
      desc = docData.description || docData.message || "";
    }

    return { title, subtitle, badgeText, badgeColor, amountStr, dateStr, desc };
  };

  // Safe client-side dynamic search filter matching
  const filteredDocuments = documents.filter((docItem) => {
    const info = getReadableDocInfo(selectedCollection, docItem.data, docItem.id);
    const rawDataStr = JSON.stringify(docItem.data).toLowerCase() + " " + docItem.id.toLowerCase();
    
    // Status Filter
    if (statusFilter !== "all") {
      const docStatus = String(docItem.data.status || docItem.data.role || "").toLowerCase();
      if (docStatus !== statusFilter.toLowerCase()) {
        return false;
      }
    }

    // Keyword Search Box
    if (searchText.trim() !== "") {
      const matchWord = searchText.toLowerCase();
      const inInfo = (
        info.title.toLowerCase().includes(matchWord) ||
        info.subtitle.toLowerCase().includes(matchWord) ||
        info.desc.toLowerCase().includes(matchWord) ||
        info.badgeText.toLowerCase().includes(matchWord) ||
        info.amountStr.toLowerCase().includes(matchWord)
      );
      return inInfo || rawDataStr.includes(matchWord);
    }

    return true;
  });

  const handleExportCSV = () => {
    if (filteredDocuments.length === 0) {
      alert("No data records available to export with current filters.");
      return;
    }
    const allKeysSet = new Set<string>();
    allKeysSet.add("id");
    filteredDocuments.forEach(doc => {
      Object.keys(doc.data).forEach(key => {
        allKeysSet.add(key);
      });
    });
    const headers = Array.from(allKeysSet);

    const csvRows = [];
    csvRows.push(headers.map(h => `"${h.replace(/"/g, '""')}"`).join(","));

    filteredDocuments.forEach(doc => {
      const rowValues = headers.map(header => {
        const val = header === "id" ? doc.id : doc.data[header];
        if (val === undefined || val === null) {
          return "";
        }
        if (typeof val === "object") {
          return `"${JSON.stringify(val).replace(/"/g, '""')}"`;
        }
        return `"${String(val).replace(/"/g, '""')}"`;
      });
      csvRows.push(rowValues.join(","));
    });

    const blob = new Blob([csvRows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${selectedCollection}_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportJSON = () => {
    if (filteredDocuments.length === 0) {
      alert("No data records available to export with current filters.");
      return;
    }
    const dataToExport = filteredDocuments.map(doc => ({
      id: doc.id,
      ...doc.data
    }));
    const blob = new Blob([JSON.stringify(dataToExport, null, 2)], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${selectedCollection}_export_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const activeDocDetail = documents.find((doc) => doc.id === selectedDocId);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="firestore_manager_layout">
      
      {/* Sidebar: Collections & View Settings */}
      <div className="lg:col-span-3 space-y-4">
        
        {/* Layout Mode Switcher (Aggregated Matrix vs Friendly Board vs Technical debugger) */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm select-none">
          <span className="text-[9.5px] font-extrabold text-slate-400 uppercase font-sans block mb-2 px-1 tracking-wider">
            Workspace Mode
          </span>
          <div className="flex flex-col gap-1.5">
            <button 
              onClick={() => {
                setViewMode("matrix");
                setSelectedDocId(null);
              }}
              className={`w-full py-2 px-3 rounded-xl text-xs font-sans font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                viewMode === "matrix" 
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm font-extrabold" 
                  : "bg-slate-50/70 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200/40"
              }`}
              id="matrix_mode_toggle"
              type="button"
            >
              <FileSpreadsheet className={`w-3.5 h-3.5 shrink-0 ${viewMode === "matrix" ? "text-emerald-300" : "text-emerald-600"}`} />
              <span>User records matrix</span>
              <span className={`ml-auto text-[8.5px] font-extrabold uppercase px-1.5 py-0.5 rounded-full ${viewMode === "matrix" ? "bg-white/20 text-white" : "bg-blue-50 text-blue-700"}`}>Live</span>
            </button>

            <button 
              onClick={() => {
                setViewMode("friendly");
                setSelectedDocId(null);
              }}
              className={`w-full py-2 px-3 rounded-xl text-xs font-sans font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                viewMode === "friendly" 
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm font-extrabold" 
                  : "bg-slate-50/70 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200/40"
              }`}
              id="friendly_mode_toggle"
              type="button"
            >
              <Sparkles className={`w-3.5 h-3.5 shrink-0 ${viewMode === "friendly" ? "text-amber-300" : "text-amber-500"}`} />
              <span>Manager index board</span>
            </button>

            <button 
              onClick={() => {
                setViewMode("developer");
                setSelectedDocId(null);
              }}
              className={`w-full py-2 px-3 rounded-xl text-xs font-sans font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                viewMode === "developer" 
                  ? "bg-blue-600 text-white border-blue-600 shadow-sm font-extrabold" 
                  : "bg-slate-50/70 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200/40"
              }`}
              id="dev_mode_toggle"
              type="button"
            >
              <Terminal className={`w-3.5 h-3.5 shrink-0 ${viewMode === "developer" ? "text-blue-200" : "text-blue-600"}`} />
              <span>Power user inspector</span>
            </button>
          </div>
        </div>

        {/* Database Collections Sidebar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <h3 className="text-[10px] uppercase tracking-wider text-slate-400 font-extrabold font-sans mb-3.5 flex items-center justify-between">
            <span>Database Collections</span>
            <Layers className="w-3.5 h-3.5 text-purple-500" />
          </h3>
          
          <form onSubmit={handleAddCollection} className="flex gap-1.5 mb-3.5">
            <input
              type="text"
              placeholder="Add custom path..."
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-slate-850 text-xs rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500 font-sans"
              id="new_collection_input"
            />
            <button
              type="submit"
              className="p-1.5 px-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all cursor-pointer flex items-center justify-center"
              id="add_collection_submit"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1" id="collections_list">
            {collections.map((col) => {
              const stats = collectionStats[col];
              return (
                <div
                  key={col}
                  className={`group flex items-start justify-between px-3 py-2.5 rounded-xl cursor-pointer transition-all border ${
                    selectedCollection === col
                      ? "bg-blue-50/60 border-blue-200 text-blue-700 font-bold"
                      : "border-transparent hover:bg-slate-50 text-slate-600 hover:text-slate-900"
                  }`}
                  onClick={() => {
                    setSelectedCollection(col);
                    setSelectedDocId(null);
                  }}
                >
                  <div className="flex flex-col min-w-0 max-w-[85%] select-none">
                    <span className="text-xs truncate font-semibold leading-snug">
                      {getFriendlySidebarLabel(col)}
                    </span>
                    {stats && (
                      <span className="text-[9px] text-slate-400 font-mono mt-1 flex flex-wrap items-center gap-1 font-medium leading-none">
                        <span>{stats.count} {stats.count === 1 ? 'doc' : 'docs'}</span>
                        <span className="text-[7px] text-slate-300">•</span>
                        <span>{stats.avgSize} B</span>
                        <span className="text-[7px] text-slate-300">•</span>
                        <span className="truncate">{formatTimeAgo(stats.lastModified)}</span>
                      </span>
                    )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSidebarDef(col);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-slate-200/50 hover:text-rose-600 rounded text-slate-400 transition-all cursor-pointer self-start mt-0.5"
                    title="Remove collection identifier"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Developer Console Server side Safe Query Filters */}
        {viewMode === "developer" && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 shadow-sm animate-fade-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-sans flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-slate-400" /> Server Queries
              </h3>
              <button
                onClick={() => setIsActiveFilter(!isActiveFilter)}
                className={`px-2 py-0.5 rounded text-[10px] uppercase font-sans font-bold tracking-wide transition-all ${
                  isActiveFilter
                    ? "bg-blue-50 border border-blue-200 text-blue-600"
                    : "bg-slate-100 border border-slate-200 text-slate-500 hover:bg-slate-200"
                }`}
              >
                {isActiveFilter ? "Active" : "Off"}
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase font-sans">Field Path</span>
                <input
                  type="text"
                  placeholder="e.g. status, uid"
                  value={filterField}
                  onChange={(e) => setFilterField(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-slate-850 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase font-sans">Operator</span>
                <select
                  value={filterOp}
                  onChange={(e) => setFilterOp(e.target.value as WhereFilterOp)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-slate-850 text-xs rounded-lg font-mono focus:outline-none focus:border-blue-500"
                >
                  <option value="==">== (Equal)</option>
                  <option value="!=">!= (Not Equal)</option>
                  <option value=">">&gt; (Greater)</option>
                  <option value=">=">&gt;= (Greater or Equal)</option>
                  <option value="<">&lt; (Less)</option>
                  <option value="<=">&lt;= (Less or Equal)</option>
                </select>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase font-sans">Value</span>
                <input
                  type="text"
                  placeholder="e.g. active, true"
                  value={filterValue}
                  onChange={(e) => setFilterValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-slate-850 text-xs rounded-lg font-mono focus:outline-none"
                />
              </div>

              {/* Sorting */}
              <div className="border-t border-slate-100 pt-3 space-y-2.5">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase font-sans flex items-center gap-1">
                    <ArrowUpDown className="w-3.5 h-3.5" /> Ordered Index
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="e.g. updatedAt"
                      value={sortByField}
                      onChange={(e) => setSortByField(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-lg font-mono focus:outline-none"
                    />
                    <button
                      onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
                      className="px-2.5 bg-slate-100 border border-slate-200 text-slate-650 hover:bg-slate-200 rounded-lg text-[10px] font-mono font-bold"
                    >
                      {sortOrder}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Primary Workspace Board Grid (Adapts based on layout mode selection) */}
      <div className="lg:col-span-9 space-y-4 flex flex-col h-full">
        
        {/* Friendly Board View (The centerpiece designed specifically for managers or non-technical support personnel) */}
        {viewMode === "matrix" ? (
          <div className="bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[520px] shadow-sm overflow-hidden flex-1 animate-fade-in" id="matrix_operations_board">
            
            {/* Header controls pane */}
            <div className="p-4 px-5 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row md:items-center md:justify-between gap-3 select-none">
              <div>
                <h3 className="font-sans font-extrabold text-sm text-slate-800 flex items-center gap-2">
                  <span className="bg-emerald-100 text-emerald-805 p-1 rounded-md">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  </span>
                  SAFIHUB EMPLOYEE ENTITY MATRIX
                </h3>
                <p className="text-[11px] text-slate-400 font-sans mt-0.5 font-medium">Real-time aggregate ledger matching users to contracts, docs, leaves, overtime, and salary advances</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Advanced search box */}
                <div className="relative shrink-0 w-full sm:w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search employees..."
                    value={matrixSearchQuery}
                    onChange={(e) => setMatrixSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 text-slate-800 rounded-xl text-xs font-sans placeholder-slate-400 focus:outline-none focus:border-blue-400 font-medium"
                  />
                  {matrixSearchQuery && (
                    <button onClick={() => setMatrixSearchQuery("")} className="absolute right-2 top-2 text-slate-400 hover:text-slate-650">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={matrixRoleFilter}
                  onChange={(e) => setMatrixRoleFilter(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-sans text-slate-700 select-none outline-none cursor-pointer font-bold"
                >
                  <option value="all">🛡️ All Roles</option>
                  <option value="Software Engineer">Software Engineer</option>
                  <option value="HR Lead">HR Lead</option>
                  <option value="Operation Lead">Operation Lead</option>
                  <option value="Finance Officer">Finance Officer</option>
                  <option value="Security Engineer">Security Engineer</option>
                </select>

                <button
                  type="button"
                  onClick={handleSeedMatrixData}
                  className="px-2.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-sans font-bold flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5 text-yellow-300 animate-spin" />
                  Seed Registry
                </button>

                <button
                  onClick={() => setIsAddingUser(!isAddingUser)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-550 text-white rounded-xl text-xs font-sans font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Employee
                </button>
              </div>
            </div>

            {/* Matrix Employee Add Slider */}
            {isAddingUser && (
              <form onSubmit={handleMatrixAddUserAndContract} className="p-4 bg-blue-50/45 border-b border-blue-100 grid grid-cols-1 sm:grid-cols-4 gap-3.5 animate-slide-down">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans block">Full Name</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. John Mwangi"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl focus:outline-none font-medium text-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans block">Email Address</span>
                  <input
                    type="email"
                    required
                    placeholder="e.g. john.mwangi@safihub.io"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl focus:outline-none font-medium text-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans block">Role Designation</span>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl font-medium text-slate-700 cursor-pointer"
                  >
                    <option value="Software Engineer">Software Engineer</option>
                    <option value="HR Lead">HR Lead</option>
                    <option value="Operation Lead">Operation Lead</option>
                    <option value="Finance Officer">Finance Officer</option>
                    <option value="Security Engineer">Security Engineer</option>
                  </select>
                </div>
                <div className="space-y-1 flex flex-col justify-end">
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 py-1.5 bg-blue-600 hover:bg-blue-550 text-white rounded-xl text-xs font-sans font-bold transition cursor-pointer"
                    >
                      Save Employee
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingUser(false)}
                      className="px-3 py-1.5 bg-slate-200 hover:bg-slate-250 text-slate-700 rounded-xl text-xs font-sans font-bold transition cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Main Table View */}
            <div className="flex-1 overflow-x-auto min-h-[400px]">
              {allUsers.length === 0 ? (
                <div className="py-20 text-center text-slate-400 flex flex-col items-center justify-center gap-4 max-w-sm mx-auto select-none">
                  <div className="p-3 bg-slate-50 border border-slate-150 rounded-full text-slate-400">
                    <FileSpreadsheet className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-slate-750">Employee Registry Empty</p>
                    <p className="text-xs text-slate-450 leading-relaxed font-sans">
                      Seed the registry package or register a fresh employee above using our integrated Guided Ledger Creator.
                    </p>
                  </div>
                </div>
              ) : (
                <table className="min-w-full divide-y divide-slate-100 text-left font-sans text-xs">
                  <thead className="bg-slate-50 text-[10px] font-extrabold text-slate-500 uppercase tracking-wider sticky top-0 z-10 select-none">
                    <tr>
                      <th className="px-5 py-3.5 bg-slate-50/80">Employee info</th>
                      <th className="px-5 py-3.5 bg-slate-50/80">Contract Details</th>
                      <th className="px-5 py-3.5 bg-slate-50/80">Statutory Docs</th>
                      <th className="px-5 py-3.5 bg-slate-50/80">Leave Requests</th>
                      <th className="px-5 py-3.5 bg-slate-50/80">Clocked Overtime</th>
                      <th className="px-5 py-3.5 bg-slate-50/80">Salary Advance</th>
                      <th className="px-5 py-3.5 bg-slate-50/80 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {allUsers
                      .filter(u => {
                        const searchMath = (u.name || "").toLowerCase().includes(matrixSearchQuery.toLowerCase()) || 
                                           (u.email || "").toLowerCase().includes(matrixSearchQuery.toLowerCase());
                        const roleMatch = matrixRoleFilter === "all" || u.role === matrixRoleFilter;
                        return searchMath && roleMatch;
                      })
                      .map(u => {
                        // Aggregate matching entities in real time
                        const userContracts = allContracts.filter(c => c.employeeId === u.id);
                        const userDocs = allDocs.filter(d => d.ownerId === u.id);
                        const userOt = allOvertime.filter(o => o.employeeId === u.id);
                        const userAdvances = allSalaryAdvances.filter(s => s.employeeId === u.id);
                        const userLeaves = allLeaveRequests.filter(l => l.employeeId === u.id);

                        const activeContract = userContracts.find(c => c.status === "active") || userContracts[0];
                        const approvedOtHours = userOt.filter(o => o.status === "approved").reduce((acc, curr) => acc + (Number(curr.hours) || 0), 0);
                        const pendingOtHours = userOt.filter(o => o.status === "pending").reduce((acc, curr) => acc + (Number(curr.hours) || 0), 0);
                        const leavesApproved = userLeaves.filter(l => l.status === "approved").length;
                        const leavesPending = userLeaves.filter(l => l.status === "pending").length;
                        const advancesPendingAmount = userAdvances.filter(a => a.status === "pending").reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
                        const advancesTotalAmount = userAdvances.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);

                        return (
                          <React.Fragment key={u.id}>
                            <tr 
                              onClick={() => {
                                setExpandedUserRowId(expandedUserRowId === u.id ? null : u.id);
                                if (!matrixActiveTabMap[u.id]) {
                                  setMatrixActiveTabMap(prev => ({ ...prev, [u.id]: "docs" }));
                                }
                              }}
                              className={`hover:bg-slate-50/75 transition-colors group cursor-pointer ${expandedUserRowId === u.id ? "bg-blue-50/30" : ""}`}
                            >
                              {/* 1. Employee Info */}
                              <td className="px-5 py-4 whitespace-nowrap">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-full bg-slate-100 ring-2 ring-slate-200/45 flex items-center justify-center font-extrabold text-slate-700 shrink-0 capitalize text-xs">
                                    {(u.name || u.email || "?")[0]}
                                  </div>
                                  <div>
                                    <span className="font-extrabold text-slate-800 block text-xs group-hover:text-blue-600 transition-colors">
                                      {u.name || "Unnamed Employee"}
                                    </span>
                                    <span className="text-[10px] text-slate-450 font-medium block">
                                      {u.email}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              {/* 2. Contract details */}
                              <td className="px-5 py-4 whitespace-nowrap">
                                {activeContract ? (
                                  <div>
                                    <span className="font-bold text-slate-705 block text-xs">
                                      {activeContract.position || u.role}
                                    </span>
                                    <span className="text-[10px] text-emerald-600 font-mono font-bold block">
                                      KES {Number(activeContract.salary || 0).toLocaleString()}/mo
                                    </span>
                                  </div>
                                ) : (
                                  <div>
                                    <span className="font-semibold text-slate-400 block italic">No Active Contract</span>
                                    <button 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleMatrixCreateRecordForUser("contracts", {
                                          employeeId: u.id,
                                          employerId: "mngr_5ss",
                                          position: u.role || "Software Engineer",
                                          salary: 120000,
                                          status: "active"
                                        });
                                      }}
                                      className="text-[9.5px] font-bold text-blue-600 hover:underline inline-block mt-0.5"
                                    >
                                      + Provision automatic contract
                                    </button>
                                  </div>
                                )}
                              </td>

                              {/* 3. Documents */}
                              <td className="px-5 py-4 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 border border-slate-200 rounded-full bg-slate-50 text-[10px] font-extrabold text-slate-700">
                                  📂 {userDocs.length} {userDocs.length === 1 ? "doc" : "docs"}
                                </span>
                              </td>

                              {/* 4. Leave Status */}
                              <td className="px-5 py-4 whitespace-nowrap font-medium text-slate-650">
                                <div className="space-y-0.5 font-sans">
                                  {userLeaves.length > 0 ? (
                                    <>
                                      <span className="text-[10px] block font-bold text-slate-705">Requests: {userLeaves.length}</span>
                                      <div className="flex gap-1.5 text-[9px] font-bold">
                                        <span className="text-emerald-600">● {leavesApproved} Approved</span>
                                        <span className="text-amber-500">● {leavesPending} Pending</span>
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-slate-400 text-[10px] italic">No leave requested</span>
                                  )}
                                </div>
                              </td>

                              {/* 5. Overtime */}
                              <td className="px-5 py-4 whitespace-nowrap">
                                <span className={`inline-flex flex-col text-[10px] ${approvedOtHours + pendingOtHours > 0 ? "text-slate-800" : "text-slate-400"}`}>
                                  <span className="font-bold">⏱️ {approvedOtHours + pendingOtHours} hrs</span>
                                  {pendingOtHours > 0 && (
                                    <span className="text-[9px] text-amber-600 font-extrabold">({pendingOtHours} pending)</span>
                                  )}
                                </span>
                              </td>

                              {/* 6. Salary advance */}
                              <td className="px-5 py-4 whitespace-nowrap">
                                {userAdvances.length > 0 ? (
                                  <div>
                                    <span className="font-bold text-slate-705 block">KES {advancesTotalAmount.toLocaleString()}</span>
                                    {advancesPendingAmount > 0 && (
                                      <span className="text-[9px] font-bold text-amber-600 block transition">
                                        Pending KES {advancesPendingAmount.toLocaleString()}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400 text-[10px] italic font-sans">None requested</span>
                                )}
                              </td>

                              {/* 7. Toggle Actions */}
                              <td className="px-5 py-4 whitespace-nowrap text-center">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedUserRowId(expandedUserRowId === u.id ? null : u.id);
                                    if (!matrixActiveTabMap[u.id]) {
                                      setMatrixActiveTabMap(prev => ({ ...prev, [u.id]: "docs" }));
                                    }
                                  }}
                                  className="p-1 px-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 hover:text-slate-900 rounded-lg text-[10px] font-sans font-bold transition-all cursor-pointer inline-flex items-center gap-1 select-none"
                                >
                                  <span>{expandedUserRowId === u.id ? "Close Details" : "View Details"}</span>
                                  <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${expandedUserRowId === u.id ? "rotate-180" : ""}`} />
                                </button>
                              </td>
                            </tr>

                            {/* Nested expanded row display containing specific aggregates tabs */}
                            {expandedUserRowId === u.id && (
                              <tr>
                                <td colSpan={7} className="p-4 bg-slate-50/60 border-t border-b border-slate-205">
                                  <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-w-4xl mx-auto flex flex-col md:flex-row gap-5">
                                    
                                    {/* Sidebar Panel Summary */}
                                    <div className="md:w-1/3 border-r border-slate-100 md:pr-4 flex flex-col justify-between">
                                      <div className="space-y-4">
                                        <div className="flex items-center gap-3">
                                          <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-105 flex items-center justify-center text-lg font-bold font-mono text-blue-700 select-none">
                                            👤
                                          </div>
                                          <div>
                                            <h4 className="font-extrabold text-slate-800 text-xs select-all">{u.name}</h4>
                                            <span className="text-[10px] font-bold text-slate-400 uppercase select-none">{activeContract?.position || u.role}</span>
                                          </div>
                                        </div>

                                        <div className="space-y-2 text-[10.5px] border-t border-b border-slate-100 py-3 select-text">
                                          <div className="flex justify-between">
                                            <span className="text-slate-400 font-medium">Clearance Designation:</span>
                                            <span className="text-slate-800 font-extrabold capitalize">{u.role}</span>
                                          </div>
                                          <div className="flex justify-between">
                                            <span className="text-slate-400 font-medium">Communication Channel:</span>
                                            <span className="text-slate-800 font-extrabold">{u.email}</span>
                                          </div>
                                          <div className="flex justify-between">
                                            <span className="text-slate-400 font-medium">Phone parameter:</span>
                                            <span className="text-slate-800 font-mono font-bold">{u.phone || "N/A"}</span>
                                          </div>
                                          <div className="flex justify-between items-center">
                                            <span className="text-slate-400 font-medium">Operational status:</span>
                                            <select
                                              value={u.status || "active"}
                                              onChange={(e) => handleMatrixUpdateUserField(u.id, "status", e.target.value)}
                                              className="px-1.5 py-0.5 border border-slate-200 bg-white text-[9.5px] rounded font-bold text-slate-700 cursor-pointer"
                                            >
                                              <option value="active">🟢 Active</option>
                                              <option value="deactivated">🔴 Deactivated</option>
                                            </select>
                                          </div>
                                        </div>
                                      </div>

                                      <div className="pt-4 flex gap-2">
                                        <button
                                          type="button"
                                          onClick={() => handleMatrixDeleteDocOfCollection("users", u.id)}
                                          className="p-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-100 text-rose-600 hover:text-rose-700 rounded-lg text-[10px] font-sans font-bold transition flex items-center justify-center gap-1 flex-1 cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" /> De-register Employee
                                        </button>
                                      </div>
                                    </div>

                                    {/* Tabs content container */}
                                    <div className="flex-1 md:pl-2">
                                      <div className="flex border-b border-slate-150 gap-1.5 text-[11px] font-sans font-bold text-slate-500 mb-4 select-none">
                                        {(["docs", "overtime", "salary", "leaves"] as const).map((tab) => {
                                          const labels = { docs: "Documents", overtime: "Overtime Logs", salary: "Salary Advances", leaves: "Leave Planner" };
                                          const counts = { docs: userDocs.length, overtime: userOt.length, salary: userAdvances.length, leaves: userLeaves.length };
                                          const currentTab = matrixActiveTabMap[u.id] || "docs";
                                          return (
                                            <button
                                              key={tab}
                                              type="button"
                                              onClick={() => setMatrixActiveTabMap(prev => ({ ...prev, [u.id]: tab }))}
                                              className={`pb-2 px-1 transition-all border-b-2 cursor-pointer flex items-center gap-1.5 ${
                                                currentTab === tab 
                                                  ? "border-blue-600 text-blue-700 font-extrabold" 
                                                  : "border-transparent hover:text-slate-800"
                                              }`}
                                            >
                                              <span>{labels[tab]}</span>
                                              <span className={`text-[9px] px-1.5 rounded-full font-bold leading-none py-0.5 ${currentTab === tab ? "bg-blue-100 text-blue-700 font-extrabold" : "bg-slate-100 text-slate-500"}`}>
                                                {counts[tab]}
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>

                                      {/* Document Tab Content */}
                                      {(matrixActiveTabMap[u.id] || "docs") === "docs" && (
                                        <div className="space-y-4">
                                          {/* Mini form to add doc */}
                                          <div className="p-2 bg-slate-50 border border-slate-150 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2">
                                            <div className="sm:col-span-5">
                                              <input
                                                type="text"
                                                placeholder="Document Title (e.g. May payslip)"
                                                value={newMatrixDocTitle}
                                                onChange={(e) => setNewMatrixDocTitle(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none font-medium"
                                              />
                                            </div>
                                            <div className="sm:col-span-4">
                                              <input
                                                type="text"
                                                placeholder="Doc URL (https://...)"
                                                value={newMatrixDocUrl}
                                                onChange={(e) => setNewMatrixDocUrl(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none font-medium"
                                              />
                                            </div>
                                            <div className="sm:col-span-3">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  if (!newMatrixDocTitle.trim()) return;
                                                  handleMatrixCreateRecordForUser("documents", {
                                                    ownerId: u.id,
                                                    title: newMatrixDocTitle.trim(),
                                                    url: newMatrixDocUrl.trim() || `https://safihub.io/docs/manual_${Date.now()}.pdf`,
                                                    type: "payslip",
                                                    status: "verified"
                                                  });
                                                  setNewMatrixDocTitle("");
                                                  setNewMatrixDocUrl("");
                                                }}
                                                className="w-full py-1 bg-blue-605 hover:bg-blue-700 text-white font-extrabold text-[10px] rounded-lg transition text-center cursor-pointer"
                                              >
                                                + Add Doc
                                              </button>
                                            </div>
                                          </div>

                                          {/* Documents List */}
                                          <div className="space-y-2 max-h-[180px] overflow-y-auto">
                                            {userDocs.length === 0 ? (
                                              <p className="text-center py-6 text-slate-400 italic text-[11px]">No uploaded documents attached.</p>
                                            ) : (
                                              userDocs.map(doc => (
                                                <div key={doc.id} className="p-2.5 bg-white border border-slate-150 rounded-xl flex items-center justify-between text-[11px]">
                                                  <div>
                                                    <span className="font-extrabold text-slate-800 block">{doc.title}</span>
                                                    <a href={doc.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-[9.5px] truncate max-w-[200px] block font-mono font-bold mt-0.5">
                                                      {doc.url}
                                                    </a>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                    <select
                                                      value={doc.status || "verified"}
                                                      onChange={(e) => handleMatrixChangeStatusOfCollection("documents", doc.id, e.target.value)}
                                                      className="px-1.5 py-0.5 border border-slate-200 bg-white text-[9.5px] rounded font-bold text-slate-700 cursor-pointer"
                                                    >
                                                      <option value="verified">🟢 Verified</option>
                                                      <option value="pending">🟡 Pending</option>
                                                      <option value="rejected">🔴 Rejected</option>
                                                    </select>
                                                    <button
                                                      type="button"
                                                      onClick={() => handleMatrixDeleteDocOfCollection("documents", doc.id)}
                                                      className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                                    >
                                                      <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                  </div>
                                                </div>
                                              ))
                                            )}
                                          </div>
                                        </div>
                                      )}

                                      {/* Overtime Tab Content */}
                                      {(matrixActiveTabMap[u.id] || "docs") === "overtime" && (
                                        <div className="space-y-4">
                                          {/* Add Overtime Log Form */}
                                          <div className="p-2 bg-slate-50 border border-slate-150 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2">
                                            <div className="sm:col-span-3">
                                              <input
                                                type="number"
                                                placeholder="Hours"
                                                value={newMatrixOtHours}
                                                onChange={(e) => setNewMatrixOtHours(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none"
                                              />
                                            </div>
                                            <div className="sm:col-span-6">
                                              <input
                                                type="text"
                                                placeholder="Description remarks..."
                                                value={newMatrixOtDesc}
                                                onChange={(e) => setNewMatrixOtDesc(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none"
                                              />
                                            </div>
                                            <div className="sm:col-span-3">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  if (!newMatrixOtHours) return;
                                                  handleMatrixCreateRecordForUser("overtime_clock_records", {
                                                    employeeId: u.id,
                                                    hours: Number(newMatrixOtHours) || 0,
                                                    description: newMatrixOtDesc.trim() || "Extra shift hours",
                                                    date: new Date().toISOString().split("T")[0],
                                                    status: "pending"
                                                  });
                                                  setNewMatrixOtHours("");
                                                  setNewMatrixOtDesc("");
                                                }}
                                                className="w-full py-1 bg-blue-600 hover:bg-blue-550 text-white font-extrabold text-[10px] rounded-lg transition text-center cursor-pointer"
                                              >
                                                Log hours
                                              </button>
                                            </div>
                                          </div>

                                          {/* Overtime Logs List */}
                                          <div className="space-y-2 max-h-[180px] overflow-y-auto">
                                            {userOt.length === 0 ? (
                                              <p className="text-center py-6 text-slate-400 italic text-[11px]">No overtime clock records listed.</p>
                                            ) : (
                                              userOt.map(ot => (
                                                <div key={ot.id} className="p-2.5 bg-white border border-slate-150 rounded-xl flex items-center justify-between text-[11px]">
                                                  <div>
                                                    <span className="font-extrabold text-slate-850 block">{ot.hours} Hours • {ot.date || "Today"}</span>
                                                    <span className="text-[10px] text-slate-500 block mt-0.5">"{ot.description}"</span>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                    <select
                                                      value={ot.status || "pending"}
                                                      onChange={(e) => handleMatrixChangeStatusOfCollection("overtime_clock_records", ot.id, e.target.value)}
                                                      className="px-1.5 py-0.5 border border-slate-200 bg-white text-[9.5px] rounded font-bold text-slate-700 cursor-pointer"
                                                    >
                                                      <option value="pending">🟡 Pending</option>
                                                      <option value="approved">🟢 Approved</option>
                                                      <option value="rejected">🔴 Rejected</option>
                                                    </select>
                                                    <button
                                                      type="button"
                                                      onClick={() => handleMatrixDeleteDocOfCollection("overtime_clock_records", ot.id)}
                                                      className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                                    >
                                                      <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                  </div>
                                                </div>
                                              ))
                                            )}
                                          </div>
                                        </div>
                                      )}

                                      {/* Salary Advances Tab Content */}
                                      {(matrixActiveTabMap[u.id] || "docs") === "salary" && (
                                        <div className="space-y-4">
                                          {/* Salary Advance Mini-Form */}
                                          <div className="p-2 bg-slate-50 border border-slate-150 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2">
                                            <div className="sm:col-span-3">
                                              <input
                                                type="number"
                                                placeholder="KES Amount"
                                                value={newMatrixAdvAmount}
                                                onChange={(e) => setNewMatrixAdvAmount(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none font-bold text-slate-800"
                                              />
                                            </div>
                                            <div className="sm:col-span-6">
                                              <input
                                                type="text"
                                                placeholder="Reason Justification..."
                                                value={newMatrixAdvJust}
                                                onChange={(e) => setNewMatrixAdvJust(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none"
                                              />
                                            </div>
                                            <div className="sm:col-span-3">
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  if (!newMatrixAdvAmount) return;
                                                  handleMatrixCreateRecordForUser("salary_advance_requests", {
                                                    employeeId: u.id,
                                                    amount: Number(newMatrixAdvAmount) || 0,
                                                    justification: newMatrixAdvJust.trim() || "Unspecified personal emergency",
                                                    disbursementDate: new Date(Date.now() + 3600000 * 24 * 7).toISOString().split("T")[0],
                                                    status: "pending"
                                                  });
                                                  setNewMatrixAdvAmount("");
                                                  setNewMatrixAdvJust("");
                                                }}
                                                className="w-full py-1 bg-blue-600 hover:bg-blue-550 text-white font-extrabold text-[10px] rounded-lg transition text-center cursor-pointer"
                                              >
                                                File Advance
                                              </button>
                                            </div>
                                          </div>

                                          {/* Salary Advances List */}
                                          <div className="space-y-2 max-h-[180px] overflow-y-auto">
                                            {userAdvances.length === 0 ? (
                                              <p className="text-center py-6 text-slate-400 italic text-[11px]">No advances filed yet.</p>
                                            ) : (
                                              userAdvances.map(adv => (
                                                <div key={adv.id} className="p-2.5 bg-white border border-slate-150 rounded-xl flex items-center justify-between text-[11px]">
                                                  <div>
                                                    <span className="font-extrabold text-slate-808 block">KES {Number(adv.amount).toLocaleString()}</span>
                                                    <span className="text-[10px] text-slate-500 block mt-0.5">"{adv.justification}" • Pay Date: {adv.disbursementDate || "N/A"}</span>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                    <select
                                                      value={adv.status || "pending"}
                                                      onChange={(e) => handleMatrixChangeStatusOfCollection("salary_advance_requests", adv.id, e.target.value)}
                                                      className="px-1.5 py-0.5 border border-slate-200 bg-white text-[9.5px] rounded font-bold text-slate-705 cursor-pointer"
                                                    >
                                                      <option value="pending">🟡 Pending</option>
                                                      <option value="approved">🟢 Approved</option>
                                                      <option value="rejected">🔴 Rejected</option>
                                                    </select>
                                                    <button
                                                      type="button"
                                                      onClick={() => handleMatrixDeleteDocOfCollection("salary_advance_requests", adv.id)}
                                                      className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                                    >
                                                      <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                  </div>
                                                </div>
                                              ))
                                            )}
                                          </div>
                                        </div>
                                      )}

                                      {/* Leave Tab Content */}
                                      {(matrixActiveTabMap[u.id] || "docs") === "leaves" && (
                                        <div className="space-y-4">
                                          {/* Leave request form */}
                                          <div className="p-2 bg-slate-50 border border-slate-150 rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-2">
                                            <div>
                                              <select
                                                value={newMatrixLeaveType}
                                                onChange={(e) => setNewMatrixLeaveType(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none text-slate-700 font-bold cursor-pointer"
                                              >
                                                <option value="annual">🌴 Annual</option>
                                                <option value="sick">🤒 Sick</option>
                                                <option value="study">📚 Study</option>
                                              </select>
                                            </div>
                                            <div>
                                              <input
                                                type="date"
                                                value={newMatrixLeaveStart}
                                                onChange={(e) => setNewMatrixLeaveStart(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none font-bold text-slate-700"
                                              />
                                            </div>
                                            <div>
                                              <input
                                                type="text"
                                                placeholder="Remarks reason"
                                                value={newMatrixLeaveReason}
                                                onChange={(e) => setNewMatrixLeaveReason(e.target.value)}
                                                className="w-full px-2 py-1 bg-white border border-slate-200 text-[10.5px] rounded-lg focus:outline-none"
                                              />
                                            </div>
                                            <div>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  handleMatrixCreateRecordForUser("leave_requests", {
                                                    employeeId: u.id,
                                                    leaveType: newMatrixLeaveType,
                                                    startDate: newMatrixLeaveStart || new Date().toISOString().split("T")[0],
                                                    endDate: new Date(Date.now() + 3600000 * 24 * 7).toISOString().split("T")[0],
                                                    reason: newMatrixLeaveReason.trim() || "Annual family holiday rest",
                                                    status: "pending"
                                                  });
                                                  setNewMatrixLeaveStart("");
                                                  setNewMatrixLeaveReason("");
                                                }}
                                                className="w-full py-1 bg-blue-600 hover:bg-blue-550 text-white font-extrabold text-[10px] rounded-lg transition text-center cursor-pointer"
                                              >
                                                Schedule Leave
                                              </button>
                                            </div>
                                          </div>

                                          {/* Leave requests list */}
                                          <div className="space-y-2 max-h-[180px] overflow-y-auto">
                                            {userLeaves.length === 0 ? (
                                              <p className="text-center py-6 text-slate-400 italic text-[11px]">No leaves requested.</p>
                                            ) : (
                                              userLeaves.map(leave => (
                                                <div key={leave.id} className="p-2.5 bg-white border border-slate-150 rounded-xl flex items-center justify-between text-[11px]">
                                                  <div>
                                                    <span className="font-extrabold text-slate-800 capitalize block">{leave.leaveType} Leave</span>
                                                    <span className="text-[10px] text-slate-500 block mt-0.5">"{leave.reason}" • {leave.startDate} to {leave.endDate}</span>
                                                  </div>
                                                  <div className="flex items-center gap-2">
                                                    <select
                                                      value={leave.status || "pending"}
                                                      onChange={(e) => handleMatrixChangeStatusOfCollection("leave_requests", leave.id, e.target.value)}
                                                      className="px-1.5 py-0.5 border border-slate-200 bg-white text-[9.5px] rounded font-bold text-slate-705 cursor-pointer"
                                                    >
                                                      <option value="pending">🟡 Pending</option>
                                                      <option value="approved">🟢 Approved</option>
                                                      <option value="rejected">🔴 Rejected</option>
                                                    </select>
                                                    <button
                                                      type="button"
                                                      onClick={() => handleMatrixDeleteDocOfCollection("leave_requests", leave.id)}
                                                      className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                                                    >
                                                      <Trash2 className="w-3.5 h-3.5" />
                                                    </button>
                                                  </div>
                                                </div>
                                              ))
                                            )}
                                          </div>
                                        </div>
                                      )}

                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        ) : viewMode === "friendly" ? (
          <div className="bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[520px] shadow-sm overflow-hidden flex-1" id="friendly_operations_board">
            
            {/* Header controls pane */}
            <div className="p-4 px-5 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row md:items-center md:justify-between gap-3 select-none">
              <div>
                <h3 className="font-sans font-extrabold text-sm text-slate-800 flex items-center gap-2">
                  <span className="bg-blue-100 text-blue-800 p-1 rounded-md">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  {selectedCollection.toUpperCase().replace(/_/g, " ")} COLLECTOR INDEX
                </h3>
                <p className="text-[11px] text-slate-400 font-sans mt-0.5">Filter, search, and audit synchronized ledger indices live</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Embedded dynamic quick search box */}
                <div className="relative shrink-0 w-full sm:w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search records..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-200 text-slate-800 rounded-xl text-xs font-sans placeholder-slate-400 focus:outline-none focus:border-blue-400"
                  />
                  {searchText && (
                    <button onClick={() => setSearchText("")} className="absolute right-2 top-2 text-slate-400 hover:text-slate-650">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Live Status Filter Buttons if records have status attributes */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-sans text-slate-700 select-none outline-none focus:border-blue-400 cursor-pointer"
                >
                  <option value="all">🔍 Show All Records</option>
                  {["users", "leave_requests", "salary_advance_requests", "overtime_clock_records", "tasks"].includes(selectedCollection) && (
                    <>
                      <option value="pending">⏳ Pending Reviews</option>
                      <option value="approved">✅ Approved Actions</option>
                      <option value="rejected">❌ Rejected Status</option>
                      <option value="active">🟢 Active Users</option>
                    </>
                  )}
                </select>

                {/* Export Data controls block */}
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[10px] text-slate-400 font-sans font-bold select-none hidden sm:inline uppercase tracking-wider">Export filtered:</span>
                  <div className="flex bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-[10px] font-sans font-bold select-none">
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="px-2 py-1.5 rounded-lg text-slate-600 hover:text-emerald-750 hover:bg-white transition-all cursor-pointer flex items-center gap-1 font-extrabold"
                      title="Export filtered documents to CSV"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className="px-2 py-1.5 rounded-lg text-slate-600 hover:text-blue-750 hover:bg-white transition-all cursor-pointer flex items-center gap-1 font-extrabold"
                      title="Export filtered documents to JSON"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span>JSON</span>
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => setIsCreatingDoc(!isCreatingDoc)}
                  className="p-1.5 px-3 bg-blue-600 hover:bg-blue-700 font-bold font-sans text-[11px] text-white rounded-xl shadow-sm transition-all flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  Create Entry
                </button>
              </div>
            </div>

            {/* Dynamic Collection Analytics Header Dashboard */}
            {(() => {
              const activeStats = collectionStats[selectedCollection];
              return (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 bg-slate-50 border-b border-slate-100 select-none animate-fade-in shrink-0">
                  <div className="flex items-center gap-3 p-3 bg-white border border-slate-150 rounded-2xl shadow-sm hover:border-blue-200 transition">
                    <div className="p-2 bg-blue-50/60 text-blue-600 rounded-xl shrink-0">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Total Documents</span>
                      <span className="text-sm font-extrabold text-slate-800 font-mono mt-0.5 block leading-none">
                        {activeStats?.count ?? 0} { (activeStats?.count ?? 0) === 1 ? 'record' : 'records' }
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 p-3 bg-white border border-slate-150 rounded-2xl shadow-sm hover:border-emerald-200 transition">
                    <div className="p-2 bg-emerald-50/60 text-emerald-600 rounded-xl shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Average Size</span>
                      <span className="text-sm font-extrabold text-slate-800 font-mono mt-0.5 block leading-none">
                        {activeStats?.avgSize ? `${activeStats.avgSize} B` : '0 B'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 p-3 bg-white border border-slate-150 rounded-2xl shadow-sm hover:border-amber-200 transition">
                    <div className="p-2 bg-amber-50/60 text-amber-500 rounded-xl shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Last Synced</span>
                      <span 
                        className="text-xs font-semibold text-slate-750 mt-0.5 block leading-none truncate"
                        title={activeStats?.lastModified ? new Date(activeStats.lastModified).toLocaleString() : undefined}
                      >
                        {activeStats?.lastModified ? formatTimeAgo(activeStats.lastModified) : 'N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Error notifications / dynamic permissions guidelines */}
            {hasPermissionError ? (
              <div className="flex-1 flex flex-col justify-center items-center text-center p-8 border-b border-dashed border-slate-200 max-w-xl mx-auto space-y-4 min-h-[350px]">
                <div className="p-3 bg-rose-50 border border-rose-100 rounded-2xl text-rose-500">
                  <Lock className="w-8 h-8 animate-bounce" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-800 font-sans">Database Access Restricted</h4>
                  <p className="text-[11px] text-slate-400 font-sans leading-relaxed mt-1">
                    Path <span className="font-mono text-rose-600 bg-rose-50 px-1 py-0.5 rounded">/{selectedCollection}</span> returned a permission error.
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl text-[11px] text-left text-slate-600 space-y-2 select-text max-w-md">
                  <p className="font-bold flex items-center gap-1 text-slate-700">
                    <Info className="w-3.5 h-3.5 text-blue-500" />
                    How to view and manage this collection:
                  </p>
                  <p>1. We have updated your project's local <strong>firestore.rules</strong> for open access.</p>
                  <p>2. Deploy these rules or configure your Firebase Web Console Rules to allow public access:</p>
                  <pre className="p-2 bg-slate-100 text-[10px] font-mono text-slate-700 rounded overflow-x-auto leading-relaxed border border-slate-200">
{`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}`}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 flex-1 min-h-[460px] max-h-[580px] overflow-hidden">
                
                {/* List portion of Friendly View */}
                <div className="md:col-span-7 border-r border-slate-100 flex flex-col overflow-y-auto p-4 space-y-3 scrollbar-thin">
                  
                  {/* Create entry slide form */}
                  {isCreatingDoc && (
                    <div className="p-4 bg-blue-50/40 border border-blue-100 rounded-2xl space-y-3 animate-slide-down">
                      <div className="flex items-center justify-between border-b border-blue-100 pb-1.5">
                        <span className="text-[10px] font-extrabold text-blue-700 uppercase tracking-wider font-sans flex items-center gap-1.5">
                          <Plus className="w-3.5 h-3.5" /> Interactive Guided Entry Wizard
                        </span>
                        <button onClick={() => setIsCreatingDoc(false)} className="text-slate-400 hover:text-slate-600">
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="space-y-3.5">
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans">Custom Document ID</span>
                          <input
                            type="text"
                            placeholder="e.g. rec_99 (or blank for auto-uuid)"
                            value={newDocId}
                            onChange={(e) => setNewDocId(e.target.value)}
                            className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl focus:outline-none"
                          />
                        </div>

                        {/* Interactive dynamic schema form matching the current selected collection */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {Object.keys(friendlyInputs).map((key) => {
                            const val = friendlyInputs[key];
                            return (
                              <div key={key} className="space-y-1">
                                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide font-sans block truncate">
                                  {key.replace(/([A-Z])/g, " $1").trim()}
                                </label>
                                
                                {typeof val === "boolean" ? (
                                  <select
                                    value={String(friendlyInputs[key])}
                                    onChange={(e) => setFriendlyInputs({
                                      ...friendlyInputs,
                                      [key]: e.target.value === "true"
                                    })}
                                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl select-none"
                                  >
                                    <option value="true">YES / True</option>
                                    <option value="false">NO / False</option>
                                  </select>
                                ) : typeof val === "number" ? (
                                  <input
                                    type="number"
                                    value={friendlyInputs[key]}
                                    onChange={(e) => setFriendlyInputs({
                                      ...friendlyInputs,
                                      [key]: Number(e.target.value) || 0
                                    })}
                                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl font-mono focus:outline-none"
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={friendlyInputs[key]}
                                    onChange={(e) => setFriendlyInputs({
                                      ...friendlyInputs,
                                      [key]: e.target.value
                                    })}
                                    className="w-full px-2.5 py-1.5 bg-white border border-slate-200 text-xs rounded-xl font-sans focus:outline-none"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        
                        <button
                          onClick={handleCreateDocument}
                          className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold font-sans text-xs rounded-xl shadow-md transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Check className="w-4 h-4" /> Ensure & Save to Firestore
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Empty state list helper */}
                  {filteredDocuments.length === 0 ? (
                    <div className="h-full flex flex-col justify-center items-center text-center text-slate-400 py-16 space-y-3.5">
                      <div className="p-4 bg-slate-50 rounded-full border border-slate-100">
                        <FileText className="w-10 h-10 text-slate-300" />
                      </div>
                      <div className="space-y-1 bg-white p-3 border border-slate-150 rounded-xl max-w-xs">
                        <h4 className="text-xs font-bold text-slate-700 font-sans">No matching entries found</h4>
                        <p className="text-[10px] text-slate-400 max-w-[200px] leading-relaxed mx-auto">
                          There on no records configured for {selectedCollection} matching search keywords or selected status index. 
                        </p>
                      </div>
                    </div>
                  ) : (
                    filteredDocuments.map((docItem) => {
                      const info = getReadableDocInfo(selectedCollection, docItem.data, docItem.id);
                      const isSelected = selectedDocId === docItem.id;
                      
                      return (
                        <div
                          key={docItem.id}
                          className={`group p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                            isSelected 
                              ? "bg-blue-50/50 border-blue-200 shadow-sm"
                              : "bg-white border-slate-200/70 hover:border-slate-350 hover:bg-slate-50/30"
                          }`}
                          onClick={() => setSelectedDocId(docItem.id)}
                        >
                          <div className="flex items-start gap-3 overflow-hidden select-none">
                            <div className={`p-2 rounded-xl shrink-0 border ${
                              isSelected ? "bg-white border-blue-200 text-blue-600" : "bg-slate-50 border-slate-100 text-slate-400"
                            }`}>
                              {selectedCollection === "users" ? (
                                <User className="w-4 h-4" />
                              ) : selectedCollection === "contracts" ? (
                                <Briefcase className="w-4 h-4" />
                              ) : selectedCollection === "leave_requests" ? (
                                <Calendar className="w-4 h-4" />
                              ) : selectedCollection === "salary_advance_requests" ? (
                                <DollarSign className="w-4 h-4 text-emerald-500" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )}
                            </div>

                            <div className="overflow-hidden space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-xs font-bold text-slate-800 tracking-tight truncate max-w-[200px]">
                                  {info.title}
                                </h4>
                                {info.badgeText && (
                                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold font-sans uppercase tracking-wider ${
                                    info.badgeColor === "emerald" ? "bg-emerald-50 text-emerald-700 border border-emerald-100" :
                                    info.badgeColor === "amber" ? "bg-amber-50 text-amber-700 border border-amber-100" :
                                    info.badgeColor === "rose" ? "bg-rose-50 text-rose-700 border border-rose-100" :
                                    "bg-blue-50 text-blue-700 border border-blue-100"
                                  }`}>
                                    {info.badgeText}
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-400 font-mono tracking-tight font-medium">Doc ID: {docItem.id}</p>
                              <p className="text-[11px] text-slate-400 font-sans font-medium line-clamp-1">{info.desc}</p>
                              
                              {(info.amountStr || info.dateStr) && (
                                <div className="flex items-center gap-3.5 pt-1 text-[10px] font-bold select-text">
                                  {info.amountStr && (
                                    <span className="text-emerald-700 bg-emerald-50/50 p-1 px-1.5 rounded-lg border border-emerald-100 flex items-center gap-0.5 leading-none">
                                      💸 {info.amountStr}
                                    </span>
                                  )}
                                  {info.dateStr && (
                                    <span className="text-slate-500 bg-slate-50 p-1 px-1.5 rounded-lg border border-slate-100 flex items-center gap-0.5 leading-none">
                                      📅 {info.dateStr}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 select-none">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteDocument(docItem.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-100 rounded-lg transition-all cursor-pointer"
                              title="Delete record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <ChevronRight className={`w-4 h-4 transition-transform ${isSelected ? "text-blue-500 translate-x-1" : "text-slate-300"}`} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Right branch detail card dossier for non-technical overview */}
                <div className="md:col-span-5 bg-slate-50/40 p-4 overflow-y-auto block space-y-4 shadow-inner">
                  {!activeDocDetail ? (
                    <div className="h-full flex flex-col justify-center items-center text-center p-6 text-slate-400 min-h-[300px]">
                      <Send className="w-9 h-9 text-slate-300 animate-pulse mb-2" />
                      <h4 className="text-xs font-bold text-slate-700 font-sans mb-1">Details Dossier</h4>
                      <p className="text-[10px] text-slate-400 leading-relaxed max-w-[180px]">
                        Select any data record card from the left grid list to review administrative details dossiers.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4 animate-fade-in select-text">
                      
                      {/* Document Overview Header */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-4.5 space-y-3 shadow-sm">
                        <div className="flex items-center gap-3">
                          <div className={`p-2.5 rounded-2xl border ${
                            selectedCollection === "users" ? "bg-blue-50 text-blue-600 border-blue-100" :
                            selectedCollection === "contracts" ? "bg-zinc-50 text-zinc-600 border-zinc-100" :
                            selectedCollection === "leave_requests" ? "bg-amber-50 text-amber-655 border-amber-100" :
                            selectedCollection === "salary_advance_requests" ? "bg-emerald-50 text-emerald-600 border-emerald-100" :
                            selectedCollection === "overtime_clock_records" ? "bg-purple-50 text-purple-600 border-purple-100" :
                            selectedCollection === "tasks" ? "bg-sky-50 text-sky-600 border-sky-100" :
                            "bg-slate-50 text-slate-600 border-slate-150"
                          }`}>
                            {selectedCollection === "users" ? (
                              <User className="w-5 h-5" />
                            ) : selectedCollection === "contracts" ? (
                              <Briefcase className="w-5 h-5" />
                            ) : selectedCollection === "leave_requests" ? (
                              <Calendar className="w-5 h-5" />
                            ) : selectedCollection === "salary_advance_requests" ? (
                              <DollarSign className="w-5 h-5" />
                            ) : selectedCollection === "overtime_clock_records" ? (
                              <Clock className="w-5 h-5" />
                            ) : selectedCollection === "tasks" ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <FileText className="w-5 h-5" />
                            )}
                          </div>
                          <div className="overflow-hidden">
                            <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-tight truncate leading-tight">
                              {getReadableDocInfo(selectedCollection, activeDocDetail.data, activeDocDetail.id).title}
                            </h4>
                            <p className="text-[10px] text-slate-500 font-sans font-medium line-clamp-1 mt-0.5">
                              {getReadableDocInfo(selectedCollection, activeDocDetail.data, activeDocDetail.id).subtitle || `Asset under /${selectedCollection}`}
                            </p>
                            <p className="text-[10.5px] text-slate-400 font-sans mt-0.5 line-clamp-1 italic">
                              {getReadableDocInfo(selectedCollection, activeDocDetail.data, activeDocDetail.id).desc}
                            </p>
                            <p className="text-[10px] text-zinc-400 mt-1.5 font-mono font-medium truncate select-all bg-zinc-50 px-1.5 py-0.5 rounded border border-zinc-100 inline-block">
                              ID: {activeDocDetail.id}
                            </p>
                          </div>
                        </div>

                        {/* Quick administrative workflow actions for manager convenience */}
                        {activeDocDetail.data.status === "pending" && (theWorkflowCollection(selectedCollection)) && (
                          <div className="bg-amber-50/40 border border-amber-100/60 p-3 rounded-xl space-y-2 select-none">
                            <p className="text-[10px] font-bold text-amber-700 font-sans">🛡️ Pending Review Workflow Action</p>
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleQuickApproveReject(activeDocDetail.id, true)}
                                className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold font-sans text-[10px] rounded-lg shadow transition-all cursor-pointer flex items-center justify-center gap-1"
                              >
                                Approve Request
                              </button>
                              <button
                                onClick={() => handleQuickApproveReject(activeDocDetail.id, false)}
                                className="flex-1 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold font-sans text-[10px] rounded-lg shadow transition-all cursor-pointer flex items-center justify-center gap-1"
                              >
                                Decline Request
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="border-t border-slate-100 pt-4.5 space-y-4">
                          <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider font-sans block mb-1">
                            Interactive Properties & Document Dossier
                          </span>
                          
                          <div className="space-y-3.5 select-text">
                            {renderNestedProperties(activeDocDetail.data)}
                          </div>
                        </div>
                      </div>

                      {/* Expandable Unified Schema / Property Addition widget */}
                      <div className="bg-white border border-slate-200 rounded-2xl p-4.5 shadow-sm space-y-4 animate-fade-in">
                        <div className="flex items-center gap-1.5 select-none">
                          <div className="p-1 px-1.5 bg-blue-50 text-blue-600 rounded-md border border-blue-100 text-[10px] font-extrabold">NEW FIELD</div>
                          <span className="text-[10.5px] font-extrabold text-slate-700 uppercase font-sans tracking-wide">
                            Append Property Attribute
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-[9px] font-bold text-slate-400 uppercase font-sans">
                              Field Name / Path
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. metadata.rating"
                              value={newFieldName}
                              onChange={(e) => setNewFieldName(e.target.value)}
                              className="w-full px-2.5 py-1.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 text-xs rounded-lg outline-none font-medium focus:border-blue-400"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <label className="text-[9px] font-bold text-slate-400 uppercase font-sans">
                                Data Type
                              </label>
                              <select
                                value={newFieldType}
                                onChange={(e) => setNewFieldType(e.target.value as any)}
                                className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-xs rounded-lg outline-none cursor-pointer"
                              >
                                <option value="string">Text String</option>
                                <option value="number">Numeric</option>
                                <option value="boolean">Boolean</option>
                              </select>
                            </div>

                            <div className="space-y-1">
                              <label className="text-[9px] font-bold text-slate-400 uppercase font-sans">
                                Initial Value
                              </label>
                              {newFieldType === "boolean" ? (
                                <select
                                  value={newFieldVal}
                                  onChange={(e) => setNewFieldVal(e.target.value)}
                                  className="w-full px-2 py-1.5 bg-slate-50 border border-slate-200 text-xs rounded-lg outline-none cursor-pointer"
                                >
                                  <option value="">-- Choose --</option>
                                  <option value="true">True</option>
                                  <option value="false">False</option>
                                </select>
                              ) : (
                                <input
                                  type={newFieldType === "number" ? "number" : "text"}
                                  placeholder={newFieldType === "number" ? "0" : "value..."}
                                  value={newFieldVal}
                                  onChange={(e) => setNewFieldVal(e.target.value)}
                                  className="w-full px-2 py-1.5 bg-slate-50 hover:bg-white focus:bg-white border border-slate-200 text-xs rounded-lg outline-none font-medium focus:border-blue-400"
                                />
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (!newFieldName.trim()) return;
                            let parsedVal: any = newFieldVal;
                            if (newFieldType === "number") parsedVal = Number(newFieldVal) || 0;
                            else if (newFieldType === "boolean") parsedVal = newFieldVal.toLowerCase() === "true";
                            
                            const pathArr = newFieldName.trim().split(".");
                            handleUpdateNestedField(pathArr, parsedVal);
                            
                            setNewFieldName("");
                            setNewFieldVal("");
                          }}
                          disabled={!newFieldName.trim()}
                          className="w-full py-2 bg-slate-850 hover:bg-slate-905 text-white font-bold text-[11px] font-sans rounded-xl shadow-xs transition disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-4 h-4 shrink-0" />
                          Create custom field path
                        </button>
                        <p className="text-[9.5px] text-slate-450 font-sans italic text-center">Changes are autosaved securely to Firestore immediately</p>
                      </div>

                    </div>
                  )}
                </div>

              </div>
            )}
          </div>
        ) : (
          /* Developer Debug Console Mode (Retains original technical capability with nested panels for raw DB debuggers) */
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5" id="developer_console_grid">
            
            {/* Real-time Document Row List sidebar */}
            <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col h-[520px] shadow-sm overflow-hidden animate-fade-in">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
                <div>
                  <h3 className="font-sans font-bold text-sm text-slate-800 flex items-center gap-1.5">
                    <span>Documents</span>
                    <span className="bg-slate-150 text-slate-600 text-[10px] font-mono px-1.5 py-0.5 rounded font-bold">
                      /{selectedCollection}
                    </span>
                  </h3>
                  <p className="text-[10px] text-slate-500 font-sans mt-0.5">Stream lists dynamically</p>

                  {/* Compact statistics row to support comprehensive oversight */}
                  {(() => {
                    const activeStats = collectionStats[selectedCollection];
                    return (
                      <div className="flex flex-wrap gap-1.5 mt-2.5 text-[9px] font-mono text-slate-500 font-bold select-none leading-none">
                        <span className="flex items-center gap-1 bg-slate-100 border border-slate-200/55 rounded px-1.5 py-1" title="Total active database documents">
                          📂 {activeStats?.count ?? 0} docs
                        </span>
                        <span className="flex items-center gap-1 bg-slate-100 border border-slate-200/55 rounded px-1.5 py-1" title="Average JSON payload payload size estimate">
                          ⚡ {activeStats?.avgSize ?? 0} B avg
                        </span>
                        <span className="flex items-center gap-1 bg-slate-100 border border-slate-200/55 rounded px-1.5 py-1" title="Last modified ledger transaction date">
                          ⏱️ {activeStats?.lastModified ? formatTimeAgo(activeStats.lastModified) : "N/A"}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-2">
                  {/* Export triggers inside Developer console */}
                  <div className="flex bg-slate-200/80 p-0.5 rounded-lg border border-slate-300/60 text-[9px] font-sans font-extrabold select-none">
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className="px-1.5 py-1 rounded bg-transparent hover:bg-white text-slate-750 hover:text-emerald-700 transition font-extrabold"
                      title="Export filtered records directly to CSV"
                    >
                      CSV 📤
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className="px-1.5 py-1 rounded bg-transparent hover:bg-white text-slate-750 hover:text-blue-700 transition font-extrabold"
                      title="Export filtered records directly to JSON"
                    >
                      JSON 📤
                    </button>
                  </div>

                  <button
                    onClick={() => setIsCreatingDoc(!isCreatingDoc)}
                    className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-550 text-white rounded-lg text-xs font-sans font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Doc
                  </button>
                </div>
              </div>

              {/* Search and filter controls inside Developer Mode sidebar */}
              <div className="px-4 py-2.5 bg-slate-50/50 border-b border-slate-100 flex gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search documents..."
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 text-slate-800 rounded-xl text-xs font-sans placeholder-slate-400 focus:outline-none focus:border-blue-400 font-medium"
                  />
                  {searchText && (
                    <button 
                      type="button"
                      onClick={() => setSearchText("")} 
                      className="absolute right-2 top-2 text-slate-400 hover:text-slate-650 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-2 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-sans text-slate-600 outline-none focus:border-blue-400 cursor-pointer text-ellipsis overflow-hidden whitespace-nowrap max-w-[105px]"
                >
                  <option value="all">🔍 All</option>
                  {["users", "leave_requests", "salary_advance_requests", "overtime_clock_records", "tasks"].includes(selectedCollection) && (
                    <>
                      <option value="pending">⏳ Pending</option>
                      <option value="approved">✅ Approved</option>
                      <option value="rejected">❌ Rejected</option>
                      <option value="active">🟢 Active</option>
                    </>
                  )}
                </select>
              </div>

              {/* Status validation notices */}
              {statusMessage && (
                <div className="mx-5 mt-4 p-3 border rounded-lg text-[11px] font-sans flex items-start gap-1.5 shrink-0 bg-rose-50 border-rose-205 text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="flex-1 truncate">
                    <span className="font-bold">Notice: </span>
                    <span className="leading-snug">{statusMessage.msg}</span>
                  </div>
                </div>
              )}

              {/* Add Document interactive form */}
              <AnimatePresence>
                {isCreatingDoc && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="mx-5 my-3 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2 shrink-0 overflow-hidden"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-blue-600 uppercase font-sans">New Raw JSON Payload</span>
                      <button onClick={() => setIsCreatingDoc(false)} className="text-slate-450 hover:text-slate-650">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] text-slate-500 uppercase font-bold tracking-wide font-sans">Doc ID (leave empty for random UUID)</label>
                      <input
                        type="text"
                        placeholder="e.g. key_01"
                        value={newDocId}
                        onChange={(e) => setNewDocId(e.target.value)}
                        className="w-full px-2.5 py-1 bg-white border border-slate-200 text-xs rounded-lg font-mono focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] text-slate-500 uppercase font-bold tracking-wide font-sans">Payload JSON</label>
                      <textarea
                        value={newDocDataJson}
                        onChange={(e) => setNewDocDataJson(e.target.value)}
                        rows={4}
                        className="w-full p-2 bg-white border border-slate-200 text-xs rounded-lg font-mono focus:outline-none leading-relaxed"
                      />
                    </div>

                    <button
                      onClick={handleCreateDocument}
                      className="w-full py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-sans font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      setDoc Writing
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Real-time Document Row List */}
              <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2 scrollbar-thin" id="documents_scroller">
                {filteredDocuments.length === 0 ? (
                  <div className="h-full flex flex-col justify-center items-center text-center text-slate-450 space-y-2 py-8">
                    <FileText className="w-9 h-9 text-slate-300" />
                    <p className="text-xs font-sans font-semibold text-slate-600">No matching documents</p>
                  </div>
                ) : (
                  filteredDocuments.map((docItem) => (
                    <div
                      key={docItem.id}
                      className={`group flex items-center justify-between p-3 border rounded-xl cursor-pointer transition-all ${
                        selectedDocId === docItem.id
                          ? "bg-blue-50/70 border-blue-200 text-blue-700 font-bold font-sans"
                          : "bg-white border-slate-200/80 text-slate-700 hover:border-slate-300"
                      }`}
                      onClick={() => setSelectedDocId(docItem.id)}
                    >
                      <div className="overflow-hidden pr-2">
                        <p className="text-xs font-mono truncate">{docItem.id}</p>
                        <p className="text-[9px] text-slate-400 font-mono truncate">
                          {Object.keys(docItem.data).length} raw properties
                        </p>
                      </div>
                      
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteDocument(docItem.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 rounded-md"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Field Editor Detail Section column */}
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl h-[520px] flex flex-col overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
                <div>
                  <h3 className="font-sans font-bold text-sm text-slate-800 flex items-center gap-1.5">
                    <span>Inspect Target Attributes</span>
                    {selectedDocId && (
                      <span className="bg-slate-150 text-slate-650 text-[10px] font-mono px-1.5 py-0.5 rounded font-bold">
                        {selectedDocId}
                      </span>
                    )}
                  </h3>
                  <p className="text-[10px] text-slate-500 font-sans mt-0.5">Edit individual JSON objects</p>
                </div>
                {activeDocDetail && (
                  <div className="flex items-center gap-2">
                    {/* Compact Human-Readable Mode Toggle Toggle */}
                    <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[10px] font-sans font-semibold select-none">
                      <button
                        type="button"
                        onClick={() => setIsHumanReadableFirestore(true)}
                        className={`px-2 py-1 rounded transition-all cursor-pointer flex items-center gap-1 ${
                          isHumanReadableFirestore 
                            ? "bg-white text-blue-700 shadow-sm border border-slate-200/50 font-extrabold" 
                            : "text-slate-450 hover:text-slate-700"
                        }`}
                      >
                        👥 Human-Readable
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsHumanReadableFirestore(false)}
                        className={`px-2 py-1 rounded transition-all cursor-pointer flex items-center gap-1 ${
                          !isHumanReadableFirestore 
                            ? "bg-white text-slate-800 shadow-sm border border-slate-200/50 font-extrabold" 
                            : "text-slate-450 hover:text-slate-705"
                        }`}
                      >
                        🧬 Raw JSON
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(JSON.stringify(activeDocDetail.data, null, 2));
                        alert("Raw payload copied to clipboard");
                      }}
                      className="p-1 px-2 text-slate-600 hover:text-slate-800 flex items-center gap-1 text-[11px] font-sans border border-slate-200 bg-white rounded-lg cursor-pointer font-bold"
                    >
                      <Copy className="w-3.5 h-3.5 text-blue-500" />
                      Copy Raw JSON
                    </button>
                  </div>
                )}
              </div>

              {!activeDocDetail ? (
                <div className="flex-1 flex flex-col justify-center items-center text-center text-slate-400 p-6">
                  <Terminal className="w-10 h-10 text-slate-300 mb-2 animate-pulse" />
                  <h4 className="text-xs font-semibold font-sans mb-1 text-slate-600">Debugger Idle</h4>
                  <p className="text-[10px] text-slate-400 max-w-[220px]">
                    Select any doc to modify individual field values.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col h-full min-h-0">
                  <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-2.5 min-h-0 select-text font-mono text-xs">
                    {isHumanReadableFirestore ? (
                      <div className="space-y-4 font-sans text-xs">
                        {Object.keys(activeDocDetail.data).map((key) => {
                          const val = activeDocDetail.data[key];
                          const typ = typeof val;
                          
                          return (
                            <div key={key} className="p-4 bg-white border border-slate-200 rounded-2xl space-y-3.5 shadow-sm hover:border-blue-200 transition-all select-all">
                              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                <span className="font-extrabold text-slate-800 uppercase tracking-wide text-[11px]">
                                  {key.replace(/([A-Z])/g, " $1").trim()}
                                </span>
                                <span className="text-[9px] px-1.5 py-0.5 bg-slate-150 text-slate-550 rounded-md font-mono select-none uppercase font-bold">
                                  {typ}
                                </span>
                              </div>

                              {val === null ? (
                                <span className="text-slate-450 italic">None / null</span>
                              ) : typ === "object" ? (
                                Array.isArray(val) ? (
                                  <div className="space-y-2">
                                    <span className="text-[10px] font-bold text-slate-400 uppercase font-sans">Array list ({val.length} entries)</span>
                                    {val.map((item, idx) => (
                                      <div key={idx} className="p-2.5 bg-slate-50 border border-slate-150 rounded-xl flex items-center justify-between text-xs">
                                        <span className="font-mono text-[10px] text-slate-400 font-bold">Index [{idx}]</span>
                                        <span className="font-mono text-blue-700 font-bold truncate max-w-[200px]">
                                          {typeof item === "object" ? JSON.stringify(item) : String(item)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  /* Clean nested object cards key values */
                                  <div className="space-y-2.5">
                                    <span className="text-[10px] font-extrabold text-blue-600 uppercase font-sans block mb-1">Object Properties Table</span>
                                    {Object.keys(val).map((subKey) => {
                                      const subVal = val[subKey];
                                      return (
                                        <div key={subKey} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-150">
                                          <span className="text-[10px] font-semibold text-slate-600 truncate w-[120px]">
                                            {subKey.replace(/([A-Z])/g, " $1").trim()}:
                                          </span>
                                          <input
                                            type={typeof subVal === "number" ? "number" : "text"}
                                            defaultValue={String(subVal)}
                                            onBlur={async (e) => {
                                              let nextVal: any = e.target.value;
                                              if (typeof subVal === "number") nextVal = Number(e.target.value) || 0;
                                              if (typeof subVal === "boolean") nextVal = e.target.value.toLowerCase() === "true";
                                              if (nextVal !== subVal) {
                                                const updatedObj = { ...val, [subKey]: nextVal };
                                                await handleUpdateField(key, updatedObj);
                                              }
                                            }}
                                            className="w-full sm:w-[220px] px-2.5 py-1 bg-white border border-slate-200 text-xs rounded-lg select-text focus:border-blue-400 outline-none font-medium font-sans"
                                          />
                                        </div>
                                      );
                                    })}
                                  </div>
                                )
                              ) : (
                                /* Primitives directly editable inside elegant input */
                                <div className="space-y-1">
                                  <input
                                    type={typ === "number" ? "number" : "text"}
                                    defaultValue={String(val)}
                                    onBlur={async (e) => {
                                      let nextVal: any = e.target.value;
                                      if (typ === "number") nextVal = Number(e.target.value) || 0;
                                      if (typ === "boolean") nextVal = e.target.value.toLowerCase() === "true";
                                      if (nextVal !== val) {
                                        await handleUpdateField(key, nextVal);
                                      }
                                    }}
                                    className="w-full px-3 py-2 bg-slate-50/50 hover:bg-white focus:bg-white border border-slate-200 text-xs rounded-xl focus:border-blue-450 outline-none font-bold text-slate-800 font-sans"
                                    placeholder="Enter attribute value..."
                                  />
                                  <p className="text-[9px] text-slate-400 font-sans italic pl-1">Autosaves securely when your cursor leaves the input field</p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      /* Technical console schema code inspect blocks */
                      Object.keys(activeDocDetail.data).map((key) => {
                        const val = activeDocDetail.data[key];
                        const typ = typeof val;
                        const isEditing = editingFieldKey === key;

                        return (
                          <div key={key} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 hover:bg-slate-50/70">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1.5 font-bold">
                                <span className="text-purple-700">{key}</span>
                                <span className="text-[9px] px-1 bg-slate-100 text-slate-500 rounded font-normal uppercase">
                                  {typ}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    setEditingFieldKey(isEditing ? null : key);
                                    setEditingFieldValue(String(val));
                                    setEditingFieldType(typ as any);
                                  }}
                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-lg"
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                <button
                                  onClick={() => handleDeleteField(key)}
                                  className="p-1 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {isEditing ? (
                              <div className="flex gap-1.5 items-center mt-1">
                                <input
                                  type={editingFieldType === "number" ? "number" : "text"}
                                  value={editingFieldValue}
                                  onChange={(e) => setEditingFieldValue(e.target.value)}
                                  className="flex-1 px-2 py-1 bg-white border border-slate-200 text-xs rounded-lg"
                                />
                                <button
                                  onClick={() => {
                                    let processedVal: any = editingFieldValue;
                                    if (editingFieldType === "number") processedVal = Number(editingFieldValue) || 0;
                                    else if (editingFieldType === "boolean") processedVal = editingFieldValue === "true";
                                    handleUpdateField(key, processedVal);
                                    setEditingFieldKey(null);
                                  }}
                                  className="p-1 bg-emerald-600 text-white rounded-lg"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <p className="text-blue-800 break-all">{typeof val === "object" ? JSON.stringify(val) : String(val)}</p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Add Field Footer */}
                  <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-col gap-2 shrink-0">
                    <span className="text-[10px] font-bold text-slate-500 uppercase font-sans">Add Key Property</span>
                    <div className="grid grid-cols-12 gap-1.5">
                      <input
                        type="text"
                        placeholder="Key"
                        value={newFieldName}
                        onChange={(e) => setNewFieldName(e.target.value)}
                        className="col-span-4 px-2.5 py-1 bg-white border border-slate-200 text-xs rounded-lg"
                      />
                      <select
                        value={newFieldType}
                        onChange={(e) => setNewFieldType(e.target.value as any)}
                        className="col-span-3 px-1 py-1 bg-white border border-slate-200 text-xs rounded-lg"
                      >
                        <option value="string">string</option>
                        <option value="number">number</option>
                        <option value="boolean">boolean</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Value"
                        value={newFieldVal}
                        onChange={(e) => setNewFieldVal(e.target.value)}
                        className="col-span-3 px-2 py-1 bg-white border border-slate-200 text-xs rounded-lg"
                      />
                      <button
                        onClick={handleAddNewField}
                        className="col-span-2 py-1.5 bg-blue-600 text-white rounded-lg flex items-center justify-center cursor-pointer font-bold"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>
        )}

      </div>

    </div>
  );

  // Helper checking if collection belongs to core workflow status paths
  function theWorkflowCollection(name: string) {
    return ["leave_requests", "salary_advance_requests", "overtime_clock_records", "tasks"].includes(name);
  }

  // Deletions of listed identifiers safe check
  function handleDeleteSidebarDef(col: string) {
    handleDeleteCollectionDef(col);
  }
};
