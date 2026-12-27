# MyDay Web — Visual Design System

## Product direction

A Persian-first, RTL productivity workspace that feels like a calm planning tool rather than an administration dashboard. The visual language uses a restrained sage palette, warm neutral surfaces, clear typographic hierarchy and compact but breathable task rows.

The implementation borrows the strongest interaction ideas from the earlier TaskMGR and TaskManagerBot projects without importing their incompatible backend architectures.

## Design principles

- Persian and RTL are first-class: navigation, form fields, metadata, calendar and responsive transitions are designed right-to-left.
- Desktop uses a persistent right sidebar and a focused content canvas; tablet reduces the sidebar; mobile uses a compact header and bottom navigation.
- Vazirmatn is bundled locally so the interface does not depend on Google Fonts availability.
- Light and dark themes share semantic tokens; controls retain visible focus and minimum touch targets.
- Task cards prioritize title, completion, date, priority, recurrence, dependency state and subtask progress.
- Empty, loading, error, disabled and completed states are designed explicitly.
- The Jalali calendar is presentation-only and maps each displayed date to the Gregorian date key already used by Firestore.

## Tokens

| Token | Light | Dark |
| --- | --- | --- |
| Canvas | #F5F7F3 | #111713 |
| Surface | #FFFFFF | #19211C |
| Elevated surface | #FBFCFA | #202A23 |
| Border | #E4EAE3 | #2D3A31 |
| Primary text | #26342B | #E8EFE9 |
| Secondary text | #728076 | #A5B2A8 |
| Sage accent | #5D7D68 | #91B39A |
| Accent tint | #EAF1EB | #293B30 |
| Warning | #A8793E | #D5A76A |
| Danger | #B45D52 | #E18A7D |

## Layout

- Desktop: 248px sidebar, 68px top bar, 1320px maximum content width.
- Tablet: narrower sidebar and reduced card columns.
- Mobile: no fixed sidebar; four-item bottom navigation with safe-area padding.
- Main views: Today / task lists, Jalali calendar and data-derived insights.
- Task editor: scrollable modal on desktop and bottom sheet on narrow screens.

## Reused concepts from earlier repositories

- TaskMGR: Jalali month grid, responsive workspace navigation, theme toggle, compact task metadata, reminders and meeting-aware task forms as future-compatible ideas.
- TaskManagerBot: Persian natural-language task capture, voice transcription, task confirmation, calendar export and productivity reporting as future roadmap candidates.
- Not copied: SQLite/Express backend, custom Telegram OTP authentication, separate user/workspace database, bot token storage or server-side scheduler. MyDay Web continues to use the existing Google authentication and shared Firestore contract.

## Data and scope safeguards

- No Firestore collection names, document paths, rules or Android data fields are changed by this visual redesign.
- Google sign-in and the shared Android/Web UID remain unchanged.
- The Jalali calendar converts only for display and selection; persisted dateKey values remain Gregorian YYYY-MM-DD.
- Team workspaces, meetings, bot integrations, voice transcription, push scheduling and natural-language parsing require separate product and data-contract work before implementation.
