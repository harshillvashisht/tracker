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
## Next
1. Deploy to Vercel; check laptop and phone sync, and that a second test user sees none of my ticks
2. Design: compare references, pick an option, update DESIGN.md
3. Month and Year screens, including month notes
4. Export and import, with a round-trip test
## Decisions
- Week is Monday to Saturday; Sunday is rest.
## Known problems
(none)
