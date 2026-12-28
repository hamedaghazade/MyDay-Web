import { createTaskCompletionId } from "./taskCompletionId.mjs";
import { nextDateAfterCompletion } from "./recurrence.mjs";
import { buildRecurrenceDetailsFields } from "./recurrenceDetails.mjs";
import {
  collection,
  deleteField,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
  type DocumentReference,
  type FieldValue,
} from "firebase/firestore";

export type TaskCategory = "WORK" | "PERSONAL" | "STUDY" | "HEALTH";
export type TaskPriority = "HIGH" | "MEDIUM" | "LOW";
export type TaskStatus = "ACTIVE" | "INBOX" | "SOMEDAY";

export type Subtask = {
  id: string;
  title: string;
  done: boolean;
};

export type TaskDraft = {
  title: string;
  notes: string;
  dateKey: string;
  startMinute?: number;
  durationMinutes: number;
  category: TaskCategory;
  priority: TaskPriority;
  completed: boolean;
  topPriority: boolean;
  status: TaskStatus;
  actualMinutes?: number;
  tags: string[];
  subtasks: Subtask[];
  blockedBy: string[];
  recurrence?: string;
  recurrenceMode?: string | null;
  recurrenceInterval?: number;
  recurrenceWeekDays?: number[];
  recurrenceMonthlyDay?: number | null;
  recurrenceMonthlyLastWeekday?: number | null;
  recurrenceEndDateKey?: string | null;
  recurrenceMaxCount?: number | null;
};

export type TaskRecord = TaskDraft & {
  id: string;
  userId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  recurrence?: string;
  recurrenceEndDateKey?: string | null;
  recurrenceMode?: string | null;
  recurrenceInterval?: number;
  recurrenceWeekDays?: number[];
  recurrenceMonthlyDay?: number | null;
  recurrenceMonthlyLastWeekday?: number | null;
  recurrenceMaxCount?: number | null;
  recurrenceCompletedCount?: number;
  blockedBy: string[];
};

function assertTaskDraft(draft: TaskDraft): void {
  if (!draft.title.trim() || draft.title.trim().length > 140) {
    throw new Error("عنوان کار باید بین ۱ تا ۱۴۰ نویسه باشد.");
  }
  if (draft.notes.length > 1000) {
    throw new Error("یادداشت این نسخه حداکثر می‌تواند ۱۰۰۰ نویسه باشد.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateKey)) {
    throw new Error("تاریخ انتخاب‌شده معتبر نیست.");
  }
  if (!Number.isInteger(draft.durationMinutes) || draft.durationMinutes < 5 || draft.durationMinutes > 720) {
    throw new Error("مدت تخمینی باید بین ۵ تا ۷۲۰ دقیقه باشد.");
  }
  if (draft.startMinute !== undefined && (!Number.isInteger(draft.startMinute) || draft.startMinute < 0 || draft.startMinute > 1439)) {
    throw new Error("زمان شروع معتبر نیست.");
  }
  if (draft.actualMinutes !== undefined && (!Number.isInteger(draft.actualMinutes) || draft.actualMinutes < 1 || draft.actualMinutes > 1440)) {
    throw new Error("زمان واقعی باید بین ۱ تا ۱۴۴۰ دقیقه باشد.");
  }
  if (draft.tags.length > 8 || draft.tags.some((tag) => !tag.trim() || tag.trim().length > 24)) {
    throw new Error("حداکثر ۸ برچسب با طول ۱ تا ۲۴ نویسه مجاز است.");
  }
  if (draft.subtasks.length > 15 || draft.subtasks.some((item) => !item.title.trim() || item.title.length > 100)) {
    throw new Error("حداکثر ۱۵ زیروظیفه با عنوان حداکثر ۱۰۰ نویسه مجاز است.");
  }
  if (draft.blockedBy.length > 10 || draft.blockedBy.some((id) => !id.trim())) {
    throw new Error("حداکثر ۱۰ پیش‌نیاز معتبر مجاز است.");
  }
  const recurrence = draft.recurrence ?? "NONE";
  const recurrenceTypes = ["NONE", "DAILY", "WEEKDAYS", "WEEKLY", "CUSTOM_DAYS", "INTERVAL_DAYS", "INTERVAL_WEEKS", "MONTHLY_DAY", "MONTHLY_LAST_WEEKDAY", "YEARLY"];
  if (!recurrenceTypes.includes(recurrence)) throw new Error("الگوی تکرار معتبر نیست.");
  if (recurrence !== "NONE") {
    if (draft.recurrenceMode && !["FIXED", "AFTER_COMPLETION"].includes(draft.recurrenceMode)) throw new Error("روش تکرار معتبر نیست.");
    if (!Number.isInteger(draft.recurrenceInterval ?? 1) || (draft.recurrenceInterval ?? 1) < 1 || (draft.recurrenceInterval ?? 1) > 365) throw new Error("فاصله تکرار باید بین ۱ تا ۳۶۵ باشد.");
    if ((draft.recurrenceWeekDays ?? []).some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw new Error("روزهای هفته برای تکرار معتبر نیستند.");
    if (["CUSTOM_DAYS", "INTERVAL_WEEKS"].includes(recurrence) && !(draft.recurrenceWeekDays?.length)) throw new Error("حداقل یک روز هفته را برای تکرار انتخاب کنید.");
    if (draft.recurrenceEndDateKey && (!/^\d{4}-\d{2}-\d{2}$/.test(draft.recurrenceEndDateKey) || draft.recurrenceEndDateKey < draft.dateKey)) throw new Error("تاریخ پایان تکرار نمی‌تواند قبل از تاریخ شروع باشد.");
    if (draft.recurrenceMaxCount != null && (!Number.isInteger(draft.recurrenceMaxCount) || draft.recurrenceMaxCount < 1 || draft.recurrenceMaxCount > 999)) throw new Error("تعداد دفعات تکرار باید بین ۱ تا ۹۹۹ باشد.");
    if (recurrence === "MONTHLY_DAY" && (!Number.isInteger(draft.recurrenceMonthlyDay) || (draft.recurrenceMonthlyDay ?? 0) < 1 || (draft.recurrenceMonthlyDay ?? 0) > 31)) throw new Error("روز ماه برای تکرار معتبر نیست.");
    if (recurrence === "MONTHLY_LAST_WEEKDAY" && (!Number.isInteger(draft.recurrenceMonthlyLastWeekday) || (draft.recurrenceMonthlyLastWeekday ?? -1) < 0 || (draft.recurrenceMonthlyLastWeekday ?? 7) > 6)) throw new Error("روز هفته برای تکرار ماهانه معتبر نیست.");
  }
}

function taskCollection(db: Firestore, uid: string) {
  return collection(db, "users", uid, "tasks");
}

export async function saveTask(
  db: Firestore,
  uid: string,
  taskId: string | null,
  draft: TaskDraft,
): Promise<string> {
  assertTaskDraft(draft);
  const taskRef = taskId
    ? doc(db, "users", uid, "tasks", taskId)
    : doc(taskCollection(db, uid));
  const detailsRef = doc(db, "users", uid, "taskDetails", taskRef.id);
  const subtasksRef = doc(db, "users", uid, "taskSubtasks", taskRef.id);
  const now = serverTimestamp();

  const core: Record<string, unknown> = {
    title: draft.title.trim(),
    notes: draft.notes,
    dateKey: draft.dateKey,
    durationMinutes: draft.durationMinutes,
    category: draft.category,
    priority: draft.priority,
    completed: draft.completed,
    topPriority: draft.topPriority,
    status: draft.status,
    blockedBy: [...new Set(draft.blockedBy)],
    updatedAt: now,
  };
  if (draft.startMinute !== undefined) core.startMinute = draft.startMinute;
  if (draft.actualMinutes !== undefined) core.actualMinutes = draft.actualMinutes;

  const recurrence = draft.recurrence ?? "NONE";
  const shouldWriteDetails = !!taskId || draft.tags.length > 0 || recurrence !== "NONE";
  const recurrenceFields = buildRecurrenceDetailsFields(draft);
  const detailsPatch: Record<string, unknown> = {
    userId: uid,
    updatedAt: now,
    ...(taskId || draft.tags.length > 0 ? { tags: [...new Set(draft.tags.map((tag) => tag.trim()))] } : {}),
    ...recurrenceFields,
  };

  // Clear stale optional fields when an existing task changes recurrence pattern.
  // Firestore rules reject null for typed optional recurrence fields; delete absent keys instead.
  if (taskId) {
    for (const field of [
      "recurrenceWeekDays",
      "recurrenceMonthlyDay",
      "recurrenceMonthlyLastWeekday",
      "recurrenceEndDateKey",
      "recurrenceMaxCount",
    ]) {
      if (!(field in recurrenceFields)) detailsPatch[field] = deleteField();
    }
    if (recurrence === "NONE") {
      detailsPatch.recurrenceMode = deleteField();
      detailsPatch.recurrenceInterval = deleteField();
    }
  }

  const writeSubtasks = !!taskId || draft.subtasks.length > 0;
  const subtasksPayload = {
    userId: uid,
    subtasks: draft.subtasks.map((item) => ({
      id: item.id,
      title: item.title.trim(),
      done: item.done,
    })),
    updatedAt: now,
  };

  if (taskId) {
    // Existing task and its detail documents are updated atomically.
    const batch = writeBatch(db);
    const patch: Record<string, unknown> = { ...core };
    if (draft.startMinute === undefined) patch.startMinute = deleteField();
    if (draft.actualMinutes === undefined) patch.actualMinutes = deleteField();
    batch.update(taskRef, patch);
    if (shouldWriteDetails) batch.set(detailsRef, detailsPatch, { merge: true });
    if (writeSubtasks) batch.set(subtasksRef, subtasksPayload, { merge: true });
    await batch.commit();
    return taskRef.id;
  }

  // Create the parent task first. Some deployed rule revisions require the
  // parent document to exist (rather than only existAfter) when creating
  // taskDetails/taskSubtasks. Auxiliary writes still use one atomic batch.
  const parentBatch = writeBatch(db);
  parentBatch.set(taskRef, {
    userId: uid,
    ...core,
    createdAt: now,
  });
  await parentBatch.commit();

  if (shouldWriteDetails || writeSubtasks) {
    const auxiliaryBatch = writeBatch(db);
    if (shouldWriteDetails) auxiliaryBatch.set(detailsRef, detailsPatch, { merge: true });
    if (writeSubtasks) auxiliaryBatch.set(subtasksRef, subtasksPayload, { merge: true });
    try {
      await auxiliaryBatch.commit();
    } catch (error) {
      // Avoid leaving a partially-created task when its recurrence metadata is rejected.
      try {
        await deleteDoc(taskRef);
      } catch (rollbackError) {
        console.error("[MyDay] task creation rollback failed", {
          taskPath: taskRef.path,
          rollbackError,
        });
      }
      console.error("[MyDay] task auxiliary write rejected", {
        taskPath: taskRef.path,
        detailsPath: shouldWriteDetails ? detailsRef.path : null,
        subtasksPath: writeSubtasks ? subtasksRef.path : null,
        recurrence,
        recurrenceFields,
        errorCode: (error as { code?: string })?.code,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
  return taskRef.id;
}

export async function setTaskCompleted(
  db: Firestore,
  uid: string,
  task: Pick<TaskRecord, "id" | "recurrence" | "recurrenceMode" | "dateKey" | "recurrenceEndDateKey" | "recurrenceInterval" | "recurrenceWeekDays" | "recurrenceMonthlyDay" | "recurrenceMonthlyLastWeekday" | "recurrenceMaxCount" | "recurrenceCompletedCount" | "subtasks">,
  occurrenceDateKey: string,
  completed: boolean,
  workDaysMode: "SAT_TO_THU" | "SAT_TO_WED" = "SAT_TO_THU",
): Promise<void> {
  const now = serverTimestamp();
  if (task.recurrence && task.recurrence !== "NONE" && task.recurrenceMode === "AFTER_COMPLETION") {
    const taskRef = doc(db, "users", uid, "tasks", task.id);
    if (!completed) {
      await updateDoc(taskRef, { completed: false, updatedAt: now });
      return;
    }
    const nextCount = (task.recurrenceCompletedCount ?? 0) + 1;
    const nextDate = nextDateAfterCompletion(task, occurrenceDateKey, workDaysMode);
    const batch = writeBatch(db);
    if (nextDate) {
      batch.update(taskRef, { dateKey: nextDate, completed: false, updatedAt: now });
      batch.set(doc(db, "users", uid, "taskSubtasks", task.id), {
        userId: uid,
        subtasks: task.subtasks.map((item) => ({ ...item, done: false })),
        updatedAt: now,
      }, { merge: true });
    } else {
      batch.update(taskRef, { completed: true, updatedAt: now });
    }
    batch.set(doc(db, "users", uid, "taskDetails", task.id), {
      userId: uid,
      recurrenceCompletedCount: nextCount,
      updatedAt: now,
    }, { merge: true });
    await batch.commit();
    return;
  }
  if (task.recurrence && task.recurrence !== "NONE") {
    const completionId = createTaskCompletionId(task.id, occurrenceDateKey);
    const completionRef = doc(db, "users", uid, "taskCompletions", completionId);
    const current = await getDoc(completionRef);
    await updateOrCreateCompletion(completionRef, current.exists(), uid, task.id, occurrenceDateKey, completed, now);
    return;
  }
  await updateDoc(doc(db, "users", uid, "tasks", task.id), { completed, updatedAt: now });
}
async function updateOrCreateCompletion(
  ref: DocumentReference,
  exists: boolean,
  uid: string,
  taskId: string,
  dateKey: string,
  completed: boolean,
  now: FieldValue,
): Promise<void> {
  const batch = writeBatch(ref.firestore);
  if (exists) {
    batch.update(ref, { completed, updatedAt: now });
  } else {
    batch.set(ref, { userId: uid, taskId, dateKey, completed, updatedAt: now });
  }
  await batch.commit();
}

export async function deleteTask(db: Firestore, uid: string, taskId: string): Promise<void> {
  const completions = await getDocs(query(
    collection(db, "users", uid, "taskCompletions"),
    where("taskId", "==", taskId),
  ));

  // Keep each batch below Firestore's 500-write limit, including the final task deletes.
  const refs = completions.docs.map((item) => item.ref);
  for (let offset = 0; offset < refs.length; offset += 450) {
    const batch = writeBatch(db);
    refs.slice(offset, offset + 450).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, "users", uid, "taskDetails", taskId));
  batch.delete(doc(db, "users", uid, "taskSubtasks", taskId));
  batch.delete(doc(db, "users", uid, "tasks", taskId));
  await batch.commit();
}

export function toTaskRecord(
  id: string,
  data: Record<string, unknown>,
  details?: Record<string, unknown>,
  subtasksData?: Record<string, unknown>,
): TaskRecord | null {
  if (typeof data.userId !== "string" || typeof data.title !== "string" ||
      typeof data.dateKey !== "string" || typeof data.durationMinutes !== "number") return null;

  const category = ["WORK", "PERSONAL", "STUDY", "HEALTH"].includes(String(data.category))
    ? data.category as TaskCategory : "PERSONAL";
  const priority = ["HIGH", "MEDIUM", "LOW"].includes(String(data.priority))
    ? data.priority as TaskPriority : "MEDIUM";
  const status = ["ACTIVE", "INBOX", "SOMEDAY"].includes(String(data.status))
    ? data.status as TaskStatus : "ACTIVE";
  const rawSubtasks = Array.isArray(subtasksData?.subtasks)
    ? subtasksData.subtasks : Array.isArray(data.subtasks) ? data.subtasks : [];
  const subtasks = rawSubtasks.filter((item): item is Subtask =>
    !!item && typeof item === "object" &&
    typeof (item as Subtask).id === "string" &&
    typeof (item as Subtask).title === "string" &&
    typeof (item as Subtask).done === "boolean"
  ).slice(0, 15);
  const rawTags = Array.isArray(details?.tags) ? details.tags : Array.isArray(data.tags) ? data.tags : [];
  const tags = rawTags.filter((tag): tag is string => typeof tag === "string").slice(0, 8);

  return {
    id,
    userId: data.userId,
    title: data.title,
    notes: typeof data.notes === "string" ? data.notes : "",
    dateKey: data.dateKey,
    ...(typeof data.startMinute === "number" ? { startMinute: data.startMinute } : {}),
    durationMinutes: data.durationMinutes,
    category,
    priority,
    completed: data.completed === true,
    topPriority: data.topPriority === true,
    status,
    ...(typeof data.actualMinutes === "number" ? { actualMinutes: data.actualMinutes } : {}),
    tags,
    subtasks,
    ...(() => {
      const read = (key: string) => Object.prototype.hasOwnProperty.call(details ?? {}, key)
        ? details?.[key] : data[key];
      const recurrence = read("recurrence");
      const recurrenceEndDateKey = read("recurrenceEndDateKey");
      const recurrenceMode = read("recurrenceMode");
      const recurrenceInterval = read("recurrenceInterval");
      const recurrenceWeekDays = read("recurrenceWeekDays");
      const recurrenceMonthlyDay = read("recurrenceMonthlyDay");
      const recurrenceMonthlyLastWeekday = read("recurrenceMonthlyLastWeekday");
      const recurrenceMaxCount = read("recurrenceMaxCount");
      const recurrenceCompletedCount = read("recurrenceCompletedCount");
      return {
        ...(typeof recurrence === "string" ? { recurrence } : {}),
        ...(typeof recurrenceEndDateKey === "string" ? { recurrenceEndDateKey } : {}),
        ...(typeof recurrenceMode === "string" ? { recurrenceMode } : {}),
        ...(typeof recurrenceInterval === "number" ? { recurrenceInterval } : {}),
        ...(Array.isArray(recurrenceWeekDays) ? { recurrenceWeekDays: recurrenceWeekDays.filter((x): x is number => typeof x === "number") } : {}),
        ...(typeof recurrenceMonthlyDay === "number" ? { recurrenceMonthlyDay } : {}),
        ...(typeof recurrenceMonthlyLastWeekday === "number" ? { recurrenceMonthlyLastWeekday } : {}),
        ...(typeof recurrenceMaxCount === "number" ? { recurrenceMaxCount } : {}),
        ...(typeof recurrenceCompletedCount === "number" ? { recurrenceCompletedCount } : {}),
      };
    })(),
    blockedBy: Array.isArray(data.blockedBy) ? data.blockedBy.filter((x): x is string => typeof x === "string") : [],
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}
