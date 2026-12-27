# MyDay Shared Firestore Data Contract

Status: draft, based on the Android `main` branch inspected on 2026-12-27.
Scope: compatibility contract for the Android app and the MyDay Web app. This document does not authorize or perform Firestore rule changes, data migration, or deployment.

## 1. Non-negotiable project and database identity

- Firebase project ID: `gen-lang-client-0919107345`.
- Firestore database ID used by Android: `ai-studio-android-5c8d975e-ef0c-4646-9a1e-dbfa01e191ea`.
- Android obtains Firestore with the named-database overload, not the default database.
- The web app must use the same named database (Firebase Web SDK: `getFirestore(app, DATABASE_ID)`). Calling `getFirestore(app)` without the database ID would select the default database and would not address the Android data store.
- Both clients must authenticate against the same Firebase project and Google provider. Use the authenticated Firebase user's `uid` as the owner key. Never key data by email, display name, or a client-generated user ID.
- Before enabling web writes, verify on a controlled test account that the web and Android Google sign-ins resolve to the same Firebase UID. Do not copy, expose, or hardcode a real user's UID.

## 2. Canonical document layout

All application data is scoped below:

```
users/{uid}/
  tasks/{taskId}
  taskDetails/{taskId}
  taskSubtasks/{taskId}
  taskCompletions/{taskId}_{dateKey}
  countdowns/{countdownId}
  habits/{habitId}
  habitLogs/{habitId}_{dateKey}
  focusSessions/{sessionId}
  journalEntries/{dateKey}
  reviews/{reviewType}_{dateKey}
  settings/preferences
```

The `users/{uid}` document itself is not a user profile record; the Android rules deny direct reads and writes at that document level. Application records live in its subcollections.

## 3. Shared scalar conventions

- `userId`: required owner field on every record; must equal the authenticated UID.
- Enum-like values: stored as case-sensitive uppercase strings, matching Kotlin enum names.
- Dates: `dateKey` and other date-key fields use Gregorian ISO date strings, exactly `YYYY-MM-DD` (for example, `2026-12-27`). The Android UI may display Jalali dates, but the persisted key is Gregorian.
- Times of day: `startMinute` is an integer from 0 to 1439, measured from midnight.
- Durations: integer minutes; validate against the collection-specific limits below.
- Timestamps: Firestore Timestamp values. For writes, use Firestore `serverTimestamp()`; do not serialize timestamps as ISO strings or JavaScript milliseconds.
- Optional fields: preserve the distinction between absent fields and explicit values. Android often omits optional fields or deletes them with `FieldValue.delete()`; do not write arbitrary `null` values.
- Document IDs are not generally duplicated as an `id` field. Android's `@DocumentId` maps the Firestore document ID into the Kotlin model.

## 4. Collections and records

### tasks/{taskId}

Primary task record. Android currently creates an auto-generated document ID.

Fields:
- Required core: `userId`, `title`, `notes`, `dateKey`, `durationMinutes`, `category`, `priority`, `completed`, `createdAt`, `updatedAt`.
- Optional scheduling: `startMinute`.
- Workflow: `topPriority`, `status`, `blockedBy`, `actualMinutes`, `eisenhowerQuadrant`.
- Legacy/compatibility fields may exist in older task documents: `recurrence`, `recurrenceEndDateKey`, `recurrenceMode`, `recurrenceInterval`, `recurrenceWeekDays`, `recurrenceMonthlyDay`, `recurrenceMonthlyLastWeekday`, `recurrenceMaxCount`, `recurrenceCompletedCount`, `reminderMinutesBefore`, `reminderOffsetsMinutes`, `tags`, `subtasks`.

Enums:
- `category`: `WORK | PERSONAL | STUDY | HEALTH`.
- `priority`: `HIGH | MEDIUM | LOW`.
- `status`: `ACTIVE | INBOX | SOMEDAY`.
- `eisenhowerQuadrant`: `DO | SCHEDULE | DELEGATE | ELIMINATE`.

Core validation:
- title: 1–140 characters.
- notes: at most 1000 characters (the deployed Android Firestore rules enforce this limit; this takes precedence over older model-level limits).
- durationMinutes: 5–720.
- startMinute: 0–1439 when present.
- actualMinutes: 1–1440 when present.
- blockedBy: bounded list of valid task IDs; preserve existing graph validation and never introduce self-dependencies or cycles.
- completed: boolean.

### taskDetails/{taskId}

Sidecar for advanced recurrence, reminders, and tags. Document ID equals the task ID. It is intentionally separate from the task core to keep Firestore rule evaluation within limits.

Fields: `userId`, `updatedAt`, and optional `recurrence`, `recurrenceEndDateKey`, `recurrenceMode`, `recurrenceInterval`, `recurrenceWeekDays`, `recurrenceMonthlyDay`, `recurrenceMonthlyLastWeekday`, `recurrenceMaxCount`, `recurrenceCompletedCount`, `reminderMinutesBefore`, `reminderOffsetsMinutes`, `tags`.

Enums:
- `recurrence`: `NONE | DAILY | WEEKDAYS | WEEKLY | CUSTOM_DAYS | INTERVAL_DAYS | INTERVAL_WEEKS | MONTHLY_DAY | MONTHLY_LAST_WEEKDAY | YEARLY`.
- `recurrenceMode`: `FIXED | AFTER_COMPLETION`.

Important: when reading tasks, merge sidecar values over legacy embedded task fields only when the sidecar field is present. Do not treat a missing sidecar field as an instruction to erase a legacy value.

### taskSubtasks/{taskId}

Sidecar for subtasks; document ID equals task ID.

Fields: `userId`, `subtasks` (array of objects with `id`, `title`, `done`), `updatedAt`.
Android currently limits the list to 15 items and each title to 100 characters. The web client must read and write this sidecar and must not rely solely on the legacy `tasks.subtasks` field.

### taskCompletions/{taskId}_{dateKey}

Per-occurrence completion record for recurring tasks.

Fields: `userId`, `taskId`, `dateKey`, `completed`, `updatedAt`.
Document ID must be exactly `{taskId}_{dateKey}`. The web write API requires an explicit `occurrenceDateKey` argument and must never infer the occurrence date from the task's base `dateKey`. The currently rendered task row passes its displayed date explicitly; when the UI adds future recurring occurrences, each row must pass that row's own occurrence date. A recurring task's completion state is determined from this collection for each occurrence; do not overwrite the task's single `completed` flag to represent all dates.

### countdowns/{countdownId}

Fields: `userId`, `title`, `targetDateKey`, `category`, `colorKey`, `createdAt`, `updatedAt`.
- title: 1–80 characters.
- category: `WORK | PERSONAL | STUDY | HEALTH`.
- colorKey: `EMERALD | AMBER | COBALT | VIOLET | CORAL`.
- Android uses an auto-generated document ID.

### habits/{habitId}

Fields: `userId`, `title`, `iconKey`, `colorKey`, `targetPerWeek`, `archived`, optional `cadenceType`, `weekDays`, `note`, plus `createdAt`, `updatedAt`.
- title: 1–80 characters.
- iconKey: `WATER | BOOK | RUN | MEDITATE | CODE | SLEEP | JOURNAL | SPARK`.
- colorKey: `EMERALD | AMBER | COBALT | VIOLET | CORAL`.
- targetPerWeek: 1–7.
- cadenceType: `DAILY | WEEKDAYS | TIMES_PER_WEEK`.
- weekDays: integer indices 0–6, interpreted by the Android Persian-weekday helper.
- note: at most 300 characters.
- Android uses an auto-generated document ID.

### habitLogs/{habitId}_{dateKey}

Fields: `userId`, `habitId`, `dateKey`, `completed`, `updatedAt`.
Document ID must be exactly `{habitId}_{dateKey}`.

### focusSessions/{sessionId}

Fields: `userId`, `durationMinutes`, `mode`, optional `linkedTaskId`, `linkedTaskTitle`, `dateKey`, `completedAt`.
- durationMinutes: 1–180.
- mode: `FOCUS | SHORT_BREAK | LONG_BREAK`.
- linkedTaskId: at most 128 characters; linkedTaskTitle: at most 140 characters.
- Android creates auto-ID records. Current Firestore rules deny updates; model these as append-only records unless a separately reviewed rules change is approved.

### journalEntries/{dateKey}

One entry per date. Document ID must equal `dateKey`.

Fields: `userId`, `dateKey`, `moodLevel`, `note`, `gratitude`, `updatedAt`.
- moodLevel: 1–5.
- note: at most 4000 characters.
- gratitude: at most 500 characters.

### reviews/{reviewType}_{dateKey}

Fields: `userId`, `reviewType`, `dateKey`, `completedTasksCount`, `focusMinutes`, `habitsDoneCount`, `winsNote`, `freeNote`, optional `topNextWeekIds`, `updatedAt`.
- reviewType: `DAILY_CLOSE | WEEKLY`.
- Document ID must be exactly `{reviewType}_{dateKey}`.
- Counts must be non-negative integers.
- winsNote: at most 1000 characters; freeNote: at most 2000 characters.
- topNextWeekIds is limited to 3 valid task IDs.

### settings/preferences

Single settings document; document ID is the literal `preferences`. Settings collection listing is denied by the current rules, so read the document directly.

Fields:
- Identity: `userId`.
- Appearance: `themeMode` (`LIGHT | DARK | SYSTEM`), `designStyle` (`MINIMAL | SAGE | SLATE | JOURNAL`), `colorThemePalette` (`ALABASTER | SLATE | SAGE | SAND | INDIGO | ROSE`), `calendarDisplayMode` (`DUAL | JALALI_ONLY | GREGORIAN_ONLY`), `widgetThemeMode` (`FOLLOW_APP | LIGHT | DARK`).
- Focus: `focusMinutes` (5–120), `shortBreakMinutes` (1–30), `longBreakMinutes` (5–60).
- Behavior: `autoRollover`, `journalLockEnabled`, `workDaysMode` (`SAT_TO_THU | SAT_TO_WED`), `habitGraceDayEnabled`.
- Text scales: `todayTextScalePercent`, `inboxTextScalePercent`, `matrixTextScalePercent`, `habitsTextScalePercent`, `focusTextScalePercent`, `journalTextScalePercent`, `statsTextScalePercent` (each 85–130).
- Labels: `customLabels` map, validated by the existing rules.
- Backup metadata: optional `lastDriveBackupAt` string (at most 64 characters).
- Audit: `updatedAt`.

The web client should preserve unknown-but-rule-allowed preference fields when updating settings. Prefer targeted field updates over replacing the entire document.

## 5. Security and write semantics

- The deployed rules are owner-scoped: a signed-in user may access only `users/{request.auth.uid}/...`.
- Include `userId: auth.currentUser.uid` in every created record. Never accept a client-supplied UID as authority.
- Use the existing collection paths and exact field names. Do not create a parallel `webUsers`, `profiles`, or alternate task schema.
- Preserve immutable fields on updates: owner IDs and creation timestamps are not client-editable.
- Use narrow updates that touch only intended fields and `updatedAt`; full-document replacement can drop fields introduced by Android or future versions.
- Do not change or deploy Firestore rules as part of web-client implementation without separate explicit approval.
- Do not run a migration or bulk rewrite as part of initial web sync.

## 6. Web implementation gates

Before implementing data access:
1. Initialize Firestore with the exact named database ID above.
2. Confirm Google authentication in the web app returns the same Firebase UID as Android for the same account.
3. Add typed web models and runtime validation for the records actually being implemented.
4. Implement read-only listeners first and verify the user's existing Android data is visible without writes.
5. Add writes one collection at a time, beginning with a reversible test record and verifying Android sees it.
6. Test sidecar merging, recurring completion IDs, date-key handling, and partial preference updates.
7. Test access denial for a different UID and verify no cross-user reads or writes are possible.

## 7. Known limitations and items requiring separate decisions

- The current web PR implements authentication only; it does not yet initialize Firestore or synchronize data.
- The current Android app includes additional local-only state and features that are not necessarily represented in these Firestore collections (for example, timer runtime state, widget presentation state, and local notification scheduling). They should not be assumed to sync.
- Offline conflict resolution, multi-device concurrent edits, and deletion propagation need explicit behavior before broad write access is enabled.
- Google sign-in success alone does not prove that the correct named Firestore database is being used or that rules permit the intended operations.
- This contract is derived from the Android models, repository, and current rules. It is a compatibility guide, not a replacement for the deployed rules or emulator tests.
