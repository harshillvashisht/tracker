# Progress
## Done
1. Pure scoring functions and Vitest tests
   - Week, exam-week, grade, month, and year scores
   - Finished weeks include zero-tick weeks after the first tick
   - Sunday includes the just-ended week; Monday-Saturday excludes the current week
   - Covered task caps, month/year boundaries, averages, and JSON score round-trip
2. Supabase schema
   - Created ticks, exam_weeks, and month_notes with row level security
3. Login and saving ticks
   - Email/password login for the dashboard-created user
   - Today tick loading, saving, and removing through the authenticated Supabase client
   - Local Supabase URL and anon key in ignored `.env.local`
## Next
1. Supabase setup: create project, apply schema.sql, create one user, turn public sign-up off
2. Deploy to Vercel; check laptop and phone sync, and that a second test user sees none of my ticks
3. Design: compare references, pick an option, update DESIGN.md
4. Today screen
5. Month and Year screens, including month notes
6. Export and import, with a round-trip test
## Decisions
- Week is Monday to Saturday; Sunday is rest.
## Known problems
(none)
