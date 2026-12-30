# MyDay Web — Release Readiness Checklist

This checklist is the release gate for the current Android-compatible web workspace. Completing CI is necessary but does not replace real-browser, real-device or cross-client verification.

## Automated checks

- [x] GitHub Actions unit tests pass (44 tests on the reviewed PR head).
- [x] TypeScript check and production build pass.
- [x] Dependency audit reports zero vulnerabilities.
- [x] Firebase Hosting Preview deployment succeeds.
- [x] Production bundle output is reviewed after vendor chunk splitting; the entry chunk is reduced to about 86 KB raw (about 24 KB gzip). Firebase remains a sizeable separate chunk, so total initial transfer is not claimed to have decreased.

## Task and recurrence regression

- [x] Create, edit, complete, reopen and delete a non-recurring task.
- [x] Test supported recurrence patterns, including daily, workday, weekly, custom weekday, interval-day, interval-week, monthly, last-weekday-of-month and yearly recurrence.
- [x] Test fixed-date recurrence end-date and occurrence-count boundaries.
- [x] Test after-completion recurrence count and next-date calculation.
- [x] Test completion history for multiple occurrences and invalid date keys.
- [x] Verify subtasks, dependencies, tags, priority, category and status persist after reload.

## Offline and synchronization verification

The owner manually confirmed the Preview offline/online and synchronization tests passed, including Android/Web data consistency.

- [x] Install/open the PWA once online, then switch the device to airplane mode.
- [x] Reload and verify the app shell and previously cached task data are available.
- [x] Create and edit a task offline; verify the UI labels the data as local/pending rather than cloud-synced.
- [x] Complete and reopen recurring and non-recurring tasks offline.
- [x] Restore connectivity and verify all queued changes reach Firestore.
- [x] Verify the same changes appear on Android and in a second browser tab/device.
- [x] Confirm the sync indicator changes to cloud-synced only after server-backed snapshots arrive.
- [x] Confirm task deletion and bulk deletion are blocked while offline.
- [x] Repeat with two browser tabs open and verify no duplicate or lost task state.

## Calendar and responsive UI

- [x] Check month, week and day views on phone and desktop.
- [x] Confirm Friday and configured weekly rest days are visually distinct from official holidays.
- [x] Confirm holiday labels remain readable in the tested design themes and dark mode.
- [x] Verify today, selected date and task markers remain distinguishable when states overlap.
- [x] Check mobile, tablet and desktop layouts.
- [x] Check keyboard focus, screen-reader labels and reduced-motion behavior.

## Security and production safeguards

- [x] Confirm Google sign-in and the shared Android/Web UID remain unchanged.
- [x] Confirm the named Firestore database ID and collection/document paths remain unchanged.
- [x] Confirm this PR does not modify Firestore rules.
- [x] Confirm no service-account credentials or private secrets are committed in the reviewed changes.
- [x] Confirm private Firestore responses are not added to the service-worker cache.
- [ ] Verify the production Firebase Hosting target and domain immediately before production deployment.

## Release procedure

1. Merge the reviewed PR chain only after explicit owner approval.
2. Run the full CI suite against the resulting main commit.
3. Deploy to production only after confirming the production Firebase Hosting target and domain.
4. Create the approved version tag and GitHub Release only with separate explicit approval; attach the exact production build artifact.
5. Keep the prior release available for rollback and record the deployed commit SHA.

## Remaining release gate

- Production target/domain verification and production deployment remain outstanding.
- Tag creation and GitHub Release are not included in this merge authorization.
