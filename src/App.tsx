import { useEffect, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  limit,
  onSnapshot,
  query,
} from "firebase/firestore";
import { auth, db, googleProvider, isFirebaseConfigured } from "./firebase";

type TaskPreview = {
  id: string;
  title: string;
  dateKey: string;
  completed: boolean;
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tasks, setTasks] = useState<TaskPreview[]>([]);
  const [dataStatus, setDataStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [dataError, setDataError] = useState("");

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

  // Read-only first integration: listen only to the signed-in user's task collection.
  useEffect(() => {
    if (!user || !db) {
      setTasks([]);
      setDataStatus("idle");
      setDataError("");
      return;
    }

    setDataStatus("loading");
    setDataError("");
    return onSnapshot(
      query(
        collection(db, "users", user.uid, "tasks"),
        limit(12),
      ),
      (snapshot) => {
        const nextTasks: TaskPreview[] = [];
        snapshot.forEach((taskDoc) => {
          const data = taskDoc.data();
          // Ignore malformed or unexpectedly foreign records; security rules remain authoritative.
          if (data.userId !== user.uid || typeof data.title !== "string") return;
          nextTasks.push({
            id: taskDoc.id,
            title: data.title,
            dateKey: typeof data.dateKey === "string" ? data.dateKey : "",
            completed: data.completed === true,
          });
        });
        nextTasks.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
        setTasks(nextTasks);
        setDataStatus("ready");
      },
      (cause) => {
        setDataError(cause.message || "خواندن اطلاعات از Firestore ناموفق بود.");
        setDataStatus("error");
      },
    );
  }, [user]);

  async function handleGoogleSignIn() {
    if (!auth) return;
    setBusy(true);
    setError("");
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "خطای ناشناخته";
      setError(message);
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
      const message = cause instanceof Error ? cause.message : "خطای ناشناخته";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="./" aria-label="صفحه اصلی MyDay">
          <span className="brand-mark">م</span>
          <span>MyDay</span>
        </a>
        <span className="topbar-note">نسخه وب · پیش‌نمایش اولیه</span>
      </header>

      <section className="welcome-card" aria-labelledby="page-title">
        <div className="eyebrow">مدیریت آگاهانه روزمره</div>
        <h1 id="page-title">روزت را با وضوح بیشتری مدیریت کن.</h1>
        <p className="intro">
          نسخه وب MyDay برای موبایل، تبلت و دسکتاپ در حال آماده‌سازی است.
          در این مرحله زیرساخت ورود و اتصال فقط‌خواندنی به اطلاعات کارها فراهم شده است.
        </p>

        {!isFirebaseConfigured ? (
          <div className="notice" role="status">
            <strong>پیکربندی Firebase تکمیل نشده است.</strong>
            <span>
              پس از ثبت برنامه وب در پروژه Firebase، مقادیر تنظیمات آن باید
              در متغیرهای محیطی مخزن قرار بگیرند.
            </span>
          </div>
        ) : !authReady ? (
          <p className="status">در حال بررسی وضعیت ورود…</p>
        ) : user ? (
          <div className="signed-in">
            <div className="user-summary">
              {user.photoURL ? (
                <img src={user.photoURL} alt="" className="avatar" />
              ) : (
                <span className="avatar avatar-fallback">
                  {(user.displayName || user.email || "م").slice(0, 1)}
                </span>
              )}
              <div>
                <strong>{user.displayName || "کاربر MyDay"}</strong>
                <span>{user.email}</span>
              </div>
            </div>
            <section className="uid-panel" aria-labelledby="firebase-uid-title">
              <div className="uid-panel-heading">
                <h2 id="firebase-uid-title">شناسه حساب Firebase</h2>
                <span>UID</span>
              </div>
              <code className="uid-value" dir="ltr">{user.uid}</code>
              <p>این شناسه را با UID همان حساب در نسخه اندروید مقایسه کنید. آن را در فضای عمومی منتشر نکنید.</p>
            </section>
            <button className="secondary-button" onClick={handleSignOut} disabled={busy}>
              {busy ? "لطفاً صبر کنید…" : "خروج از حساب"}
            </button>
            <p className="status">
              ورود با موفقیت انجام شده است. اتصال Firestore فقط‌خواندنی است و هیچ داده‌ای تغییر نمی‌کند.
            </p>
            <section className="task-preview" aria-labelledby="task-preview-title">
              <div className="task-preview-heading">
                <h2 id="task-preview-title">کارهای ذخیره‌شده</h2>
                {dataStatus === "ready" && <span>{tasks.length} کار</span>}
              </div>
              {dataStatus === "loading" && <p className="status">در حال خواندن کارها…</p>}
              {dataStatus === "error" && (
                <p className="error" role="alert">{dataError}</p>
              )}
              {dataStatus === "ready" && tasks.length === 0 && (
                <p className="status">برای این حساب، کاری در مجموعه tasks پیدا نشد.</p>
              )}
              {dataStatus === "ready" && tasks.length > 0 && (
                <ul className="task-list">
                  {tasks.slice(0, 12).map((task) => (
                    <li key={task.id} className={task.completed ? "task-done" : ""}>
                      <span className="task-state" aria-hidden="true">{task.completed ? "✓" : "○"}</span>
                      <span className="task-title">{task.title}</span>
                      {task.dateKey && <time>{task.dateKey}</time>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="read-only-note">نمایش آزمایشی · فقط خواندن · حداکثر ۱۲ سند از سرور</p>
            </section>
          </div>
        ) : (
          <button
            className="google-button"
            onClick={handleGoogleSignIn}
            disabled={busy}
          >
            <GoogleMark />
            {busy ? "در حال اتصال…" : "ورود با حساب Google"}
          </button>
        )}

        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="feature-grid" aria-label="بخش‌های برنامه">
        <article className="feature-card">
          <span className="feature-number">۰۱</span>
          <h2>برنامه‌ریزی روزانه</h2>
          <p>سامان‌دهی کارها و اولویت‌های روز.</p>
        </article>
        <article className="feature-card">
          <span className="feature-number">۰۲</span>
          <h2>عادت‌ها و تمرکز</h2>
          <p>پیگیری پیوستگی و ثبت زمان تمرکز.</p>
        </article>
        <article className="feature-card">
          <span className="feature-number">۰۳</span>
          <h2>مرور و یادداشت</h2>
          <p>ثبت تجربه‌ها و مرور پیشرفت.</p>
        </article>
      </section>

      <footer className="footer">
        <span>MyDay</span>
        <span>ساخت نسخه وب در حال انجام است.</span>
      </footer>
    </main>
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
