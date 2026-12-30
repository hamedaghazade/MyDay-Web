import { memo } from "react";
import {
  AlertCircle,
  CalendarDays,
  Clock3,
  Flag,
  ListChecks,
  Pencil,
  RefreshCw,
  Tag,
  Trash2,
} from "lucide-react";
import { formatJalaliDate } from "../jalaliCalendar.mjs";
import type { TaskRecord } from "../taskService";

export type TaskOccurrence = TaskRecord & {
  occurrenceDateKey: string;
  dueToday: boolean;
};

type Props = {
  task: TaskOccurrence;
  completed: boolean;
  blockers: Pick<TaskRecord, "id" | "title">[];
  busy: boolean;
  onToggle: (task: TaskOccurrence, occurrenceDateKey: string, completed: boolean) => void;
  onEdit: (task: TaskOccurrence) => void;
  onDelete: (task: TaskOccurrence) => void;
  selected?: boolean;
  onSelect?: (taskId: string, selected: boolean) => void;
};

const PERSIAN_NUMBER_FORMATTER = new Intl.NumberFormat("fa-IR");

export const TaskCard = memo(function TaskCard({ task, completed, blockers, busy, onToggle, onEdit, onDelete, selected = false, onSelect }: Props) {
  const completedSubtasks = task.subtasks.filter((item) => item.done).length;
  const recurring = !!task.recurrence && task.recurrence !== "NONE";

  return (
    <article className={["task-card", completed ? "is-completed" : "", selected ? "is-selected" : ""].filter(Boolean).join(" ")}>
      {onSelect && <label className="task-select-control" title="انتخاب کار"><input type="checkbox" checked={selected} onChange={(event) => onSelect(task.id, event.target.checked)} aria-label={`انتخاب ${task.title}`} /><span /></label>}
      <label className="completion-control" title={completed ? "بازگرداندن به حالت انجام‌نشده" : "علامت‌گذاری به‌عنوان انجام‌شده"}>
        <input
          type="checkbox"
          checked={completed}
          disabled={busy || blockers.length > 0}
          onChange={(event) => onToggle(task, task.occurrenceDateKey, event.target.checked)}
          aria-label={completed ? `بازگرداندن ${task.title} به حالت باز` : `تکمیل ${task.title}`}
        />
        <span aria-hidden="true" />
      </label>

      <div className="task-main">
        <div className="task-title-row">
          <h3>{task.title}</h3>
          {task.topPriority && <span className="task-badge top-priority-label">اولویت اصلی</span>}
          {recurring && <span className="task-badge recurrence-label"><RefreshCw size={12} /> تکرارشونده</span>}
          {task.priority === "HIGH" && <span className="task-badge high-priority-label"><Flag size={12} /> مهم</span>}
        </div>

        {task.notes && <p className="task-notes">{task.notes}</p>}

        <div className="task-meta">
          <span><CalendarDays size={13} />{formatJalaliDate(task.occurrenceDateKey, { day: "numeric", month: "short" })}</span>
          {task.startMinute !== undefined && <span><Clock3 size={13} />{PERSIAN_NUMBER_FORMATTER.format(Math.floor(task.startMinute / 60)).padStart(2, "0")}:{String(task.startMinute % 60).padStart(2, "0")}</span>}
          <span><Clock3 size={13} />{PERSIAN_NUMBER_FORMATTER.format(task.durationMinutes)} دقیقه</span>
          <span><Tag size={13} />{task.category === "WORK" ? "کاری" : task.category === "STUDY" ? "آموزشی" : task.category === "HEALTH" ? "سلامت" : "شخصی"}</span>
          <span className={`priority-${task.priority.toLowerCase()}`}>اولویت {task.priority === "HIGH" ? "زیاد" : task.priority === "LOW" ? "کم" : "متوسط"}</span>
          <span>{task.status === "INBOX" ? "صندوق ورودی" : task.status === "SOMEDAY" ? "شاید در آینده" : "فعال"}</span>
        </div>

        {blockers.length > 0 && (
          <div className="dependency-warning"><AlertCircle size={14} />در انتظار پیش‌نیاز: {blockers.map((item) => item.title).join("، ")}</div>
        )}

        {task.tags.length > 0 && (
          <div className="tag-row">{task.tags.map((tag) => <span className="tag" key={tag}>#{tag}</span>)}</div>
        )}

        {task.subtasks.length > 0 && (
          <div className="subtask-progress">
            <span><ListChecks size={13} />{PERSIAN_NUMBER_FORMATTER.format(completedSubtasks)} از {PERSIAN_NUMBER_FORMATTER.format(task.subtasks.length)} زیروظیفه</span>
            <span className="progress-track"><span style={{ width: `${completedSubtasks / task.subtasks.length * 100}%` }} /></span>
          </div>
        )}
      </div>

      <div className="task-actions">
        <button type="button" className="icon-button" aria-label={`ویرایش ${task.title}`} title="ویرایش" onClick={() => onEdit(task)} disabled={busy}><Pencil size={16} /></button>
        <button type="button" className="icon-button danger-action" aria-label={`حذف ${task.title}`} title="حذف" onClick={() => onDelete(task)} disabled={busy}><Trash2 size={16} /></button>
      </div>
    </article>
  );
});
