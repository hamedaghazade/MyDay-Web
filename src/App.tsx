import { useCallback, useDeferredValue, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  type DocumentData,
} from "firebase/firestore";
import { auth, db, googleProvider, isFirebaseConfigured } from "./firebase";
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  BellOff,
  CalendarDays,
  Download,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Clock3,
  Flag,
  Inbox,
  LogOut,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  Repeat2,
  Sparkles,
  Sun,
  Target,
  UserCircle,
} from "lucide-react";
import { formatJalaliDate, jalaliParts } from "./jalaliCalendar.mjs";
import { JalaliCalendar } from "./components/JalaliCalendar";
import { CalendarViewControls } from "./components/CalendarViewControls";
import { JalaliDatePicker } from "./components/JalaliDatePicker";
import { TimePicker } from "./components/TimePicker";
import { TaskCard } from "./components/TaskCard";
import { PersonalWorkspace } from "./components/PersonalWorkspace";
import { createTaskCompletionId } from "./taskCompletionId.mjs";
import { isIsoDateKey, isTaskCompletedForOccurrence } from "./taskCompletionState.mjs";
import { matchesRecurrence } from "./recurrence.mjs";
import { sanitizeBlockedBy, wouldCreateDependencyCycle } from "./dependencyGraph.mjs";
import {
  deleteTask,
  saveTask,
  setTaskCompleted,
  toTaskRecord,
  type TaskCategory,
  type TaskDraft,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
  type Subtask,
} from "./taskService";

type TaskFilter = "ALL" | "TODAY" | "INBOX" | "SOMEDAY" | "COMPLETED";
type AppSection = "TASKS" | "CALENDAR" | "INSIGHTS" | "EISENHOWER" | "PERSONAL";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const TASK_FILTERS: [TaskFilter, string][] = [
  ["ALL", "همه"],
  ["TODAY", "امروز"],
  ["INBOX", "صندوق ورودی"],
  ["SOMEDAY", "شاید در آینده"],
  ["COMPLETED", "انجام‌شده"],
];

const CATEGORY_LABELS: Record<TaskCategory, string> = {
  WORK: "کاری",
  PERSONAL: "شخصی",
  STUDY: "آموزشی",
  HEALTH: "سلامت",
};
const PRIORITY_LABELS: Record<TaskPriority, string> = {
  HIGH: "زیاد",
  MEDIUM: "متوسط",
  LOW: "کم",
};
const STATUS_LABELS: Record<TaskStatus, string> = {
  ACTIVE: "فعال",
  INBOX: "صندوق ورودی",
  SOMEDAY: "شاید در آینده",
};

const PERSIAN_NUMBER_FORMATTER = new Intl.NumberFormat("fa-IR");

const WEEKDAY_OPTIONS: [number, string][] = [
  [0, "شنبه"], [1, "یکشنبه"], [2, "دوشنبه"], [3, "سه‌شنبه"],
  [4, "چهارشنبه"], [5, "پنجشنبه"], [6, "جمعه"],
];


function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toTimeValue(minutes?: number): string {
  if (minutes === undefined) return "";
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function shiftDateKey(key: string, days: number): string {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}



function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "عملیات ناموفق بود. دوباره تلاش کنید.";
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [completionStates, setCompletionStates] = useState<Record<string, boolean>>({});
  const [completionHistory, setCompletionHistory] = useState<{ dateKey: string; completed: boolean }[]>([]);
  const [workDaysMode, setWorkDaysMode] = useState<"SAT_TO_THU" | "SAT_TO_WED">("SAT_TO_THU");
  const [dataStatus, setDataStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [syncState, setSyncState] = useState<"synced" | "cached" | "pending">("cached");
  const [dataError, setDataError] = useState("");
  const [filter, setFilter] = useState<TaskFilter>("ALL");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [categoryFilter, setCategoryFilter] = useState<TaskCategory | "ALL">("ALL");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "ALL">("ALL");
  const [sortBy, setSortBy] = useState<"DATE_ASC" | "DATE_DESC" | "PRIORITY" | "TITLE">("DATE_ASC");
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [calendarView, setCalendarView] = useState<"MONTH" | "WEEK" | "DAY">("MONTH");
  const [isOnline, setIsOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => typeof window !== "undefined" && window.localStorage.getItem("myday-notifications") === "on");
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [editorTask, setEditorTask] = useState<TaskRecord | null | undefined>(undefined);
  const [actionTaskId, setActionTaskId] = useState("");
  const [section, setSection] = useState<AppSection>("TASKS");
  const [selectedDate, setSelectedDate] = useState(localDateKey());
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "light";
    return window.localStorage.getItem("myday-theme") === "dark" ? "dark" : "light";
  });
  const [designTheme, setDesignTheme] = useState(() => {
    if (typeof window === "undefined") return "sage";
    return window.localStorage.getItem("myday-design-theme") || "sage";
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.style = designTheme;
    window.localStorage.setItem("myday-theme", theme);
    window.localStorage.setItem("myday-design-theme", designTheme);
  }, [theme, designTheme]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!user || !db) {
      setTasks([]);
      setCompletionStates({});
      setCompletionHistory([]);
      setWorkDaysMode("SAT_TO_THU");
      setDataStatus("idle");
      setSyncState("cached");
      setDataError("");
      return;
    }

    setDataStatus("loading");
    setSyncState("cached");
    setDataError("");
    const snapshotMeta = new Map<string, { fromCache: boolean; hasPendingWrites: boolean }>();
    const updateSnapshotSync = (key: string, snapshot: { metadata: { fromCache: boolean; hasPendingWrites: boolean } }) => {
      snapshotMeta.set(key, { fromCache: snapshot.metadata.fromCache, hasPendingWrites: snapshot.metadata.hasPendingWrites });
      const states = [...snapshotMeta.values()];
      if (states.some((state) => state.hasPendingWrites)) setSyncState("pending");
      else if (states.length < 5 || states.some((state) => state.fromCache)) setSyncState("cached");
      else setSyncState("synced");
    };
    let taskRows: { id: string; data: DocumentData }[] = [];
    let detailRows: Record<string, DocumentData> = {};
    let subtaskRows: Record<string, DocumentData> = {};
    let completionRows: Record<string, boolean> = {};
    let completionHistoryRows: { dateKey: string; completed: boolean }[] = [];
    const publish = () => {
      const nextTasks = taskRows.flatMap(({ id, data }) => {
        if (data.userId !== user.uid) return [];
        const record = toTaskRecord(id, data, detailRows[id], subtaskRows[id]);
        return record ? [record] : [];
      });
      nextTasks.sort((a, b) =>
        a.dateKey.localeCompare(b.dateKey) ||
        (a.startMinute ?? 1440) - (b.startMinute ?? 1440) ||
        a.title.localeCompare(b.title, "fa"),
      );
      setTasks(nextTasks);
      setCompletionStates(completionRows);
      setCompletionHistory(completionHistoryRows);
      setDataStatus("ready");
    };

    const stopTasks = onSnapshot(
      collection(db, "users", user.uid, "tasks"),
      { includeMetadataChanges: true },
      (snapshot) => {
        updateSnapshotSync("tasks", snapshot);
        taskRows = snapshot.docs.map((item) => ({ id: item.id, data: item.data() }));
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );
    const stopDetails = onSnapshot(
      collection(db, "users", user.uid, "taskDetails"),
      { includeMetadataChanges: true },
      (snapshot) => {
        updateSnapshotSync("details", snapshot);
        detailRows = Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data()]));
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );
    const stopSubtasks = onSnapshot(
      collection(db, "users", user.uid, "taskSubtasks"),
      { includeMetadataChanges: true },
      (snapshot) => {
        updateSnapshotSync("subtasks", snapshot);
        subtaskRows = Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data()]));
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );
    const stopPreferences = onSnapshot(
      doc(db, "users", user.uid, "settings", "preferences"),
      { includeMetadataChanges: true },
      (snapshot) => {
        updateSnapshotSync("preferences", snapshot);
        const mode = snapshot.data()?.workDaysMode;
        setWorkDaysMode(mode === "SAT_TO_WED" ? "SAT_TO_WED" : "SAT_TO_THU");
      },
      () => setWorkDaysMode("SAT_TO_THU"),
    );
    const stopCompletions = onSnapshot(
      collection(db, "users", user.uid, "taskCompletions"),
      { includeMetadataChanges: true },
      (snapshot) => {
        updateSnapshotSync("completions", snapshot);
        completionRows = Object.fromEntries(snapshot.docs.map((item) => [
          createTaskCompletionId(String(item.data().taskId), String(item.data().dateKey)),
          item.data().completed === true,
        ]));
        completionHistoryRows = snapshot.docs.flatMap((item) => {
          const dateKey = item.data().dateKey;
          return isIsoDateKey(dateKey)
            ? [{ dateKey, completed: item.data().completed === true }]
            : [];
        });
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );

    return () => {
      stopTasks();
      stopDetails();
      stopSubtasks();
      stopCompletions();
      stopPreferences();
    };
  }, [user]);

  const today = localDateKey();
  const dependencyTasks = useMemo(() => tasks.map((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    const occurrenceDateKey = recurring && matchesRecurrence(task, today, workDaysMode) ? today : task.dateKey;
    return {
      ...task,
      completed: isTaskCompletedForOccurrence(task, completionStates, occurrenceDateKey),
    };
  }), [tasks, completionStates, today, workDaysMode]);
  const blockersByTaskId = useMemo(() => {
    const byId = new Map(dependencyTasks.map((task) => [task.id, task] as const));
    const result = new Map<string, Pick<TaskRecord, "id" | "title">[]>();
    for (const task of tasks) result.set(task.id, (task.blockedBy ?? []).flatMap((id) => {
      const blocker = byId.get(id);
      return blocker && !blocker.completed ? [{ id: blocker.id, title: blocker.title }] : [];
    }));
    return result;
  }, [tasks, dependencyTasks]);

  const visibleTasks = useMemo(() => {
    const normalizedSearch = deferredSearch.trim().toLocaleLowerCase("fa");
    const result = tasks.flatMap((task) => {
      const recurring = !!task.recurrence && task.recurrence !== "NONE";
      const dueToday = recurring ? matchesRecurrence(task, today, workDaysMode) : task.dateKey === today;
      const occurrenceDateKey = dueToday ? today : task.dateKey;
      const isCompleted = isTaskCompletedForOccurrence(task, completionStates, occurrenceDateKey);
      const matchesFilter =
        filter === "ALL" ||
        (filter === "TODAY" && dueToday && !isCompleted) ||
        (filter === "INBOX" && task.status === "INBOX" && !isCompleted) ||
        (filter === "SOMEDAY" && task.status === "SOMEDAY" && !isCompleted) ||
        (filter === "COMPLETED" && isCompleted);
      const matchesSearch = !normalizedSearch ||
        task.title.toLocaleLowerCase("fa").includes(normalizedSearch) ||
        task.notes.toLocaleLowerCase("fa").includes(normalizedSearch) ||
        task.tags.some((tag) => tag.toLocaleLowerCase("fa").includes(normalizedSearch));
      const matchesCategory = categoryFilter === "ALL" || task.category === categoryFilter;
      const matchesPriority = priorityFilter === "ALL" || task.priority === priorityFilter;
      return matchesFilter && matchesSearch && matchesCategory && matchesPriority ? [{ ...task, occurrenceDateKey, dueToday }] : [];
    });
    const priorityRank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    result.sort((a, b) => {
      if (sortBy === "DATE_DESC") return b.dateKey.localeCompare(a.dateKey) || (b.startMinute ?? -1) - (a.startMinute ?? -1);
      if (sortBy === "PRIORITY") return priorityRank[a.priority] - priorityRank[b.priority] || a.dateKey.localeCompare(b.dateKey);
      if (sortBy === "TITLE") return a.title.localeCompare(b.title, "fa");
      return a.dateKey.localeCompare(b.dateKey) || (a.startMinute ?? 1440) - (b.startMinute ?? 1440);
    });
    return result;
  }, [tasks, completionStates, filter, deferredSearch, today, workDaysMode, categoryFilter, priorityFilter, sortBy]);

  const dashboardStats = useMemo(() => {
    const categoryCounts: Record<TaskCategory, number> = { WORK: 0, PERSONAL: 0, STUDY: 0, HEALTH: 0 };
    const priorityCounts: Record<TaskPriority, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };
    let openCount = 0, overdueCount = 0, estimatedMinutesTotal = 0, actualMinutesTotal = 0, actualTrackedCount = 0, todayCompletedCount = 0;
    for (const task of tasks) {
      const recurring = !!task.recurrence && task.recurrence !== "NONE";
      const dueToday = recurring ? matchesRecurrence(task, today, workDaysMode) : task.dateKey === today;
      const occurrenceDateKey = dueToday ? today : task.dateKey;
      const completed = isTaskCompletedForOccurrence(task, completionStates, occurrenceDateKey);
      if (!completed) openCount += 1;
      if (!recurring && task.dateKey < today && !completed) overdueCount += 1;
      if (dueToday && isTaskCompletedForOccurrence(task, completionStates, today)) todayCompletedCount += 1;
      categoryCounts[task.category] += 1;
      priorityCounts[task.priority] += 1;
      estimatedMinutesTotal += task.durationMinutes;
      if (typeof task.actualMinutes === "number") { actualMinutesTotal += task.actualMinutes; actualTrackedCount += 1; }
    }
    return {
      openCount, overdueCount, completedCount: tasks.length - openCount,
      completionRate: tasks.length ? Math.round(((tasks.length - openCount) / tasks.length) * 100) : 0,
      categoryCounts, priorityCounts, estimatedMinutesTotal, actualMinutesTotal, actualTrackedCount, todayCompletedCount,
    };
  }, [tasks, completionStates, today, workDaysMode]);
  const { openCount, completedCount, completionRate, overdueCount, estimatedMinutesTotal, actualMinutesTotal, actualTrackedCount } = dashboardStats;

  const todayTasks = useMemo(() => tasks.flatMap((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    const due = recurring ? matchesRecurrence(task, today, workDaysMode) : task.dateKey === today;
    return due ? [{ ...task, occurrenceDateKey: today, dueToday: true }] : [];
  }), [tasks, today, workDaysMode]);

  const selectedDateTasks = useMemo(() => tasks.flatMap((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    const due = recurring ? matchesRecurrence(task, selectedDate, workDaysMode) : task.dateKey === selectedDate;
    return due ? [{ ...task, occurrenceDateKey: selectedDate, dueToday: selectedDate === today }] : [];
  }), [tasks, selectedDate, today, workDaysMode]);

  const eisenhowerTasks = useMemo(() => tasks.flatMap((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    const dueToday = recurring ? matchesRecurrence(task, today, workDaysMode) : task.dateKey <= today;
    const occurrenceDateKey = recurring ? today : task.dateKey;
    const completed = isTaskCompletedForOccurrence(task, completionStates, occurrenceDateKey);
    return completed ? [] : [{ ...task, occurrenceDateKey, dueToday, urgent: dueToday }];
  }), [tasks, today, workDaysMode, completionStates]);

  const categoryStats = useMemo(() => Object.entries(CATEGORY_LABELS).map(([key, label]) => ({
    label, count: dashboardStats.categoryCounts[key as TaskCategory],
  })), [dashboardStats]);
  const priorityStats = useMemo(() => Object.entries(PRIORITY_LABELS).map(([key, label]) => ({
    label, count: dashboardStats.priorityCounts[key as TaskPriority], key,
  })), [dashboardStats]);
  const todayFocusTasks = useMemo(() => todayTasks.filter((task) => task.topPriority || task.priority === "HIGH").slice(0, 3), [todayTasks]);
  const weeklyCompletionStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of completionHistory) if (item.completed) counts.set(item.dateKey, (counts.get(item.dateKey) ?? 0) + 1);
    return Array.from({ length: 7 }, (_, index) => {
      const dateKey = shiftDateKey(today, index - 6);
      return { dateKey, label: formatJalaliDate(dateKey, { weekday: "short", day: "numeric" }), count: counts.get(dateKey) ?? 0 };
    });
  }, [today, completionHistory]);
  const weeklyCompletionMax = useMemo(() => Math.max(1, ...weeklyCompletionStats.map((item) => item.count)), [weeklyCompletionStats]);

  const selectFilter = (nextFilter: TaskFilter) => {
    setSection("TASKS");
    setFilter(nextFilter);
  };

  const selectSection = (nextSection: AppSection) => {
    setSection(nextSection);
    if (nextSection === "TASKS") setFilter("TODAY");
  };

  async function handleGoogleSignIn() {
    if (!auth) return;
    setBusy(true);
    setError("");
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    if (!auth) return;
    setBusy(true);
    setError("");
    try {
      await signOut(auth);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTask(draft: TaskDraft) {
    if (!user || !db) return;
    setActionTaskId(editorTask && editorTask !== null ? editorTask.id : "new");
    setError("");
    try {
      await saveTask(db, user.uid, editorTask && editorTask !== null ? editorTask.id : null, draft);
      setEditorTask(undefined);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setActionTaskId("");
    }
  }

  const handleToggleTask = useCallback(async (task: TaskRecord, occurrenceDateKey: string, completed: boolean) => {
    if (!user || !db) return;
    setActionTaskId(task.id);
    setError("");
    try {
      await setTaskCompleted(db, user.uid, task, occurrenceDateKey, completed, workDaysMode);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setActionTaskId("");
    }
  }, [user, db, workDaysMode]);

  const selectedVisibleTasks = useMemo(() => {
    const selected = new Set(selectedTaskIds);
    return visibleTasks.filter((task) => selected.has(task.id));
  }, [visibleTasks, selectedTaskIds]);

  useEffect(() => {
    const visibleIds = new Set(visibleTasks.map((task) => task.id));
    setSelectedTaskIds((current) => {
      const next = current.filter((id) => visibleIds.has(id));
      return next.length === current.length ? current : next;
    });
  }, [visibleTasks]);

  async function handleBulkComplete() {
    if (!user || !db || selectedVisibleTasks.length === 0) return;
    setActionTaskId("bulk");
    setError("");
    try {
      await Promise.all(selectedVisibleTasks
        .filter((task) => !isTaskCompletedForOccurrence(task, completionStates, task.occurrenceDateKey))
        .map((task) => setTaskCompleted(db!, user.uid, task, task.occurrenceDateKey, true, workDaysMode)));
      setSelectedTaskIds([]);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setActionTaskId("");
    }
  }

  async function handleBulkDelete() {
    if (!user || !db || selectedVisibleTasks.length === 0) return;
    if (!isOnline) { setError("برای حذف گروهی و پاک‌سازی سوابق تکمیل، اتصال اینترنت لازم است."); return; }
    if (!window.confirm(`حذف ${selectedVisibleTasks.length} کار انتخاب‌شده و سوابق تکمیل آن‌ها؟ این عملیات قابل بازگشت نیست.`)) return;
    setActionTaskId("bulk");
    setError("");
    try {
      await Promise.all(selectedVisibleTasks.map((task) => deleteTask(db!, user.uid, task.id)));
      setSelectedTaskIds([]);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setActionTaskId("");
    }
  }

  async function handleNotificationToggle() {
    if (!("Notification" in window)) {
      setError("این مرورگر از اعلان‌های دسکتاپ پشتیبانی نمی‌کند.");
      return;
    }
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      window.localStorage.setItem("myday-notifications", "off");
      return;
    }
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission === "granted") {
      setNotificationsEnabled(true);
      window.localStorage.setItem("myday-notifications", "on");
      setError("");
    } else {
      setError("مجوز اعلان داده نشد. از تنظیمات مرورگر آن را فعال کنید.");
    }
  }

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    return () => window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
  }, []);

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted" || choice.outcome === "dismissed") setInstallPrompt(null);
  }

  useEffect(() => {
    const updateOnline = () => setIsOnline(true);
    const updateOffline = () => setIsOnline(false);
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOffline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOffline);
    };
  }, []);

  useEffect(() => {
    if (!notificationsEnabled || !user || !("Notification" in window) || Notification.permission !== "granted") return;
    const notifyDueTasks = () => {
      const now = new Date();
      const dateKey = localDateKey(now);
      const minute = now.getHours() * 60 + now.getMinutes();
      for (const task of tasks) {
        if (task.startMinute === undefined) continue;
        const recurring = !!task.recurrence && task.recurrence !== "NONE";
        const due = recurring ? matchesRecurrence(task, dateKey, workDaysMode) : task.dateKey === dateKey;
        if (!due || task.startMinute > minute || minute - task.startMinute > 1) continue;
        if (isTaskCompletedForOccurrence(task, completionStates, dateKey)) continue;
        const key = `myday-notified-${task.id}-${dateKey}`;
        if (window.localStorage.getItem(key)) continue;
        new Notification("یادآوری MyDay", { body: task.title, tag: key });
        window.localStorage.setItem(key, "1");
      }
    };
    notifyDueTasks();
    const timer = window.setInterval(notifyDueTasks, 30000);
    return () => window.clearInterval(timer);
  }, [notificationsEnabled, user, tasks, completionStates, workDaysMode]);

  const handleDeleteTask = useCallback(async (task: TaskRecord) => {
    if (!user || !db) return;
    if (!isOnline) { setError("برای حذف کار و پاک‌سازی سوابق تکمیل، اتصال اینترنت لازم است."); return; }
    const confirmed = window.confirm(`کار «${task.title}» و سوابق تکمیل آن حذف شود؟ این عملیات قابل بازگشت نیست.`);
    if (!confirmed) return;
    setActionTaskId(task.id);
    setError("");
    try {
      await deleteTask(db, user.uid, task.id);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setActionTaskId("");
    }
  }, [user, db, isOnline]);
  const handleSelectTask = useCallback((taskId: string, selected: boolean) => {
    setSelectedTaskIds((current) => selected ? (current.includes(taskId) ? current : [...current, taskId]) : current.filter((id) => id !== taskId));
  }, []);
  const handleEditTask = useCallback((task: TaskRecord) => setEditorTask(task), []);

  if (!isFirebaseConfigured) {
    return (
      <main className="auth-shell">
        <section className="auth-card setup-card">
          <a className="brand" href="./"><span className="brand-mark"><CheckCircle2 size={20} /></span><span>MyDay</span></a>
          <div className="eyebrow">راه‌اندازی نسخه وب</div>
          <h1>اتصال به فضای ابری هنوز آماده نیست.</h1>
          <p className="intro">متغیرهای Firebase را در تنظیمات محیطی پروژه تعریف کنید تا ورود و همگام‌سازی فعال شود.</p>
        </section>
      </main>
    );
  }

  if (!authReady) {
    return <main className="loading-screen"><div className="loading-orbit" /><span>در حال بررسی وضعیت ورود…</span></main>;
  }

  if (!user) {
    return (
      <main className="auth-shell">
        <div className="auth-glow auth-glow-one" />
        <div className="auth-glow auth-glow-two" />
        <section className="auth-card">
          <a className="brand auth-brand" href="./">
            <span className="brand-mark"><CheckCircle2 size={20} /></span>
            <span>MyDay</span>
          </a>
          <div className="auth-art" aria-hidden="true">
            <div className="auth-art-ring ring-one" />
            <div className="auth-art-ring ring-two" />
            <div className="auth-art-center"><Target size={38} strokeWidth={1.5} /></div>
            <span className="auth-art-dot dot-one" />
            <span className="auth-art-dot dot-two" />
            <span className="auth-art-dot dot-three" />
          </div>
          <div className="eyebrow">فضای شخصی برنامه‌ریزی</div>
          <h1>روزت را با وضوح و تمرکز بیشتری پیش ببر.</h1>
          <p className="intro">کارها، اولویت‌ها و برنامه روزانه‌ات را در یک فضای ساده مدیریت کن؛ اطلاعات با نسخه اندروید همگام می‌ماند.</p>
          <button className="google-button" onClick={handleGoogleSignIn} disabled={busy}>
            <GoogleMark />{busy ? "در حال اتصال…" : "ورود با حساب Google"}
          </button>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="auth-footnote"><CheckCircle2 size={15} /> ورود با همان حساب Google نسخه اندروید</div>
        </section>
        <footer className="auth-footer"><span>MyDay</span><span>نسخه وب · طراحی راست‌چین</span></footer>
      </main>
    );
  }

  const pageTitle = section === "CALENDAR"
    ? "تقویم برنامه‌ریزی"
    : section === "INSIGHTS"
      ? "گزارش عملکرد"
      : section === "EISENHOWER"
        ? "ماتریس آیزنهاور"
      : section === "PERSONAL"
        ? "عادت‌ها و ژورنال"
      : filter === "TODAY"
        ? "برنامه امروز"
        : filter === "INBOX"
          ? "صندوق ورودی"
          : filter === "SOMEDAY"
            ? "شاید در آینده"
            : filter === "COMPLETED"
              ? "کارهای انجام‌شده"
              : "همه کارها";

  const pageDescription = section === "CALENDAR"
    ? "برنامه و موعدهای خود را در تقویم شمسی مرور کنید."
    : section === "INSIGHTS"
      ? "نمایی خلاصه از وضعیت کارها و توزیع اولویت‌ها."
      : section === "EISENHOWER"
        ? "کارها را بر اساس اهمیت و فوریت دسته‌بندی کنید."
      : section === "PERSONAL"
        ? "عادت‌ها، ثبت حال‌وهوای روزانه و مرور استمرار."
      : filter === "TODAY"
        ? formatJalaliDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : "کارها را ثبت کنید، اولویت بدهید و روند انجام آن‌ها را دنبال کنید.";

  return (
    <main className="app-frame">
      <a className="skip-link" href="#main-content">رفتن به محتوای اصلی</a>
      <aside className="sidebar">
        <a className="brand sidebar-brand" href="./" onClick={(event) => { event.preventDefault(); selectFilter("TODAY"); }}>
          <span className="brand-mark"><CheckCircle2 size={21} /></span>
          <span className="brand-copy"><strong>MyDay</strong><small>برنامه‌ریز روزانه</small></span>
        </a>

        <div className="sidebar-scroll">
          <div className="sidebar-label">فضای کار</div>
          <nav className="sidebar-nav" aria-label="ناوبری اصلی">
            <button type="button" className={"nav-link" + (section === "TASKS" && filter === "TODAY" ? " active" : "")} onClick={() => { selectFilter("TODAY"); setSelectedDate(today); }}>
              <CalendarDays size={18} /><span>برنامه امروز</span><kbd>۱</kbd>
            </button>
            <button type="button" className={"nav-link" + (section === "CALENDAR" ? " active" : "")} onClick={() => selectSection("CALENDAR")}>
              <CalendarDays size={18} /><span>تقویم</span>
            </button>
            <button type="button" className={"nav-link" + (section === "EISENHOWER" ? " active" : "")} onClick={() => selectSection("EISENHOWER")}>
              <LayoutGrid size={18} /><span>ماتریس آیزنهاور</span>
            </button>
            <button type="button" className={"nav-link" + (section === "TASKS" && filter === "ALL" ? " active" : "")} onClick={() => selectFilter("ALL")}>
              <ClipboardList size={18} /><span>همه کارها</span><em>{PERSIAN_NUMBER_FORMATTER.format(tasks.length)}</em>
            </button>
            <button type="button" className={"nav-link" + (section === "TASKS" && filter === "INBOX" ? " active" : "")} onClick={() => selectFilter("INBOX")}>
              <Inbox size={18} /><span>صندوق ورودی</span>
            </button>
            <button type="button" className={"nav-link" + (section === "TASKS" && filter === "SOMEDAY" ? " active" : "")} onClick={() => selectFilter("SOMEDAY")}>
              <Target size={18} /><span>شاید در آینده</span>
            </button>
            <button type="button" className={"nav-link" + (section === "TASKS" && filter === "COMPLETED" ? " active" : "")} onClick={() => selectFilter("COMPLETED")}>
              <CheckCircle2 size={18} /><span>انجام‌شده‌ها</span>
            </button>
          </nav>

          <div className="sidebar-label sidebar-label-spaced">مرور و تحلیل</div>
          <nav className="sidebar-nav">
            <button type="button" className={"nav-link" + (section === "PERSONAL" ? " active" : "")} onClick={() => selectSection("PERSONAL")}>
              <Sparkles size={18} /><span>عادت‌ها و ژورنال</span>
            </button>
            <button type="button" className={"nav-link" + (section === "INSIGHTS" ? " active" : "")} onClick={() => selectSection("INSIGHTS")}>
              <BarChart3 size={18} /><span>گزارش عملکرد</span>
            </button>
          </nav>

          <div className="sidebar-note">
            <span className="sidebar-note-icon"><Target size={17} /></span>
            <div><strong>یک کار، یک تمرکز</strong><p>اولویت‌های اصلی را مشخص کن و قدم‌به‌قدم پیش برو.</p></div>
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="profile-row">
            {user.photoURL
              ? <img className="avatar" src={user.photoURL} alt="" loading="lazy" referrerPolicy="no-referrer" />
              : <span className="avatar avatar-fallback"><UserCircle size={20} /></span>}
            <span className="profile-copy"><strong>{user.displayName || "کاربر MyDay"}</strong><small>{user.email}</small></span>
          </div>
          <div className="sidebar-footer-actions">
            <label className="palette-picker"><span>قالب ظاهری</span><select value={designTheme} onChange={(event) => setDesignTheme(event.target.value)} aria-label="انتخاب قالب ظاهری"><option value="sage">مینیمال سبز</option><option value="editorial">مجله‌ای</option><option value="studio">استودیو شیشه‌ای</option><option value="compact">فشرده و حرفه‌ای</option><option value="soft">کارت‌های نرم</option></select></label>
            <button type="button" className="footer-action" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              <span>{theme === "dark" ? "حالت روشن" : "حالت تاریک"}</span>
            </button>
            <button type="button" className="footer-action logout-action" onClick={handleSignOut} disabled={busy}>
              <LogOut size={16} /><span>خروج</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="app-main" id="main-content" tabIndex={-1}>
        <header className="topbar">
          <div className="topbar-context">
            <div className="mobile-brand"><span className="brand-mark"><CheckCircle2 size={18} /></span><strong>MyDay</strong></div>
            <div className={"sync-indicator " + (isOnline && dataStatus === "ready" && syncState === "synced" ? "is-connected" : "")} aria-live="polite">
              <span className="sync-dot" />
              {!isOnline ? "آفلاین · تغییرات پس از اتصال همگام می‌شوند" : dataStatus === "loading" ? "در حال همگام‌سازی" : dataStatus === "error" ? "خطای همگام‌سازی" : syncState === "pending" ? "تغییرات در انتظار ارسال" : syncState === "cached" ? "داده‌های محلی · بررسی اتصال" : dataStatus === "ready" ? "همگام با فضای ابری" : "وضعیت اتصال"}
            </div>
          </div>
          <div className="topbar-actions">
            {installPrompt && <button type="button" className="install-app-button" onClick={() => void handleInstallApp()}><Download size={15}/><span>نصب برنامه</span></button>}
            <button type="button" className={"icon-button notification-button " + (notificationsEnabled ? "is-enabled" : "")} onClick={() => void handleNotificationToggle()} aria-label={notificationsEnabled ? "خاموش کردن یادآورها" : "فعال‌سازی یادآورها"} aria-pressed={notificationsEnabled} title={notificationsEnabled ? "یادآورها روشن هستند" : "فعال‌سازی یادآورها"}>{notificationsEnabled ? <Bell size={18} /> : <BellOff size={18} />}</button>
            <select className="topbar-palette-picker" value={designTheme} onChange={(event) => setDesignTheme(event.target.value)} aria-label="انتخاب قالب ظاهری"><option value="sage">مینیمال</option><option value="editorial">مجله‌ای</option><option value="studio">شیشه‌ای</option><option value="compact">فشرده</option><option value="soft">نرم</option></select>
            <button type="button" className="icon-button theme-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "فعال‌سازی حالت روشن" : "فعال‌سازی حالت تاریک"}>
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button type="button" className="primary-button add-task-button" onClick={() => setEditorTask(null)}>
              <Plus size={18} /><span>کار جدید</span>
            </button>
            <button type="button" className="topbar-logout" onClick={handleSignOut} disabled={busy} aria-label="خروج از حساب"><LogOut size={17} /></button>
          </div>
        </header>

        <div className="content-shell">
          <section className="dashboard-heading">
            <div>
              <div className="eyebrow">{section === "CALENDAR" ? "برنامه‌ریزی" : section === "INSIGHTS" ? "نمای کلی" : "فضای شخصی شما"}</div>
              <h1>{pageTitle}</h1>
              <p>{pageDescription}</p>
            </div>
            <div className="heading-date">
              <CalendarDays size={17} />
              <span>{formatJalaliDate(today, { day: "numeric", month: "long", year: "numeric" })}</span>
            </div>
          </section>

          {section === "TASKS" && (
            <>
              <section className="stats-row" aria-label="خلاصه کارها">
                <button type="button" className="stat-card" onClick={() => selectFilter("ALL")}>
                  <span className="stat-icon sage"><ClipboardList size={18} /></span>
                  <span className="stat-copy"><small>همه کارها</small><strong>{PERSIAN_NUMBER_FORMATTER.format(tasks.length)}</strong></span>
                  <ArrowUpRight className="stat-arrow" size={16} />
                </button>
                <button type="button" className="stat-card" onClick={() => selectFilter("TODAY")}>
                  <span className="stat-icon amber"><Clock3 size={18} /></span>
                  <span className="stat-copy"><small>در انتظار انجام</small><strong>{PERSIAN_NUMBER_FORMATTER.format(openCount)}</strong></span>
                  <ArrowUpRight className="stat-arrow" size={16} />
                </button>
                <button type="button" className="stat-card" onClick={() => selectFilter("COMPLETED")}>
                  <span className="stat-icon green"><CheckCircle2 size={18} /></span>
                  <span className="stat-copy"><small>انجام‌شده</small><strong>{PERSIAN_NUMBER_FORMATTER.format(completedCount)}</strong></span>
                  <ArrowUpRight className="stat-arrow" size={16} />
                </button>
                <button type="button" className="stat-card" onClick={() => { selectFilter("TODAY"); setSelectedDate(today); }}>
                  <span className="stat-icon blue"><CalendarDays size={18} /></span>
                  <span className="stat-copy"><small>کارهای امروز</small><strong>{PERSIAN_NUMBER_FORMATTER.format(todayTasks.length)}</strong></span>
                  <ArrowUpRight className="stat-arrow" size={16} />
                </button>
              </section>

              {filter === "TODAY" && todayFocusTasks.length > 0 && (
                <section className="focus-panel">
                  <div className="focus-panel-heading">
                    <div><span className="eyebrow">تمرکز امروز</span><h2>اولویت‌های اصلی</h2></div>
                    <span className="focus-count">{PERSIAN_NUMBER_FORMATTER.format(todayFocusTasks.length)} مورد</span>
                  </div>
                  <div className="focus-list">
                    {todayFocusTasks.map((task, index) => (
                      <button type="button" className="focus-item" key={task.id} onClick={() => setEditorTask(task)}>
                        <span className="focus-index">{PERSIAN_NUMBER_FORMATTER.format(index + 1)}</span>
                        <span className="focus-copy"><strong>{task.title}</strong><small>{task.startMinute === undefined ? "بدون ساعت مشخص" : toTimeValue(task.startMinute)} · {CATEGORY_LABELS[task.category]}</small></span>
                        <ArrowUpRight size={16} />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              <section className="task-workspace">
                <div className="workspace-toolbar">
                  <div className="workspace-title">
                    <div><span className="eyebrow">فهرست کارها</span><h2>{pageTitle}</h2></div>
                    <span className="result-count">{PERSIAN_NUMBER_FORMATTER.format(visibleTasks.length)} مورد</span>
                  </div>
                  <div className="toolbar-controls">
                    <div className="filter-tabs" role="tablist" aria-label="فیلتر کارها">
                      {TASK_FILTERS.map(([key, label]) => (
                        <button key={key} role="tab" aria-selected={filter === key}
                          className={filter === key ? "filter-tab active" : "filter-tab"}
                          onClick={() => selectFilter(key)}>{label}</button>
                      ))}
                    </div>
                    <div className="advanced-filters">
                      <label><span>دسته</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as TaskCategory | "ALL")}><option value="ALL">همه دسته‌ها</option>{Object.entries(CATEGORY_LABELS).map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></label>
                      <label><span>اولویت</span><select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as TaskPriority | "ALL")}><option value="ALL">همه اولویت‌ها</option>{Object.entries(PRIORITY_LABELS).map(([key,label]) => <option value={key} key={key}>{label}</option>)}</select></label>
                      <label><span>مرتب‌سازی</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)}><option value="DATE_ASC">موعد نزدیک‌تر</option><option value="DATE_DESC">موعد دورتر</option><option value="PRIORITY">اولویت بالاتر</option><option value="TITLE">عنوان</option></select></label>
                    </div>
                    <label className="search-box">
                      <Search size={16} aria-hidden="true" />
                      <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجو در عنوان، یادداشت و برچسب…" />
                    </label>
                    <div className="bulk-toolbar">
                      <label className="bulk-select-all"><input type="checkbox" checked={visibleTasks.length > 0 && visibleTasks.every((task) => selectedTaskIds.includes(task.id))} onChange={(event) => setSelectedTaskIds(event.target.checked ? visibleTasks.map((task) => task.id) : [])} /><span>انتخاب همه نتایج</span></label>
                      {selectedVisibleTasks.length > 0 && <><span className="bulk-count">{PERSIAN_NUMBER_FORMATTER.format(selectedVisibleTasks.length)} انتخاب</span><button type="button" className="secondary-button" onClick={() => void handleBulkComplete()} disabled={actionTaskId === "bulk"}>تکمیل انتخاب‌شده‌ها</button><button type="button" className="danger-button" onClick={() => void handleBulkDelete()} disabled={actionTaskId === "bulk"}>حذف انتخاب‌شده‌ها</button></>}
                    </div>
                  </div>
                </div>

                {dataStatus === "loading" && <div className="empty-state"><div className="loading-orbit" /><h2>در حال همگام‌سازی کارها…</h2><p>اطلاعات فضای ابری در حال دریافت است.</p></div>}
                {dataStatus === "error" && <div className="inline-error" role="alert">{dataError}</div>}
                {dataStatus === "ready" && visibleTasks.length === 0 && (
                  <div className="empty-state">
                    <span className="empty-icon"><CheckCircle2 size={22} /></span>
                    <h2>{search ? "نتیجه‌ای پیدا نشد" : "در این بخش کاری وجود ندارد"}</h2>
                    <p>{search ? "عبارت جست‌وجو را تغییر دهید." : "برای شروع، اولین کار خود را ثبت کنید."}</p>
                    {!search && <button className="primary-button" onClick={() => setEditorTask(null)}><Plus size={17} />ایجاد اولین کار</button>}
                  </div>
                )}
                {dataStatus === "ready" && visibleTasks.length > 0 && (
                  <div className="task-list">
                    {visibleTasks.map((task) => {
                      const completed = isTaskCompletedForOccurrence(task, completionStates, task.occurrenceDateKey);
                      const blockers = blockersByTaskId.get(task.id) ?? [];
                      return (
                        <TaskCard
                          key={task.id}
                          task={task}
                          completed={completed}
                          blockers={blockers}
                          busy={actionTaskId === task.id || actionTaskId === "bulk"}
                          selected={selectedTaskIds.includes(task.id)}
                          onSelect={handleSelectTask}
                          onToggle={handleToggleTask}
                          onEdit={handleEditTask}
                          onDelete={handleDeleteTask}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {section === "CALENDAR" && (
            <div className="calendar-layout">
              <div className="calendar-main-column">
                <CalendarViewControls mode={calendarView} selectedDate={selectedDate} today={today} workDaysMode={workDaysMode} onModeChange={setCalendarView} onSelectDate={setSelectedDate} />
                {calendarView === "MONTH" && <JalaliCalendar selectedDate={selectedDate} today={today} tasks={tasks} workDaysMode={workDaysMode} onSelectDate={setSelectedDate} />}
              </div>
              <section className="agenda-panel">
                <div className="agenda-heading">
                  <div><span className="eyebrow">برنامه روز انتخاب‌شده</span><h2>{formatJalaliDate(selectedDate, { weekday: "long", day: "numeric", month: "long" })}</h2></div>
                  <span className="result-count">{PERSIAN_NUMBER_FORMATTER.format(selectedDateTasks.length)} مورد</span>
                </div>
                {selectedDateTasks.length === 0 ? (
                  <div className="empty-state compact-empty"><span className="empty-icon"><CalendarDays size={21} /></span><h2>برای این روز کاری ثبت نشده</h2><p>می‌توانید یک کار جدید برای این تاریخ ایجاد کنید.</p><button className="primary-button" onClick={() => setEditorTask(null)}><Plus size={16} />ثبت کار</button></div>
                ) : (
                  <div className="task-list agenda-list">
                    {selectedDateTasks.map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        completed={isTaskCompletedForOccurrence(task, completionStates, task.occurrenceDateKey)}
                        blockers={blockersByTaskId.get(task.id) ?? []}
                        busy={actionTaskId === task.id}
                        onToggle={handleToggleTask}
                        onEdit={handleEditTask}
                        onDelete={handleDeleteTask}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {section === "EISENHOWER" && (
            <section className="eisenhower-page" aria-label="ماتریس آیزنهاور">
              <div className="eisenhower-intro"><div><span className="eyebrow">مدیریت اولویت‌ها</span><h2>اول مهم‌ها، بعد فوری‌ها</h2><p>فوریت بر اساس موعد امروز یا گذشته و اهمیت بر اساس اولویت ثبت‌شده محاسبه می‌شود.</p></div><span className="eisenhower-total">{PERSIAN_NUMBER_FORMATTER.format(eisenhowerTasks.length)} کار باز</span></div>
              <div className="eisenhower-grid">
                {([
                  { id: "do", title: "انجام دهید", subtitle: "مهم و فوری", tasks: eisenhowerTasks.filter((task) => task.priority === "HIGH" && task.urgent), tone: "do" },
                  { id: "plan", title: "برنامه‌ریزی کنید", subtitle: "مهم، غیرفوری", tasks: eisenhowerTasks.filter((task) => task.priority === "HIGH" && !task.urgent), tone: "plan" },
                  { id: "delegate", title: "واگذار کنید", subtitle: "کم‌اهمیت، فوری", tasks: eisenhowerTasks.filter((task) => task.priority !== "HIGH" && task.urgent), tone: "delegate" },
                  { id: "drop", title: "حذف یا محدود کنید", subtitle: "کم‌اهمیت و غیرفوری", tasks: eisenhowerTasks.filter((task) => task.priority !== "HIGH" && !task.urgent), tone: "drop" },
                ] as const).map((quadrant) => (
                  <section className={"eisenhower-quadrant " + quadrant.tone} key={quadrant.id}>
                    <header><div><h3>{quadrant.title}</h3><p>{quadrant.subtitle}</p></div><strong>{PERSIAN_NUMBER_FORMATTER.format(quadrant.tasks.length)}</strong></header>
                    {quadrant.tasks.length ? <div className="task-list">{quadrant.tasks.map((task) => <TaskCard key={task.id} task={task} completed={false} blockers={blockersByTaskId.get(task.id) ?? []} busy={actionTaskId === task.id} onToggle={handleToggleTask} onEdit={handleEditTask} onDelete={handleDeleteTask} />)}</div> : <div className="eisenhower-empty">فعلاً کاری در این بخش نیست.</div>}
                  </section>
                ))}
              </div>
            </section>
          )}

          {section === "PERSONAL" && (
            <PersonalWorkspace userId={user.uid} today={today} tasks={tasks} workDaysMode={workDaysMode} onEditTask={handleEditTask} />
          )}

          {section === "INSIGHTS" && (
            <div className="insights-page">
              <section className="insight-hero">
                <div><span className="eyebrow">پیشرفت کلی</span><h2>تا اینجا {PERSIAN_NUMBER_FORMATTER.format(completionRate)}٪ از کارها تکمیل شده‌اند.</h2><p>این شاخص بر اساس وضعیت فعلی کارهای ثبت‌شده محاسبه می‌شود.</p></div>
                <div className="insight-ring" style={{ "--progress": completionRate + "%" } as React.CSSProperties}><strong>{PERSIAN_NUMBER_FORMATTER.format(completionRate)}٪</strong></div>
              </section>
              <div className="insight-grid">
                <section className="insight-card">
                  <div className="insight-card-heading"><div><span className="eyebrow">تقسیم‌بندی</span><h2>دسته‌بندی کارها</h2></div><ClipboardList size={19} /></div>
                  {categoryStats.map((item) => (
                    <div className="metric-row" key={item.label}>
                      <div><span>{item.label}</span><strong>{PERSIAN_NUMBER_FORMATTER.format(item.count)}</strong></div>
                      <span className="metric-track"><i style={{ width: (tasks.length ? item.count / tasks.length * 100 : 0) + "%" }} /></span>
                    </div>
                  ))}
                </section>
                <section className="insight-card">
                  <div className="insight-card-heading"><div><span className="eyebrow">توزیع</span><h2>سطح اولویت</h2></div><Flag size={19} /></div>
                  {priorityStats.map((item) => (
                    <div className="metric-row" key={item.key}>
                      <div><span>{item.label}</span><strong>{PERSIAN_NUMBER_FORMATTER.format(item.count)}</strong></div>
                      <span className={"metric-track priority-track-" + item.key.toLowerCase()}><i style={{ width: (tasks.length ? item.count / tasks.length * 100 : 0) + "%" }} /></span>
                    </div>
                  ))}
                </section>
                <section className="insight-card overdue-card">
                  <div className="insight-card-heading"><div><span className="eyebrow">نیازمند توجه</span><h2>موعدهای گذشته</h2></div><Clock3 size={19} /></div>
                  <strong className="overdue-number">{PERSIAN_NUMBER_FORMATTER.format(overdueCount)}</strong>
                  <p>کارهای غیرتکراری که تاریخ آن‌ها گذشته و هنوز تکمیل نشده‌اند.</p>
                  <button type="button" className="text-link" onClick={() => selectFilter("ALL")}>مشاهده همه کارها <ChevronLeft size={15} /></button>
                </section>
                <section className="insight-card time-comparison-card">
                  <div className="insight-card-heading"><div><span className="eyebrow">مدیریت زمان</span><h2>زمان تخمینی در برابر واقعی</h2></div><Clock3 size={19} /></div>
                  <div className="time-comparison-values"><div><small>تخمینی</small><strong>{PERSIAN_NUMBER_FORMATTER.format(estimatedMinutesTotal)} <small>دقیقه</small></strong></div><div><small>ثبت‌شده واقعی</small><strong>{PERSIAN_NUMBER_FORMATTER.format(actualMinutesTotal)} <small>دقیقه</small></strong></div></div>
                  <div className="time-comparison-track"><i style={{ width: (estimatedMinutesTotal ? Math.min(100, actualMinutesTotal / estimatedMinutesTotal * 100) : 0) + "%" }} /></div>
                  <p>{PERSIAN_NUMBER_FORMATTER.format(actualTrackedCount)} کار از {PERSIAN_NUMBER_FORMATTER.format(tasks.length)} کار دارای زمان واقعی ثبت‌شده هستند.</p>
                </section>
                <section className="insight-card weekly-trend-card">
                  <div className="insight-card-heading"><div><span className="eyebrow">روند هفتگی</span><h2>تکمیل کارها در ۷ روز اخیر</h2></div><BarChart3 size={19} /></div>
                  <div className="weekly-bars">{weeklyCompletionStats.map((item) => <div className="weekly-bar-column" key={item.dateKey} title={`${item.label}: ${item.count}`}><strong>{PERSIAN_NUMBER_FORMATTER.format(item.count)}</strong><span className="weekly-bar-track"><i style={{ height: (item.count / weeklyCompletionMax * 100) + "%" }} /></span><small>{item.label}</small></div>)}</div>
                </section>
                <section className="insight-card completion-card">
                  <div className="insight-card-heading"><div><span className="eyebrow">وضعیت امروز</span><h2>کارهای امروز</h2></div><CalendarDays size={19} /></div>
                  <strong className="overdue-number">{PERSIAN_NUMBER_FORMATTER.format(todayTasks.length)}</strong>
                  <p>{PERSIAN_NUMBER_FORMATTER.format(dashboardStats.todayCompletedCount)} مورد از کارهای امروز تکمیل شده‌اند.</p>
                  <button type="button" className="text-link" onClick={() => selectFilter("TODAY")}>رفتن به برنامه امروز <ChevronLeft size={15} /></button>
                </section>
              </div>
            </div>
          )}
        </div>

        <footer className="app-footer">
          <span>MyDay · همگام‌سازی مستقیم با Firestore</span>
          <span>حساب: {user.email}</span>
        </footer>

        <nav className="mobile-nav" aria-label="ناوبری موبایل">
          <button type="button" className={section === "TASKS" && filter === "TODAY" ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => { selectFilter("TODAY"); setSelectedDate(today); }}><CalendarDays size={18} /><span>امروز</span></button>
          <button type="button" className={section === "CALENDAR" ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => selectSection("CALENDAR")}><CalendarDays size={18} /><span>تقویم</span></button>
          <button type="button" className={section === "TASKS" && filter === "ALL" ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => selectFilter("ALL")}><ClipboardList size={18} /><span>همه</span></button>
          <button type="button" className={section === "EISENHOWER" ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => selectSection("EISENHOWER")}><LayoutGrid size={18} /><span>ماتریس</span></button>
          <button type="button" className={section === "PERSONAL" ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => selectSection("PERSONAL")}><Sparkles size={18} /><span>عادت‌ها</span></button>
          <button type="button" className={section === "TASKS" && filter === "INBOX" ? "mobile-nav-item active" : "mobile-nav-item"} onClick={() => selectFilter("INBOX")}><Inbox size={18} /><span>ورودی</span></button>
        </nav>
      </div>

      {error && <div className="toast-error" role="alert">{error}<button onClick={() => setError("")} aria-label="بستن">×</button></div>}
      {editorTask !== undefined && (
        <TaskEditor
          task={editorTask}
          tasks={tasks}
          workDaysMode={workDaysMode}
          saving={actionTaskId === "new" || (!!editorTask && actionTaskId === editorTask.id)}
          onClose={() => setEditorTask(undefined)}
          onSave={handleSaveTask}
        />
      )}
    </main>
  );
}

function TaskEditor({
  task,
  tasks,
  workDaysMode,
  saving,
  onClose,
  onSave,
}: {
  task: TaskRecord | null;
  tasks: TaskRecord[];
  workDaysMode: "SAT_TO_THU" | "SAT_TO_WED";
  saving: boolean;
  onClose: () => void;
  onSave: (draft: TaskDraft) => Promise<void>;
}) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [dateKey, setDateKey] = useState(task?.dateKey ?? localDateKey());
  const [time, setTime] = useState(toTimeValue(task?.startMinute));
  const [duration, setDuration] = useState(String(task?.durationMinutes ?? 30));
  const [actual, setActual] = useState(task?.actualMinutes ? String(task.actualMinutes) : "");
  const [category, setCategory] = useState<TaskCategory>(task?.category ?? "PERSONAL");
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? "MEDIUM");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "ACTIVE");
  const [topPriority, setTopPriority] = useState(task?.topPriority ?? false);
  const [tags, setTags] = useState(task?.tags.join(", ") ?? "");
  const [subtasks, setSubtasks] = useState<Subtask[]>(task?.subtasks ?? []);
  const [blockedBy, setBlockedBy] = useState<string[]>(task?.blockedBy ?? []);
  const [recurrence, setRecurrence] = useState(task?.recurrence ?? "NONE");
  const [recurrenceMode, setRecurrenceMode] = useState(task?.recurrenceMode ?? "FIXED");
  const [recurrenceInterval, setRecurrenceInterval] = useState(String(task?.recurrenceInterval ?? 1));
  const [recurrenceWeekDays, setRecurrenceWeekDays] = useState<number[]>(task?.recurrenceWeekDays ?? []);
  const [recurrenceEndDateKey, setRecurrenceEndDateKey] = useState(task?.recurrenceEndDateKey ?? "");
  const [recurrenceMaxCount, setRecurrenceMaxCount] = useState(task?.recurrenceMaxCount ? String(task.recurrenceMaxCount) : "");
  const [recurrenceMonthlyDay, setRecurrenceMonthlyDay] = useState(String(task?.recurrenceMonthlyDay ?? jalaliParts(task?.dateKey ?? localDateKey()).day));
  const [recurrenceMonthlyLastWeekday, setRecurrenceMonthlyLastWeekday] = useState(String(task?.recurrenceMonthlyLastWeekday ?? 6));
  const [newSubtask, setNewSubtask] = useState("");
  const [formError, setFormError] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(!!task);
  const dependencyCandidates = useMemo(() => tasks.filter((item) => item.id !== task?.id), [tasks, task?.id]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const parsedDuration = Number(duration);
    const parsedActual = actual.trim() ? Number(actual) : undefined;
    const parsedTime = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : undefined;
    const parsedRecurrenceInterval = Number(recurrenceInterval);
    const parsedRecurrenceMaxCount = recurrenceMaxCount.trim() ? Number(recurrenceMaxCount) : undefined;
    const cleanTags = [...new Set(tags.split(",").map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean))];
    if (!title.trim()) { setFormError("عنوان کار را وارد کنید."); return; }
    if (!Number.isInteger(parsedDuration) || parsedDuration < 5 || parsedDuration > 720) {
      setFormError("مدت تخمینی باید بین ۵ تا ۷۲۰ دقیقه باشد."); return;
    }
    if (actual.trim() && (!Number.isInteger(parsedActual) || parsedActual! < 1 || parsedActual! > 1440)) {
      setFormError("زمان واقعی باید بین ۱ تا ۱۴۴۰ دقیقه باشد."); return;
    }
    if (recurrence !== "NONE") {
      if (!Number.isInteger(parsedRecurrenceInterval) || parsedRecurrenceInterval < 1 || parsedRecurrenceInterval > 365) { setFormError("فاصله تکرار باید بین ۱ تا ۳۶۵ باشد."); return; }
      if (recurrenceEndDateKey && recurrenceEndDateKey < dateKey) { setFormError("تاریخ پایان تکرار نمی‌تواند قبل از تاریخ شروع باشد."); return; }
      if (parsedRecurrenceMaxCount !== undefined && (!Number.isInteger(parsedRecurrenceMaxCount) || parsedRecurrenceMaxCount < 1 || parsedRecurrenceMaxCount > 999)) { setFormError("تعداد دفعات تکرار باید بین ۱ تا ۹۹۹ باشد."); return; }
      if ((recurrence === "CUSTOM_DAYS" || recurrence === "INTERVAL_WEEKS") && recurrenceWeekDays.length === 0) { setFormError("حداقل یک روز هفته را برای تکرار انتخاب کنید."); return; }
      if (recurrence === "MONTHLY_DAY" && (!Number.isInteger(Number(recurrenceMonthlyDay)) || Number(recurrenceMonthlyDay) < 1 || Number(recurrenceMonthlyDay) > 31)) { setFormError("روز ماه باید بین ۱ تا ۳۱ باشد."); return; }
    }
    if (cleanTags.length > 8) { setFormError("حداکثر ۸ برچسب مجاز است."); return; }
    if (subtasks.length > 15) { setFormError("حداکثر ۱۵ زیروظیفه مجاز است."); return; }
    const cleanBlockedBy = task ? sanitizeBlockedBy(task.id, blockedBy) : [];
    if (cleanBlockedBy.length > 10) { setFormError("حداکثر ۱۰ پیش‌نیاز مجاز است."); return; }
    if (task && wouldCreateDependencyCycle(task.id, cleanBlockedBy, tasks)) {
      setFormError("این انتخاب باعث ایجاد چرخه وابستگی می‌شود."); return;
    }

    await onSave({
      title: title.trim(),
      notes,
      dateKey,
      ...(parsedTime !== undefined ? { startMinute: parsedTime } : {}),
      durationMinutes: parsedDuration,
      category,
      priority,
      completed: task?.completed ?? false,
      topPriority,
      status,
      ...(parsedActual !== undefined ? { actualMinutes: parsedActual } : {}),
      tags: cleanTags,
      subtasks,
      blockedBy: cleanBlockedBy,
      recurrence,
      ...(recurrence !== "NONE" ? {
        recurrenceMode,
        recurrenceInterval: parsedRecurrenceInterval,
        recurrenceWeekDays,
        recurrenceMonthlyDay: recurrence === "MONTHLY_DAY" ? Number(recurrenceMonthlyDay) : null,
        recurrenceMonthlyLastWeekday: recurrence === "MONTHLY_LAST_WEEKDAY" ? Number(recurrenceMonthlyLastWeekday) : null,
        recurrenceEndDateKey: recurrenceEndDateKey || null,
        recurrenceMaxCount: parsedRecurrenceMaxCount ?? null,
      } : {}),
    });
  }

  function addSubtask() {
    const value = newSubtask.trim();
    if (!value || subtasks.length >= 15) return;
    if (value.length > 100) { setFormError("عنوان زیروظیفه حداکثر ۱۰۰ نویسه است."); return; }
    setSubtasks((current) => [...current, {
      id: `web_${Math.random().toString(36).slice(2, 11)}`,
      title: value,
      done: false,
    }]);
    setNewSubtask("");
    setFormError("");
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="task-editor" role="dialog" aria-modal="true" aria-labelledby="editor-title">
        <header className="editor-header">
          <div className="editor-heading-icon"><Sparkles size={21} /></div>
          <div className="editor-heading-copy"><span className="eyebrow">{task ? "به‌روزرسانی اطلاعات" : "ثبت سریع و منظم"}</span><h2 id="editor-title">{task ? "ویرایش کار" : "ایجاد کار جدید"}</h2><p>ابتدا عنوان و زمان‌بندی را مشخص کنید؛ جزئیات بیشتر در بخش تنظیمات قرار دارد.</p></div>
          <button className="icon-button" onClick={onClose} disabled={saving} aria-label="بستن">×</button>
        </header>
        <form onSubmit={(event) => void submit(event)}>
          <div className="editor-primary-section">
            <label className="field full-field title-field"><span>عنوان کار <b>*</b></span><input autoFocus maxLength={140} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثلاً آماده‌سازی گزارش هفتگی" required /></label>
            <div className="editor-section editor-schedule-section">
              <div className="editor-section-heading"><div><span className="eyebrow">زمان‌بندی</span><h3>چه زمانی انجام شود؟</h3></div><Clock3 size={18} /></div>
              <div className="form-grid">
                <JalaliDatePicker label="تاریخ شروع" value={dateKey} required workDaysMode={workDaysMode} onChange={(nextDate) => { setDateKey(nextDate); setRecurrenceMonthlyDay(String(jalaliParts(nextDate).day)); }} />
                <TimePicker label="زمان شروع (اختیاری)" value={time} optional onChange={setTime} />
              </div>
            </div>
            <div className="editor-section recurrence-panel">
              <div className="editor-section-heading"><div><span className="eyebrow">برنامه‌ریزی هوشمند</span><h3>تکرار این کار</h3></div><Repeat2 size={19} /></div>
              <label className="field full-field"><span>الگوی تکرار</span><select value={recurrence} onChange={(event) => setRecurrence(event.target.value)}>
                <option value="NONE">بدون تکرار</option><option value="DAILY">روزانه</option><option value="WEEKDAYS">روزهای کاری</option><option value="WEEKLY">هفتگی (روز شروع)</option><option value="CUSTOM_DAYS">روزهای انتخابی هفته</option><option value="INTERVAL_DAYS">هر چند روز یک‌بار</option><option value="INTERVAL_WEEKS">هر چند هفته یک‌بار</option><option value="MONTHLY_DAY">ماهانه، روز مشخص</option><option value="MONTHLY_LAST_WEEKDAY">ماهانه، آخرین روز هفته</option><option value="YEARLY">سالانه</option>
              </select></label>
              {recurrence !== "NONE" && <>
                <div className="recurrence-options-grid">
                  {!["WEEKDAYS", "CUSTOM_DAYS"].includes(recurrence) && <label className="field"><span>{["DAILY", "INTERVAL_DAYS"].includes(recurrence) ? "تکرار هر چند روز" : ["WEEKLY", "INTERVAL_WEEKS"].includes(recurrence) ? "تکرار هر چند هفته" : recurrence === "YEARLY" ? "تکرار هر چند سال" : "تکرار هر چند ماه"}</span><input type="number" min={1} max={365} value={recurrenceInterval} onChange={(event) => setRecurrenceInterval(event.target.value)} /></label>}
                  {recurrence === "MONTHLY_DAY" && <label className="field"><span>روز ماه شمسی</span><input type="number" min={1} max={31} value={recurrenceMonthlyDay} onChange={(event) => setRecurrenceMonthlyDay(event.target.value)} /></label>}
                  {recurrence === "MONTHLY_LAST_WEEKDAY" && <label className="field"><span>آخرین روز هفته</span><select value={recurrenceMonthlyLastWeekday} onChange={(event) => setRecurrenceMonthlyLastWeekday(event.target.value)}>{WEEKDAY_OPTIONS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>}
                </div>
                {["CUSTOM_DAYS", "INTERVAL_WEEKS"].includes(recurrence) && <div className="weekday-picker"><span className="field-caption">روزهای هفته</span><div className="weekday-chips">{WEEKDAY_OPTIONS.map(([value, label]) => <button type="button" key={value} className={recurrenceWeekDays.includes(value) ? "weekday-chip active" : "weekday-chip"} aria-pressed={recurrenceWeekDays.includes(value)} onClick={() => setRecurrenceWeekDays((current) => current.includes(value) ? current.filter((day) => day !== value) : [...current, value].sort())}>{label}</button>)}</div></div>}
                {recurrence === "WEEKDAYS" && <p className="recurrence-hint">روزهای کاری مطابق تنظیمات همگام‌شده از اندروید محاسبه می‌شوند.</p>}
                {recurrence === "WEEKLY" && <p className="recurrence-hint">این کار در همان روز هفته‌ای تکرار می‌شود که برای تاریخ شروع انتخاب کرده‌اید.</p>}
                <div className="recurrence-options-grid recurrence-limits">
                  <JalaliDatePicker label="پایان تکرار (اختیاری)" value={recurrenceEndDateKey} min={dateKey} workDaysMode={workDaysMode} placeholder="بدون تاریخ پایان" onChange={setRecurrenceEndDateKey} />
                  <label className="field"><span>تعداد دفعات (اختیاری)</span><input type="number" min={1} max={999} value={recurrenceMaxCount} onChange={(event) => setRecurrenceMaxCount(event.target.value)} placeholder="بدون محدودیت" /></label>
                  <label className="field"><span>مبنای تکرار</span><select value={recurrenceMode} onChange={(event) => setRecurrenceMode(event.target.value)}><option value="FIXED">بر اساس تاریخ برنامه‌ریزی‌شده</option><option value="AFTER_COMPLETION">پس از انجام کار</option></select></label>
                </div>
                <p className="recurrence-hint">{recurrenceMode === "AFTER_COMPLETION" ? "پس از تکمیل هر نوبت، تاریخ نوبت بعدی محاسبه می‌شود؛ مشابه رفتار اندروید." : "نوبت‌ها بر اساس تقویم و تاریخ شروع محاسبه می‌شوند؛ تکمیل هر نوبت مستقل ثبت می‌شود."}</p>
              </>}
            </div>
          </div>
          <details className="editor-advanced" open={advancedOpen}>
            <summary onClick={(event) => { event.preventDefault(); setAdvancedOpen((current) => !current); }} aria-expanded={advancedOpen}><span>جزئیات و تنظیمات بیشتر</span><small>یادداشت، مدت، برچسب‌ها، زیروظیفه‌ها و پیش‌نیازها</small></summary>
            {advancedOpen && (
            <div className="editor-advanced-content">
              <label className="field full-field"><span>یادداشت</span><textarea rows={3} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="جزئیات یا توضیحات تکمیلی…" /><small>{notes.length}/۱۰۰۰</small></label>
              <div className="form-grid">
                <label className="field"><span>مدت تخمینی (دقیقه)</span><input type="number" min={5} max={720} step={5} value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
                <label className="field"><span>مدت واقعی (دقیقه)</span><input type="number" min={1} max={1440} value={actual} onChange={(event) => setActual(event.target.value)} placeholder="پس از انجام" /></label>
                <label className="field"><span>دسته‌بندی</span><select value={category} onChange={(event) => setCategory(event.target.value as TaskCategory)}>{Object.entries(CATEGORY_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
                <label className="field"><span>اولویت</span><select value={priority} onChange={(event) => setPriority(event.target.value as TaskPriority)}>{Object.entries(PRIORITY_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
                <label className="field full-field"><span>وضعیت</span><select value={status} onChange={(event) => setStatus(event.target.value as TaskStatus)}>{Object.entries(STATUS_LABELS).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
              </div>
          <label className="toggle-field"><input type="checkbox" checked={topPriority} onChange={(event) => setTopPriority(event.target.checked)} /><span>نمایش در سه اولویت اصلی روز</span></label>
          <label className="field full-field"><span>برچسب‌ها</span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="با ویرگول جدا کنید؛ مثال: گزارش، فوری" /><small>حداکثر ۸ برچسب؛ هرکدام تا ۲۴ نویسه</small></label>

          <div className="dependency-editor">
            <div className="subtask-editor-heading"><strong>پیش‌نیازهای این کار</strong><span>{blockedBy.length}/۱۰</span></div>
            {!task ? <small>برای افزودن پیش‌نیاز، ابتدا کار را ایجاد و سپس ویرایش کنید.</small> : (
              <div className="dependency-options">
                {dependencyCandidates.map((item) => (
                  <label className="dependency-option" key={item.id}>
                    <input type="checkbox" checked={blockedBy.includes(item.id)} disabled={!blockedBy.includes(item.id) && blockedBy.length >= 10}
                      onChange={(event) => setBlockedBy((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} />
                    <span>{item.title}</span>
                    {item.completed && <small>انجام‌شده</small>}
                  </label>
                ))}
                {tasks.length <= 1 && <small>کار دیگری برای انتخاب وجود ندارد.</small>}
              </div>
            )}
            <small>تا زمانی که پیش‌نیازها انجام نشوند، امکان تکمیل این کار وجود ندارد. چرخه وابستگی هنگام ذخیره بررسی می‌شود.</small>
          </div>

          <div className="subtask-editor">
            <div className="subtask-editor-heading"><strong>زیروظیفه‌ها</strong><span>{subtasks.length}/۱۵</span></div>
            {subtasks.map((item, index) => (
              <div className="subtask-edit-row" key={item.id}>
                <input type="checkbox" checked={item.done} aria-label={`وضعیت ${item.title}`} onChange={(event) => setSubtasks((current) => current.map((sub, i) => i === index ? { ...sub, done: event.target.checked } : sub))} />
                <input className="subtask-title-input" maxLength={100} value={item.title} onChange={(event) => setSubtasks((current) => current.map((sub, i) => i === index ? { ...sub, title: event.target.value } : sub))} />
                <button type="button" className="remove-subtask" onClick={() => setSubtasks((current) => current.filter((_, i) => i !== index))} aria-label="حذف زیروظیفه">×</button>
              </div>
            ))}
            <div className="add-subtask-row"><input maxLength={100} value={newSubtask} onChange={(event) => setNewSubtask(event.target.value)} placeholder="عنوان زیروظیفه جدید…" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addSubtask(); } }} /><button type="button" onClick={addSubtask} disabled={subtasks.length >= 15}>افزودن</button></div>
          </div>
            </div>
            )}
          </details>

          {formError && <p className="inline-error" role="alert">{formError}</p>}
          <div className="editor-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>انصراف</button><button type="submit" className="primary-button" disabled={saving}>{saving ? "در حال ذخیره…" : task ? "ذخیره تغییرات" : "ایجاد کار"}</button></div>
        </form>
      </section>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="google-mark">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.05 46.98 31.9 46.98 24.55Z"/>
      <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.75-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/>
    </svg>
  );
}
