# Progress
## Done
1. Pure scoring functions and Vitest tests
   - Week, exam-week, grade, month, and year scores
   - Finished weeks include zero-tick weeks after the first tick
   - Sunday includes the just-ended week; Monday-Saturday excludes the current week
   - Covered task caps, month/year boundaries, averages, and JSON score round-trip
2. Supabase setup (user-confirmed)
   - Project created, schema applied, one dashboard user created, and public sign-up disabled
   - ticks, exam_weeks, and month_notes have row level security
3. Login and saving ticks
   - Email/password login for the dashboard-created user
   - Today tick loading, saving, and removing through the authenticated Supabase client
   - Local Supabase URL and anon key in ignored `.env.local`
4. Today screen
   - Live weekly score and per-task counts
   - Previous working day editing, including Saturday from Monday
   - Confirmed exam-week toggle with paused non-DSA tasks
   - Sunday rest-day view with the finished week's score
   - Optimistic tick and untick updates with background saves, latest-intent ordering, and visible rollback errors; ticks do not trigger a history refetch
   - Restyled with Option C using live tracker data, animated score feedback, and a custom exam confirmation dialog
5. Deployment and cross-user verification
   - Deployed to Vercel
   - Verified laptop/phone sync
   - Verified a second test user cannot read or change my rows
6. Final design direction
   - Selected Option C and recorded its visual tokens and behaviors in DESIGN.md
7. Month screen
   - Responsive Today/Month views with mobile bottom tabs and a side-by-side laptop layout
   - Historical ticks and exam weeks drive the activity calendar and existing weekly/monthly scoring
   - Finished weeks show grades, best/worst markers, and exam tags; current week stays in progress
   - Month navigation and saved month notes use the existing Supabase table
   - Empty months show no score or grade
8. Year screen
   - 12 months show their existing score and grade alongside saved month notes
   - Year score uses the existing scoring function and excludes unscored months
   - Previous/next year navigation and month rows opening the Month view
   - Responsive Today/Month/Year tabs and laptop Month/Year switching
9. Data export
   - Export button downloads all ticks, exam weeks, and month notes as one JSON file
   - Fetches every 1,000-row page from each table before creating the download
10. Cached startup and background sync
   - User-scoped localStorage cache restores ticks, exam weeks, and loaded notes immediately
   - Independent Supabase loads refresh cached values in parallel; tick and exam edits stay disabled until fresh history arrives
   - A small syncing status is shown during refresh, and sign-out clears that user's cache
## Next
(none)
## Design concepts
- Option C is the selected design; Options A and B were reviewed and not selected. See DESIGN.md and `design/option-c.html`.
## Decisions
- Week is Monday to Saturday; Sunday is rest.
## Known problems
(none)
