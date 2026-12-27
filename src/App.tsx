import { useEffect, useMemo, useState, type FormEvent } from "react";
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
import { createTaskCompletionId } from "./taskCompletionId.mjs";
import { matchesRecurrence } from "./recurrence.mjs";
import { unresolvedBlockers, sanitizeBlockedBy, wouldCreateDependencyCycle } from "./dependencyGraph.mjs";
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

function formatDate(dateKey: string): string {
  const date = new Date(`${dateKey}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? dateKey
    : new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "short", year: "numeric" }).format(date);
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
  const [workDaysMode, setWorkDaysMode] = useState<"SAT_TO_THU" | "SAT_TO_WED">("SAT_TO_THU");
  const [dataStatus, setDataStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [dataError, setDataError] = useState("");
  const [filter, setFilter] = useState<TaskFilter>("ALL");
  const [search, setSearch] = useState("");
  const [editorTask, setEditorTask] = useState<TaskRecord | null | undefined>(undefined);
  const [actionTaskId, setActionTaskId] = useState("");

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
      setWorkDaysMode("SAT_TO_THU");
      setDataStatus("idle");
      setDataError("");
      return;
    }

    setDataStatus("loading");
    setDataError("");
    let taskRows: { id: string; data: DocumentData }[] = [];
    let detailRows: Record<string, DocumentData> = {};
    let subtaskRows: Record<string, DocumentData> = {};
    let completionRows: Record<string, boolean> = {};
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
      setDataStatus("ready");
    };

    const stopTasks = onSnapshot(
      collection(db, "users", user.uid, "tasks"),
      (snapshot) => {
        taskRows = snapshot.docs.map((item) => ({ id: item.id, data: item.data() }));
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );
    const stopDetails = onSnapshot(
      collection(db, "users", user.uid, "taskDetails"),
      (snapshot) => {
        detailRows = Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data()]));
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );
    const stopSubtasks = onSnapshot(
      collection(db, "users", user.uid, "taskSubtasks"),
      (snapshot) => {
        subtaskRows = Object.fromEntries(snapshot.docs.map((item) => [item.id, item.data()]));
        publish();
      },
      (cause) => { setDataError(cause.message); setDataStatus("error"); },
    );
    const stopPreferences = onSnapshot(
      doc(db, "users", user.uid, "settings", "preferences"),
      (snapshot) => {
        const mode = snapshot.data()?.workDaysMode;
        setWorkDaysMode(mode === "SAT_TO_WED" ? "SAT_TO_WED" : "SAT_TO_THU");
      },
      () => setWorkDaysMode("SAT_TO_THU"),
    );
    const stopCompletions = onSnapshot(
      collection(db, "users", user.uid, "taskCompletions"),
      (snapshot) => {
        completionRows = Object.fromEntries(snapshot.docs.map((item) => [
          createTaskCompletionId(String(item.data().taskId), String(item.data().dateKey)),
          item.data().completed === true,
        ]));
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
      completed: recurring
        ? completionStates[createTaskCompletionId(task.id, occurrenceDateKey)] === true
        : task.completed,
    };
  }), [tasks, completionStates, today, workDaysMode]);

  const visibleTasks = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase("fa");
    return tasks.flatMap((task) => {
      const recurring = !!task.recurrence && task.recurrence !== "NONE";
      const dueToday = recurring ? matchesRecurrence(task, today, workDaysMode) : task.dateKey === today;
      const occurrenceDateKey = dueToday ? today : task.dateKey;
      const isCompleted = recurring
        ? completionStates[createTaskCompletionId(task.id, occurrenceDateKey)] === true
        : task.completed;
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
      return matchesFilter && matchesSearch ? [{ ...task, occurrenceDateKey, dueToday }] : [];
    });
  }, [tasks, completionStates, filter, search, today, workDaysMode]);

  const openCount = tasks.filter((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    const occurrenceDateKey = recurring && matchesRecurrence(task, today, workDaysMode) ? today : task.dateKey;
    return recurring
      ? completionStates[createTaskCompletionId(task.id, occurrenceDateKey)] !== true
      : !task.completed;
  }).length;
  const completedCount = tasks.length - openCount;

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

  async function handleToggleTask(task: TaskRecord, occurrenceDateKey: string, completed: boolean) {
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
  }

  async function handleDeleteTask(task: TaskRecord) {
    if (!user || !db) return;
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
  }

  if (!isFirebaseConfigured) {
    return (
      <main className="page-shell">
        <header className="topbar"><a className="brand" href="./"><span className="brand-mark">م</span><span>MyDay</span></a></header>
        <section className="welcome-card">
          <div className="eyebrow">مدیریت روزانه</div>
          <h1>پیکربندی Firebase تکمیل نشده است.</h1>
          <p className="intro">متغیرهای محیطی برنامه وب باید در تنظیمات پروژه تعریف شوند.</p>
        </section>
      </main>
    );
  }

  if (!authReady) {
    return <main className="loading-screen">در حال بررسی وضعیت ورود…</main>;
  }

  if (!user) {
    return (
      <main className="page-shell auth-page">
        <header className="topbar">
          <a className="brand" href="./"><span className="brand-mark">م</span><span>MyDay</span></a>
          <span className="topbar-note">مدیریت روزانه</span>
        </header>
        <section className="welcome-card auth-card">
          <div className="eyebrow">فضای شخصی برنامه‌ریزی</div>
          <h1>روزت را با وضوح بیشتری مدیریت کن.</h1>
          <p className="intro">برای مشاهده و مدیریت کارهایی که در نسخه اندروید ثبت کرده‌اید، با همان حساب Google وارد شوید.</p>
          <button className="google-button" onClick={handleGoogleSignIn} disabled={busy}>
            <GoogleMark />{busy ? "در حال اتصال…" : "ورود با حساب Google"}
          </button>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
        <footer className="footer"><span>MyDay</span><span>نسخه وب</span></footer>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <a className="brand" href="./"><span className="brand-mark">م</span><span>MyDay</span></a>
        <div className="account-area">
          {user.photoURL && <img className="avatar" src={user.photoURL} alt="" />}
          <span className="account-email">{user.displayName || user.email}</span>
          <button className="text-button" onClick={handleSignOut} disabled={busy}>خروج</button>
        </div>
      </header>

      <section className="dashboard-heading">
        <div>
          <div className="eyebrow">فضای شخصی شما</div>
          <h1>مدیریت کارها</h1>
          <p>کارها را ثبت کنید، اولویت بدهید و روند انجام آن‌ها را دنبال کنید.</p>
        </div>
        <button className="primary-button add-task-button" onClick={() => setEditorTask(null)}>
          <span aria-hidden="true">＋</span> کار جدید
        </button>
      </section>

      <section className="stats-row" aria-label="خلاصه کارها">
        <div className="stat-card"><span>همه کارها</span><strong>{tasks.length}</strong></div>
        <div className="stat-card"><span>در انتظار انجام</span><strong>{openCount}</strong></div>
        <div className="stat-card"><span>انجام‌شده</span><strong>{completedCount}</strong></div>
        <div className="stat-card"><span>کارهای امروز</span><strong>{tasks.filter((task) => task.dateKey === today || (!!task.recurrence && matchesRecurrence(task, today, workDaysMode))).length}</strong></div>
      </section>

      <section className="task-workspace">
        <div className="workspace-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="فیلتر کارها">
            {([
              ["ALL", "همه"],
              ["TODAY", "امروز"],
              ["INBOX", "صندوق ورودی"],
              ["SOMEDAY", "شاید در آینده"],
              ["COMPLETED", "انجام‌شده"],
            ] as [TaskFilter, string][]).map(([key, label]) => (
              <button key={key} role="tab" aria-selected={filter === key}
                className={filter === key ? "filter-tab active" : "filter-tab"}
                onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
          <label className="search-box">
            <span aria-hidden="true">⌕</span>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجو در عنوان، یادداشت و برچسب…" />
          </label>
        </div>

        {dataStatus === "loading" && <div className="empty-state">در حال همگام‌سازی کارها…</div>}
        {dataStatus === "error" && <div className="inline-error" role="alert">{dataError}</div>}
        {dataStatus === "ready" && visibleTasks.length === 0 && (
          <div className="empty-state">
            <span className="empty-icon">✓</span>
            <h2>{search ? "نتیجه‌ای پیدا نشد" : "در این بخش کاری وجود ندارد"}</h2>
            <p>{search ? "عبارت جست‌وجو را تغییر دهید." : "برای شروع، اولین کار خود را ثبت کنید."}</p>
            {!search && <button className="primary-button" onClick={() => setEditorTask(null)}>ایجاد اولین کار</button>}
          </div>
        )}
        {dataStatus === "ready" && visibleTasks.length > 0 && (
          <div className="task-list">
            {visibleTasks.map((task) => {
              const recurring = !!task.recurrence && task.recurrence !== "NONE";
              const completed = recurring
                ? completionStates[createTaskCompletionId(task.id, task.occurrenceDateKey)] === true
                : task.completed;
              const blockers = unresolvedBlockers(task, dependencyTasks);
              return (
                <article className={completed ? "task-card is-completed" : "task-card"} key={task.id}>
                  <label className="completion-control" title={completed ? "بازگرداندن به حالت انجام‌نشده" : "علامت‌گذاری به‌عنوان انجام‌شده"}>
                    <input type="checkbox" checked={completed} disabled={actionTaskId === task.id || blockers.length > 0}
                      onChange={(event) => void handleToggleTask(task, task.occurrenceDateKey, event.target.checked)} />
                    <span aria-hidden="true" />
                  </label>
                  <div className="task-main">
                    <div className="task-title-row">
                      <h2>{task.title}</h2>
                      {task.topPriority && <span className="top-priority-label">اولویت اصلی</span>}
                      {recurring && <span className="recurrence-label">تکرارشونده</span>}
                    </div>
                    {task.notes && <p className="task-notes">{task.notes}</p>}
                    <div className="task-meta">
                      <span>{formatDate(task.occurrenceDateKey)}</span>
                      {task.startMinute !== undefined && <span>{toTimeValue(task.startMinute)}</span>}
                      <span>{task.durationMinutes} دقیقه</span>
                      <span>{CATEGORY_LABELS[task.category]}</span>
                      <span className={`priority-${task.priority.toLowerCase()}`}>اولویت {PRIORITY_LABELS[task.priority]}</span>
                      <span>{STATUS_LABELS[task.status]}</span>
                    </div>
                    {blockers.length > 0 && <div className="dependency-warning">در انتظار پیش‌نیاز: {blockers.map((item) => item.title).join("، ")}</div>}
                    {task.tags.length > 0 && <div className="tag-row">{task.tags.map((tag) => <span className="tag" key={tag}>#{tag}</span>)}</div>}
                    {task.subtasks.length > 0 && (
                      <div className="subtask-progress">
                        <span>{task.subtasks.filter((item) => item.done).length} از {task.subtasks.length} زیروظیفه</span>
                        <span className="progress-track"><span style={{ width: `${task.subtasks.filter((item) => item.done).length / task.subtasks.length * 100}%` }} /></span>
                      </div>
                    )}
                  </div>
                  <div className="task-actions">
                    <button className="icon-button" aria-label={`ویرایش ${task.title}`} title="ویرایش" onClick={() => setEditorTask(task)}>✎</button>
                    <button className="icon-button danger-action" aria-label={`حذف ${task.title}`} title="حذف" disabled={actionTaskId === task.id} onClick={() => void handleDeleteTask(task)}>⌫</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <footer className="app-footer">
        <span>MyDay · همگام‌سازی مستقیم با Firestore</span>
        <span>حساب: {user.email}</span>
      </footer>

      {error && <div className="toast-error" role="alert">{error}<button onClick={() => setError("")} aria-label="بستن">×</button></div>}
      {editorTask !== undefined && (
        <TaskEditor
          task={editorTask}
          tasks={tasks}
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
  saving,
  onClose,
  onSave,
}: {
  task: TaskRecord | null;
  tasks: TaskRecord[];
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
  const [newSubtask, setNewSubtask] = useState("");
  const [formError, setFormError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const parsedDuration = Number(duration);
    const parsedActual = actual.trim() ? Number(actual) : undefined;
    const parsedTime = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : undefined;
    const cleanTags = [...new Set(tags.split(",").map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean))];
    if (!title.trim()) { setFormError("عنوان کار را وارد کنید."); return; }
    if (!Number.isInteger(parsedDuration) || parsedDuration < 5 || parsedDuration > 720) {
      setFormError("مدت تخمینی باید بین ۵ تا ۷۲۰ دقیقه باشد."); return;
    }
    if (actual.trim() && (!Number.isInteger(parsedActual) || parsedActual! < 1 || parsedActual! > 1440)) {
      setFormError("زمان واقعی باید بین ۱ تا ۱۴۴۰ دقیقه باشد."); return;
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
          <div><span className="eyebrow">{task ? "به‌روزرسانی اطلاعات" : "ثبت مورد جدید"}</span><h2 id="editor-title">{task ? "ویرایش کار" : "ایجاد کار جدید"}</h2></div>
          <button className="icon-button" onClick={onClose} disabled={saving} aria-label="بستن">×</button>
        </header>
        <form onSubmit={(event) => void submit(event)}>
          <label className="field full-field"><span>عنوان کار <b>*</b></span><input autoFocus maxLength={140} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثلاً آماده‌سازی گزارش هفتگی" required /></label>
          <label className="field full-field"><span>یادداشت</span><textarea rows={3} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="جزئیات یا توضیحات تکمیلی…" /><small>{notes.length}/۱۰۰۰</small></label>
          <div className="form-grid">
            <label className="field"><span>تاریخ</span><input type="date" value={dateKey} onChange={(event) => setDateKey(event.target.value)} required /></label>
            <label className="field"><span>زمان شروع (اختیاری)</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
            <label className="field"><span>مدت تخمینی (دقیقه)</span><input type="number" min={5} max={720} step={5} value={duration} onChange={(event) => setDuration(event.target.value)} required /></label>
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
                {tasks.filter((item) => item.id !== task.id).map((item) => (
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
