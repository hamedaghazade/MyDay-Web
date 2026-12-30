# MyDay Web — Release Readiness Checklist

This checklist is the release gate for the current Android-compatible web workspace. Completing CI is necessary but does not replace real-browser, real-device or cross-client verification.

## Automated checks

- [ ] GitHub Actions unit tests pass.
- [ ] TypeScript check and production build pass.
- [ ] Dependency audit has no unresolved high/critical vulnerabilities; any remaining moderate findings are reviewed.
- [ ] Firebase Hosting Preview deployment succeeds.
- [ ] Production bundle output is reviewed after vendor chunk splitting; no unexpected large entry chunk or duplicated Firebase SDK is present.

## Task and recurrence regression

- [ ] Create, edit, complete, reopen and delete a non-recurring task.
- [ ] Test daily, workday, weekly, custom weekday, interval-day, interval-week, monthly, last-weekday-of-month and yearly recurrence.
- [ ] Test fixed-date recurrence end-date and occurrence-count boundaries.
- [ ] Test after-completion recurrence count and next-date calculation.
- [ ] Test completion history for multiple occurrences and invalid date keys.
- [ ] Verify subtasks, dependencies, tags, priority, category and status persist after reload.

## Offline and synchronization verification

Use a browser profile that has already signed in and loaded the user's task data while online.

- [ ] Install/open the PWA once online, then switch the device to airplane mode.
- [ ] Reload and verify the app shell and previously cached task data are available.
- [ ] Create and edit a task offline; verify the UI labels the data as local/pending rather than cloud-synced.
- [ ] Complete and reopen recurring and non-recurring tasks offline.
- [ ] Restore connectivity and verify all queued changes reach Firestore.
- [ ] Verify the same changes appear on Android and in a second browser tab/device.
- [ ] Confirm the sync indicator changes to cloud-synced only after server-backed snapshots arrive.
- [ ] Confirm task deletion and bulk deletion are blocked while offline.
- [ ] Repeat with two browser tabs open and verify no duplicate or lost task state.

## Calendar and responsive UI

- [ ] Check month, week and day views on a phone and desktop.
- [ ] Confirm Friday and configured weekly rest days are visually distinct from official holidays.
- [ ] Confirm holiday labels remain readable in all five design themes and dark mode.
- [ ] Verify today, selected date and task markers remain distinguishable when states overlap.
- [ ] Check narrow screens (320–390px), tablet and desktop layouts.
- [ ] Check keyboard focus, screen-reader labels and reduced-motion behavior.

## Security and production safeguards

- [ ] Confirm Google sign-in and the shared Android/Web UID remain unchanged.
- [ ] Confirm the named Firestore database ID and collection/document paths remain unchanged.
- [ ] Review Firestore rules separately; this PR must not modify rules.
- [ ] Verify no service-account credentials or private secrets are committed.
- [ ] Confirm private Firestore responses are not added to the service-worker cache.
- [ ] Verify the production Firebase Hosting target and domain before deployment.

## Release procedure

1. Merge the reviewed PR chain only after explicit owner approval.
2. Run the full CI suite against the resulting main commit.
3. Deploy to production only after the real-device checklist is complete.
4. Create the approved version tag and GitHub Release; attach the exact production build artifact.
5. Keep the prior release available for rollback and record the deployed commit SHA.

## Current release blockers

- Real-device offline/online synchronization has not yet been verified by automation or by this change.
- Browser preview and CI cannot verify Android cross-client behavior.
- Production release, tag creation and PR merge remain owner-controlled actions.
