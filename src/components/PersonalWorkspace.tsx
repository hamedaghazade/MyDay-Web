import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  addDoc, collection, deleteDoc, doc, onSnapshot, runTransaction, serverTimestamp, setDoc, updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import type { TaskRecord } from "../taskService";
import { addGregorianDays, formatJalaliDate, jalaliParts } from "../jalaliCalendar.mjs";
import { matchesRecurrence } from "../recurrence.mjs";
import { ArrowDown, ArrowUp, BookOpen, Check, Circle, Heart, Plus, Save, Sparkles } from "lucide-react";

type Habit = {
  id: string;
  userId: string;
  title: string;
  iconKey: string;
  colorKey: string;
  targetPerWeek: number;
  archived: boolean;
  cadenceType?: "DAILY" | "WEEKDAYS" | "TIMES_PER_WEEK";
  note?: string;
};
type HabitLog = { habitId: string; dateKey: string; completed: boolean };
type JournalEntry = { moodLevel: number; note: string; gratitude: string };
type Goal = { id: string; userId: string; title: string; description: string; targetDateKey: string; status: "ACTIVE" | "PAUSED" | "COMPLETED"; colorKey: string; linkedTaskIds: string[]; linkedHabitIds: string[] };

const fa = new Intl.NumberFormat("fa-IR");
const moodOptions = [
  { value: 1, label: "خیلی بد", symbol: "😞" },
  { value: 2, label: "بد", symbol: "🙁" },
  { value: 3, label: "معمولی", symbol: "😐" },
  { value: 4, label: "خوب", symbol: "🙂" },
  { value: 5, label: "عالی", symbol: "😄" },
];

function getYearDays(year: number, todayKey: string): string[] {
  const result: string[] = [];
  const span = (Math.abs(year - jalaliParts(todayKey).year) + 1) * 370;
  for (let offset = -span; offset <= span; offset += 1) {
    const key = addGregorianDays(todayKey, offset);
    if (jalaliParts(key).year === year) result.push(key);
  }
  return result;
}

export function PersonalWorkspace({
  userId, today, tasks, workDaysMode, onEditTask,
}: {
  userId: string;
  today: string;
  tasks: TaskRecord[];
  workDaysMode: "SAT_TO_THU" | "SAT_TO_WED";
  onEditTask: (task: TaskRecord) => void;
}) {
  const [habits, setHabits] = useState<Habit[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [newGoal, setNewGoal] = useState({ title: "", description: "", targetDateKey: today, linkedTaskIds: [] as string[], linkedHabitIds: [] as string[] });
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [busyGoal, setBusyGoal] = useState(false);
  const [logs, setLogs] = useState<Record<string, boolean>>({});
  const [journal, setJournal] = useState<JournalEntry>({ moodLevel: 3, note: "", gratitude: "" });
  const [journalExists, setJournalExists] = useState(false);
  const [journalBusy, setJournalBusy] = useState(false);
  const [newHabit, setNewHabit] = useState("");
  const [showHabitForm, setShowHabitForm] = useState(false);
  const [busyHabit, setBusyHabit] = useState("");
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(today);
  const [year, setYear] = useState(jalaliParts(today).year);
  const defaultCardOrder = ["today", "goals", "habits", "journal", "year"];
  const [cardOrder, setCardOrder] = useState<string[]>(defaultCardOrder);
  const [cardOrderLoaded, setCardOrderLoaded] = useState(false);

  useEffect(() => {
    if (!db) return;
    const stop = onSnapshot(doc(db, "users", userId, "settings", "preferences"), (snapshot) => {
      const saved = snapshot.data()?.dashboardCardOrder;
      const clean = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string" && defaultCardOrder.includes(id)) : [];
      setCardOrder([...clean.filter((id, index) => clean.indexOf(id) === index), ...defaultCardOrder.filter((id) => !clean.includes(id))]);
      setCardOrderLoaded(true);
    }, (cause) => { setError(cause.message); setCardOrderLoaded(true); });
    return stop;
  }, [userId]);

  useEffect(() => {
    if (!db) return;
    const stopHabits = onSnapshot(collection(db, "users", userId, "habits"), (snapshot) => {
      setHabits(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as Habit)));
    }, (cause) => setError(cause.message));
    const stopGoals = onSnapshot(collection(db, "users", userId, "goals"), (snapshot) => {
      setGoals(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as Goal)));
    }, (cause) => setError(cause.message));
    const stopLogs = onSnapshot(collection(db, "users", userId, "habitLogs"), (snapshot) => {
      setLogs(Object.fromEntries(snapshot.docs.map((item) => {
        const value = item.data() as HabitLog;
        return [`${value.habitId}_${value.dateKey}`, value.completed === true];
      })));
    }, (cause) => setError(cause.message));
    return () => { stopHabits(); stopGoals(); stopLogs(); };
  }, [userId]);

  useEffect(() => {
    if (!db) return;
    const stop = onSnapshot(doc(db, "users", userId, "journalEntries", selectedDate), (snapshot) => {
      const value = snapshot.data();
      setJournalExists(snapshot.exists());
      setJournal({
        moodLevel: typeof value?.moodLevel === "number" ? value.moodLevel : 3,
        note: typeof value?.note === "string" ? value.note : "",
        gratitude: typeof value?.gratitude === "string" ? value.gratitude : "",
      });
    }, (cause) => setError(cause.message));
    return stop;
  }, [userId, selectedDate]);

  const todayTasks = useMemo(() => tasks.filter((task) => {
    const recurring = !!task.recurrence && task.recurrence !== "NONE";
    return recurring ? matchesRecurrence(task, today, workDaysMode) : task.dateKey === today;
  }), [tasks, today, workDaysMode]);
  const activeHabits = useMemo(() => habits.filter((habit) => !habit.archived), [habits]);
  const todayDone = activeHabits.filter((habit) => logs[`${habit.id}_${today}`]).length;
  const yearDays = useMemo(() => getYearDays(year, today), [year, today]);
  const yearActivity = useMemo(() => Object.fromEntries(yearDays.map((key) => [
    key, habits.filter((habit) => logs[`${habit.id}_${key}`]).length,
  ])), [yearDays, habits, logs]);

  async function createHabit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !newHabit.trim()) return;
    setBusyHabit("new");
    setError("");
    try {
      await addDoc(collection(db, "users", userId, "habits"), {
        userId, title: newHabit.trim(), iconKey: "SPARK", colorKey: "EMERALD",
        targetPerWeek: 7, archived: false, cadenceType: "DAILY",
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      setNewHabit("");
      setShowHabitForm(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ذخیره عادت انجام نشد."); }
    finally { setBusyHabit(""); }
  }

  async function toggleHabit(habit: Habit) {
    if (!db) return;
    const id = `${habit.id}_${today}`;
    const next = !logs[id];
    setBusyHabit(habit.id);
    setError("");
    try {
      await setDoc(doc(db, "users", userId, "habitLogs", id), {
        userId, habitId: habit.id, dateKey: today, completed: next, updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ثبت عادت انجام نشد."); }
    finally { setBusyHabit(""); }
  }

  async function createGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !newGoal.title.trim()) return;
    setBusyGoal(true);
    setError("");
    try {
      const payload = {
        userId, title: newGoal.title.trim(), description: newGoal.description.trim().slice(0, 1000),
        targetDateKey: newGoal.targetDateKey, status: editingGoal?.status ?? "ACTIVE", colorKey: editingGoal?.colorKey ?? "EMERALD",
        linkedTaskIds: newGoal.linkedTaskIds.slice(0, 20), linkedHabitIds: newGoal.linkedHabitIds.slice(0, 20),
        updatedAt: serverTimestamp(),
      };
      if (editingGoal) await updateDoc(doc(db, "users", userId, "goals", editingGoal.id), payload);
      else await addDoc(collection(db, "users", userId, "goals"), { ...payload, createdAt: serverTimestamp() });
      setNewGoal({ title: "", description: "", targetDateKey: today, linkedTaskIds: [], linkedHabitIds: [] });
      setShowGoalForm(false);
      setEditingGoal(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ذخیره هدف انجام نشد."); }
    finally { setBusyGoal(false); }
  }

  async function setGoalStatus(goal: Goal, status: Goal["status"]) {
    if (!db) return;
    try {
      await updateDoc(doc(db, "users", userId, "goals", goal.id), { status, updatedAt: serverTimestamp() });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "به‌روزرسانی هدف انجام نشد."); }
  }

  async function removeGoal(goal: Goal) {
    if (!db) return;
    try { await deleteDoc(doc(db, "users", userId, "goals", goal.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "حذف هدف انجام نشد."); }
  }

  async function saveJournal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db) return;
    setJournalBusy(true);
    setError("");
    try {
      await setDoc(doc(db, "users", userId, "journalEntries", selectedDate), {
        userId, dateKey: selectedDate, moodLevel: journal.moodLevel,
        note: journal.note.slice(0, 4000), gratitude: journal.gratitude.slice(0, 500),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      setJournalExists(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "ذخیره ژورنال انجام نشد."); }
    finally { setJournalBusy(false); }
  }

  async function moveCard(id: string, direction: -1 | 1) {
    const index = cardOrder.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= cardOrder.length) return;
    const next = [...cardOrder];
    [next[index], next[target]] = [next[target], next[index]];
    setCardOrder(next);
    if (!db || !cardOrderLoaded) return;

    const preferencesRef = doc(db, "users", userId, "settings", "preferences");
    try {
      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(preferencesRef);
        const updatedAt = serverTimestamp();
        if (snapshot.exists()) {
          transaction.update(preferencesRef, {
            userId,
            dashboardCardOrder: next,
            updatedAt,
          });
        } else {
          transaction.set(preferencesRef, {
            userId,
            themeMode: "LIGHT",
            calendarDisplayMode: "DUAL",
            focusMinutes: 25,
            shortBreakMinutes: 5,
            longBreakMinutes: 15,
            dashboardCardOrder: next,
            updatedAt,
          });
        }
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ذخیره ترتیب داشبورد ناموفق بود.");
    }
  }

  const cards: Record<string, ReactNode> = {
    today: (
      <section className="personal-panel personal-today" key="today">
        <header className="personal-panel-heading"><div><span className="eyebrow">نمای روزانه</span><h2>امروز در یک نگاه</h2></div><span className="personal-date">{formatJalaliDate(today, { weekday: "long", day: "numeric", month: "long" })}</span></header>
        <div className="personal-summary-grid">
          <div><strong>{fa.format(todayTasks.length)}</strong><span>کار برنامه‌ریزی‌شده</span></div>
          <div><strong>{fa.format(todayDone)} / {fa.format(activeHabits.length)}</strong><span>عادت انجام‌شده</span></div>
          <div><strong>{fa.format(Math.max(0, activeHabits.length - todayDone))}</strong><span>عادت باقی‌مانده</span></div>
        </div>
        <div className="personal-today-list">
          {todayTasks.slice(0, 5).map((task) => <button key={task.id} type="button" onClick={() => onEditTask(task)}><span>{task.title}</span><small>{formatJalaliDate(task.dateKey, { day: "numeric", month: "short" })}</small></button>)}
          {!todayTasks.length && <p>برای امروز کاری برنامه‌ریزی نشده است.</p>}
        </div>
      </section>
    ),
    goals: (
      <section className="personal-panel" key="goals">
        <header className="personal-panel-heading"><div><span className="eyebrow">چشم‌انداز و پیشرفت</span><h2>اهداف من</h2></div><button type="button" className="secondary-button" onClick={() => { setEditingGoal(null); setNewGoal({ title: "", description: "", targetDateKey: today, linkedTaskIds: [], linkedHabitIds: [] }); setShowGoalForm((value) => !value); }}><Plus size={15}/> هدف جدید</button></header>
        {showGoalForm && <form className="personal-goal-form" onSubmit={(event) => void createGoal(event)}>
          <input value={newGoal.title} onChange={(event) => setNewGoal((v) => ({ ...v, title: event.target.value }))} maxLength={80} placeholder="عنوان هدف" required/>
          <textarea value={newGoal.description} onChange={(event) => setNewGoal((v) => ({ ...v, description: event.target.value }))} maxLength={1000} rows={2} placeholder="توضیحات کوتاه"/>
          <label className="field"><span>تاریخ هدف</span><input type="date" value={newGoal.targetDateKey} onChange={(event) => setNewGoal((v) => ({ ...v, targetDateKey: event.target.value }))} required/></label>
          <div className="goal-link-picker"><strong>کارهای مرتبط</strong>{tasks.slice(0, 30).map((task) => <label key={task.id}><input type="checkbox" checked={newGoal.linkedTaskIds.includes(task.id)} onChange={(event) => setNewGoal((v) => ({ ...v, linkedTaskIds: event.target.checked ? [...v.linkedTaskIds, task.id].slice(0,20) : v.linkedTaskIds.filter((id) => id !== task.id) }))}/>{task.title}</label>)}</div>
          <div className="goal-link-picker"><strong>عادت‌های مرتبط</strong>{activeHabits.map((habit) => <label key={habit.id}><input type="checkbox" checked={newGoal.linkedHabitIds.includes(habit.id)} onChange={(event) => setNewGoal((v) => ({ ...v, linkedHabitIds: event.target.checked ? [...v.linkedHabitIds, habit.id].slice(0,20) : v.linkedHabitIds.filter((id) => id !== habit.id) }))}/>{habit.title}</label>)}</div>
          <div className="personal-form-footer"><button type="button" className="secondary-button" onClick={() => { setShowGoalForm(false); setEditingGoal(null); }}>انصراف</button><button className="primary-button" disabled={busyGoal}>{busyGoal ? "در حال ذخیره…" : editingGoal ? "ذخیره تغییرات" : "ذخیره هدف"}</button></div>
        </form>}
        <div className="personal-goal-list">{goals.map((goal) => {
          const linkedTasks = tasks.filter((task) => goal.linkedTaskIds.includes(task.id));
          const doneTasks = linkedTasks.filter((task) => task.completed).length;
          const linkedHabits = habits.filter((habit) => goal.linkedHabitIds.includes(habit.id));
          const doneHabits = linkedHabits.filter((habit) => logs[habit.id + "_" + today]).length;
          // Exclude deleted or unavailable linked records from the denominator.
          const total = linkedTasks.length + linkedHabits.length;
          const progress = total ? Math.round(((doneTasks + doneHabits) / total) * 100) : 0;
          return <article className="personal-goal-row" key={goal.id}>
            <div className="personal-goal-top"><strong>{goal.title}</strong><span>{formatJalaliDate(goal.targetDateKey, { day: "numeric", month: "short" })}</span></div>
            {goal.description && <p>{goal.description}</p>}
            {total > 0 ? <><div className="goal-progress-track"><i style={{ width: progress + "%" }}/></div><small>{fa.format(progress)}٪ پیشرفت بر اساس کارهای تکمیل‌شده و ثبت عادت‌ها در امروز</small></> : <small>برای محاسبه پیشرفت، کارها یا عادت‌های مرتبط را انتخاب کنید.</small>}
            <div className="personal-goal-actions"><button type="button" onClick={() => { setEditingGoal(goal); setNewGoal({ title: goal.title, description: goal.description, targetDateKey: goal.targetDateKey, linkedTaskIds: [...goal.linkedTaskIds], linkedHabitIds: [...goal.linkedHabitIds] }); setShowGoalForm(true); }}>ویرایش</button><select aria-label="وضعیت هدف" value={goal.status} onChange={(event) => void setGoalStatus(goal, event.target.value as Goal["status"])}><option value="ACTIVE">فعال</option><option value="PAUSED">متوقف</option><option value="COMPLETED">تکمیل‌شده</option></select><button type="button" onClick={() => void removeGoal(goal)}>حذف</button></div>
          </article>;
        })}{!goals.length && <p className="personal-empty">هنوز هدفی ثبت نشده است.</p>}</div>
      </section>
    ),
    habits: (
      <section className="personal-panel" key="habits">
        <header className="personal-panel-heading"><div><span className="eyebrow">استمرار و روتین</span><h2>عادت‌های امروز</h2></div><button type="button" className="secondary-button" onClick={() => setShowHabitForm((value) => !value)}><Plus size={15}/> عادت جدید</button></header>
        {showHabitForm && <form className="personal-inline-form" onSubmit={(event) => void createHabit(event)}><input value={newHabit} onChange={(event) => setNewHabit(event.target.value)} maxLength={80} placeholder="عنوان عادت جدید" aria-label="عنوان عادت جدید" required/><button className="primary-button" disabled={busyHabit === "new"}>افزودن</button></form>}
        <div className="personal-habit-list">
          {activeHabits.map((habit) => <div className="personal-habit-row" key={habit.id}><span className="personal-habit-icon"><Sparkles size={17}/></span><div className="personal-habit-copy"><strong>{habit.title}</strong><small>هدف هفتگی: {fa.format(habit.targetPerWeek)} روز</small></div><button type="button" className={logs[`${habit.id}_${today}`] ? "habit-check is-done" : "habit-check"} disabled={busyHabit === habit.id} onClick={() => void toggleHabit(habit)} aria-pressed={!!logs[`${habit.id}_${today}`]} aria-label={`تغییر وضعیت عادت ${habit.title}`}>{logs[`${habit.id}_${today}`] ? <Check size={17}/> : <Circle size={17}/>}</button></div>)}
          {!habits.length && <p className="personal-empty">هنوز عادتی ثبت نشده است. اولین عادت کوچک و قابل‌اندازه‌گیری خود را اضافه کنید.</p>}
        </div>
      </section>
    ),
    journal: (
      <section className="personal-panel" key="journal">
        <header className="personal-panel-heading"><div><span className="eyebrow">ثبت و بازتاب</span><h2>ژورنال روزانه</h2></div><BookOpen size={19}/></header>
        <form className="personal-journal-form" onSubmit={(event) => void saveJournal(event)}>
          <label className="field"><span>تاریخ</span><input type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></label>
          <div className="mood-picker"><span>امروز چه حالی داشتی؟</span><div>{moodOptions.map((mood) => <button key={mood.value} type="button" className={journal.moodLevel === mood.value ? "mood-option active" : "mood-option"} onClick={() => setJournal((value) => ({ ...value, moodLevel: mood.value }))} aria-pressed={journal.moodLevel === mood.value}><strong>{mood.symbol}</strong><small>{mood.label}</small></button>)}</div></div>
          <label className="field"><span>سه نکته یا اتفاق مهم روز</span><textarea rows={4} maxLength={4000} value={journal.note} onChange={(event) => setJournal((value) => ({ ...value, note: event.target.value }))} placeholder="چه چیزی امروز ارزش ثبت‌کردن دارد؟"/></label>
          <label className="field"><span>سپاسگزاری</span><textarea rows={2} maxLength={500} value={journal.gratitude} onChange={(event) => setJournal((value) => ({ ...value, gratitude: event.target.value }))} placeholder="امروز بابت چه چیزی سپاسگزار هستی؟"/></label>
          <div className="personal-form-footer"><small>{journalExists ? "یادداشت این روز ذخیره شده است." : "هنوز یادداشتی برای این روز ذخیره نشده است."}</small><button className="primary-button" disabled={journalBusy}><Save size={15}/>{journalBusy ? "در حال ذخیره…" : "ذخیره ژورنال"}</button></div>
        </form>
      </section>
    ),
    year: (
      <section className="personal-panel personal-year-panel" key="year">
        <header className="personal-panel-heading"><div><span className="eyebrow">نگاه کلان</span><h2>سال در یک نگاه</h2></div><div className="year-controls"><button type="button" onClick={() => setYear((value) => value - 1)} aria-label="سال قبل"><ArrowDown size={15}/></button><strong>{fa.format(year)}</strong><button type="button" onClick={() => setYear((value) => value + 1)} aria-label="سال بعد"><ArrowUp size={15}/></button></div></header>
        <p className="personal-year-caption">تعداد عادت‌های انجام‌شده در هر روز؛ رنگ پررنگ‌تر نشان‌دهنده استمرار بیشتر است.</p>
        <div className="year-dot-grid">{yearDays.map((key) => { const count = yearActivity[key] ?? 0; return <span key={key} className={count ? `year-dot level-${Math.min(4, count)}` : "year-dot"} title={`${formatJalaliDate(key, { day: "numeric", month: "long" })} · ${fa.format(count)} عادت`}/>; })}</div>
        <div className="year-dot-legend"><span>کم</span>{[0,1,2,3,4].map((level) => <i key={level} className={level ? `year-dot level-${level}` : "year-dot"}/>)}<span>زیاد</span></div>
      </section>
    ),
  };

  return (
    <div className="personal-workspace">
      <header className="dashboard-heading personal-heading"><div><span className="eyebrow">سلامت برنامه‌ریزی و استمرار</span><h1>روزت را یکپارچه ببین.</h1><p>کارها، عادت‌ها و حال‌وهوای روزانه در یک فضای مشترک.</p></div><span className="personal-heading-icon"><Heart size={22}/></span></header>
      <div className="personal-layout-tools"><span>چیدمان کارت‌ها</span><small>ترتیب نمایش ذخیره و بین دستگاه‌های شما همگام‌سازی می‌شود.</small></div>
      {error && <div className="inline-error" role="alert">{error}</div>}
      {cardOrder.filter((id) => cards[id]).map((id) => <div className="personal-card-wrap" key={id}><div className="personal-card-order"><button type="button" onClick={() => moveCard(id, -1)} aria-label="انتقال کارت به بالا" disabled={cardOrder.indexOf(id) === 0}><ArrowUp size={13}/></button><button type="button" onClick={() => moveCard(id, 1)} aria-label="انتقال کارت به پایین" disabled={cardOrder.indexOf(id) === cardOrder.length - 1}><ArrowDown size={13}/></button></div>{cards[id]}</div>)}
    </div>
  );
}
