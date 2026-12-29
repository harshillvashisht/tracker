# Progress
## Done
1. Pure scoring functions and Vitest tests
   - Week, exam-week, grade, month, and year scores
   - Finished weeks include zero-tick weeks after the first tick
   - Sunday includes the just-ended week; Monday-Saturday excludes the current week
   - Covered task caps, month/year boundaries, averages, and JSON score round-trip
## Next
1. Supabase setup: project, schema.sql with row level security, one user, sign-up off
2. Login and saving ticks
3. Deploy to Vercel; check laptop and phone sync, and that a second test user sees none of my ticks
4. Design: compare references, pick an option, update DESIGN.md
5. Today screen
6. Month and Year screens, including month notes
7. Export and import, with a round-trip test
## Decisions
- Week is Monday to Saturday; Sunday is rest.
## Known problems
(none)
