# Habit tracker: what to build

## Goal
A personal tracker for one user, used daily on phone and laptop. Ticking today takes under 10 seconds.

## Stack
Vite, React, TypeScript, supabase-js, Vitest, deployed on Vercel. No custom server.

## Data (Supabase, row level security on every table: auth.uid() = user_id)
- ticks(user_id uuid default auth.uid(), day date, task text, primary key(user_id, day, task))
- exam_weeks(user_id uuid default auth.uid(), week_start date, primary key(user_id, week_start))
- month_notes(user_id uuid default auth.uid(), month date, note text, primary key(user_id, month))
Store ticks, exam weeks and notes only. Never store scores.

## Tasks (weight, target days per week)
dsa 35/6, project 25/5, gym 15/4, diet 10/5, system_reading 10/4, general_reading 5/3

## Scoring
- Week is Monday to Saturday. Sunday is rest: no ticking, never scored, never counted as missed.
- Week score = sum of weight * min(days_done / target, 1), rounded.
- Exam week: only DSA counts; score = min(dsa_days / 3, 1) * 100.
- Grades: 80+ great, 60-79 good, 40-59 shaky, below 40 reset.
- A week belongs to the month that contains its Thursday.
- Month score = average of its finished weeks. Year score = average of months with a score.
- The current week shows as "in progress" and is not graded or averaged.
- Weeks before the first tick are ignored.

## Screens
1. Login: email and password. The user is created in the Supabase dashboard; public sign-up is off.
2. Today: six checkboxes, this week's score, exam week toggle. The previous working day is editable (on Monday that is Saturday, and last week is rescored). Exam toggle asks for confirmation; in exam week the other five rows are dimmed and marked paused. On Sunday, show a rest day screen with the week's score.
3. Month: each week with score and grade, best and worst week marked, month score, exam weeks tagged, one editable note on why the month went that way. Previous and next month.
3b. Year: all 12 months with score and grade, year score, each month note. Tap a month to open it.
4. Export all data as JSON, and import it back.

## Out of scope
AI features, notifications, social features, custom task editor, offline sync.

## Done when
- A tick on the laptop appears on the phone after refresh.
- Scoring tests pass, including export then import giving identical scores.
- A second account cannot read my rows.

## Layouts
One responsive app, not two codebases.
- Phone: single column, Today, Month and Year as bottom tabs, rows at least 56px high, whole row tappable.
- Laptop (900px and wider): Today on the left, Month or Year (switchable) on the right.

## Decisions
- Exported JSON uses an object with `ticks`, `exam_weeks`, and `month_notes` arrays.
- Import merges records and overwrites matching ticks, exam weeks, and month notes while preserving unmatched existing records.
- Exam week status can be changed for any visible week in Today or Month.
- The Year screen supports previous and next year navigation.
- Months with no finished weeks show `--` and no grade, and are excluded from the year average.
- On Sunday, Today shows the rest-day view while Month and Year navigation remain available.
- Weeks before the first tick are ignored: ignore every Monday-Saturday week whose dates end before the first tick day.
