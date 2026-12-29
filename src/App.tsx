import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  addDays,
  countTaskDays,
  formatLocalDate,
  getPreviousWorkingDay,
  getWeekEnd,
  getWeekStart,
  parseLocalDate,
  scoreWeek,
  TASKS,
  type TaskName,
  type Tick,
} from "./score";
import { supabaseClient } from "./supabase";

const TASK_LABELS: Record<TaskName, string> = {
  dsa: "DSA",
  project: "Project",
  gym: "Gym",
  diet: "Diet",
  system_reading: "System reading",
  general_reading: "General reading",
};

function isTaskName(value: string): value is TaskName {
  return TASKS.some((task) => task.name === value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [examWeekStarts, setExamWeekStarts] = useState<string[]>([]);
  const [ticksLoading, setTicksLoading] = useState(false);
  const [dataLoadFailed, setDataLoadFailed] = useState(false);
  const [savingTask, setSavingTask] = useState<TaskName | null>(null);
  const [savingExamWeek, setSavingExamWeek] = useState(false);
  const [editingPreviousDay, setEditingPreviousDay] = useState(false);
  const [today] = useState(() => formatLocalDate(new Date()));
  const [error, setError] = useState("");

  const currentWeekStart = getWeekStart(today);
  const previousWorkingDay = getPreviousWorkingDay(today);
  const selectedDay = editingPreviousDay ? previousWorkingDay : today;
  const selectedWeekStart = getWeekStart(selectedDay);
  const isSunday = parseLocalDate(today).getDay() === 0;
  const examWeek = examWeekStarts.includes(selectedWeekStart);
  const weekTicks = ticks.filter(
    (tick) =>
      tick.day >= selectedWeekStart &&
      tick.day <= getWeekEnd(selectedWeekStart),
  );
  const weekScore = scoreWeek(weekTicks, selectedWeekStart, examWeek);

  useEffect(() => {
    if (!supabaseClient) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setError("");
    });

    void supabaseClient.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setError(`Could not restore your session: ${sessionError.message}`);
        } else {
          setSession(data.session);
        }
      })
      .catch((sessionError: unknown) => {
        if (active) {
          setError(`Could not restore your session: ${errorMessage(sessionError)}`);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabaseClient || !session) {
      setTicks([]);
      setExamWeekStarts([]);
      setTicksLoading(false);
      setDataLoadFailed(false);
      return;
    }

    let active = true;
    const firstLoadedDay = addDays(currentWeekStart, -7);
    const lastLoadedDay = getWeekEnd(currentWeekStart);
    setTicks([]);
    setExamWeekStarts([]);
    setTicksLoading(true);
    setDataLoadFailed(false);
    setError("");

    void (async () => {
      try {
        const [tickResult, examWeekResult] = await Promise.all([
          supabaseClient
            .from("ticks")
            .select("day, task")
            .gte("day", firstLoadedDay)
            .lte("day", lastLoadedDay),
          supabaseClient
            .from("exam_weeks")
            .select("week_start")
            .gte("week_start", firstLoadedDay)
            .lte("week_start", currentWeekStart),
        ]);
        if (!active) return;

        const loadErrors: string[] = [];
        if (tickResult.error) {
          loadErrors.push(`Could not load ticks: ${tickResult.error.message}`);
        } else {
          setTicks(
            (tickResult.data ?? []).flatMap((row) =>
              isTaskName(row.task) ? [{ day: row.day, task: row.task }] : [],
            ),
          );
        }
        if (examWeekResult.error) {
          loadErrors.push(
            `Could not load exam weeks: ${examWeekResult.error.message}`,
          );
        } else {
          setExamWeekStarts(
            (examWeekResult.data ?? []).map((row) => row.week_start),
          );
        }
        if (loadErrors.length > 0) {
          setDataLoadFailed(true);
          setError(loadErrors.join(" "));
        }
      } catch (loadError: unknown) {
        if (active) {
          setDataLoadFailed(true);
          setError(`Could not load Today data: ${errorMessage(loadError)}`);
        }
      } finally {
        if (active) setTicksLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [session, currentWeekStart]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabaseClient) return;

    setError("");
    try {
      const { error: signInError } =
        await supabaseClient.auth.signInWithPassword({ email, password });
      if (signInError) setError(`Could not sign in: ${signInError.message}`);
    } catch (signInError: unknown) {
      setError(`Could not sign in: ${errorMessage(signInError)}`);
    }
  }

  async function changeTick(task: TaskName, checked: boolean) {
    if (
      !supabaseClient ||
      isSunday ||
      (examWeek && task !== "dsa")
    ) {
      return;
    }

    setSavingTask(task);
    setError("");
    try {
      const result = checked
        ? await supabaseClient
            .from("ticks")
            .insert({ day: selectedDay, task })
        : await supabaseClient
            .from("ticks")
            .delete()
            .eq("day", selectedDay)
            .eq("task", task);

      if (result.error) {
        setError(
          `Could not ${checked ? "save" : "remove"} ${TASK_LABELS[task]}: ${result.error.message}`,
        );
      } else {
        setTicks((current) =>
          checked
            ? current.some(
                (tick) => tick.day === selectedDay && tick.task === task,
              )
              ? current
              : [...current, { day: selectedDay, task }]
            : current.filter(
                (tick) => !(tick.day === selectedDay && tick.task === task),
              ),
        );
      }
    } catch (tickError: unknown) {
      setError(
        `Could not ${checked ? "save" : "remove"} ${TASK_LABELS[task]}: ${errorMessage(tickError)}`,
      );
    } finally {
      setSavingTask(null);
    }
  }

  async function changeExamWeek(checked: boolean) {
    if (!supabaseClient) return;

    const confirmation = checked
      ? `Mark the week starting ${selectedWeekStart} as an exam week? Only DSA will count toward its score.`
      : `Turn off exam week for the week starting ${selectedWeekStart}?`;
    if (!window.confirm(confirmation)) return;

    setSavingExamWeek(true);
    setError("");
    try {
      const result = checked
        ? await supabaseClient
            .from("exam_weeks")
            .insert({ week_start: selectedWeekStart })
        : await supabaseClient
            .from("exam_weeks")
            .delete()
            .eq("week_start", selectedWeekStart);

      if (result.error) {
        setError(
          `Could not ${checked ? "mark" : "unmark"} exam week: ${result.error.message}`,
        );
      } else {
        setExamWeekStarts((current) =>
          checked
            ? current.includes(selectedWeekStart)
              ? current
              : [...current, selectedWeekStart]
            : current.filter((weekStart) => weekStart !== selectedWeekStart),
        );
      }
    } catch (examError: unknown) {
      setError(
        `Could not ${checked ? "mark" : "unmark"} exam week: ${errorMessage(examError)}`,
      );
    } finally {
      setSavingExamWeek(false);
    }
  }

  async function signOut() {
    if (!supabaseClient) return;

    try {
      const { error: signOutError } = await supabaseClient.auth.signOut();
      if (signOutError) setError(`Could not sign out: ${signOutError.message}`);
    } catch (signOutError: unknown) {
      setError(`Could not sign out: ${errorMessage(signOutError)}`);
    }
  }

  if (!supabaseClient) {
    return (
      <main>
        <h1>Habit tracker test</h1>
        <p>Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local, then restart the dev server.</p>
      </main>
    );
  }

  if (authLoading) {
    return <main><p>Loading session…</p></main>;
  }

  if (!session) {
    return (
      <main>
        <h1>Habit tracker test</h1>
        <form onSubmit={signIn}>
          <p>
            <label>
              Email
              <br />
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
          </p>
          <p>
            <label>
              Password
              <br />
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
          </p>
          <button type="submit">Sign in</button>
        </form>
        {error && <p role="alert">{error}</p>}
      </main>
    );
  }

  const selectedWeekIsCurrent = selectedWeekStart === currentWeekStart;
  const weekTitle = isSunday
    ? "Just-finished week's score"
    : selectedWeekIsCurrent
      ? "This week's score"
      : "Previous week's score";
  const examWeekMessage = isSunday
    ? "Only DSA counts toward the just-finished week's score."
    : selectedWeekIsCurrent
      ? "Only DSA counts toward this week's score."
      : "Only DSA counts toward last week's score.";

  return (
    <main>
      <h1>Today</h1>
      <p>Signed in as {session.user.email}</p>
      <button type="button" onClick={() => void signOut()}>Sign out</button>

      {ticksLoading ? (
        <p>Loading this week's data…</p>
      ) : dataLoadFailed ? null : (
        <>
          <h2>{weekTitle}</h2>
          <p>
            <strong>{weekScore}</strong> / 100
            {!isSunday && selectedWeekIsCurrent && " — in progress"}
          </p>
          <p>
            <label>
              <input
                type="checkbox"
                checked={examWeek}
                disabled={savingExamWeek || savingTask !== null}
                onChange={(event) => {
                  void changeExamWeek(event.currentTarget.checked);
                }}
              />
              Exam week
            </label>
          </p>
          {examWeek && <p>{examWeekMessage} Other tasks are paused.</p>}

          {isSunday ? (
            <p>Rest day. No ticking today.</p>
          ) : (
            <>
              <p>
                <label>
                  <input
                    type="checkbox"
                    checked={editingPreviousDay}
                    disabled={savingTask !== null || savingExamWeek}
                    onChange={(event) =>
                      setEditingPreviousDay(event.currentTarget.checked)
                    }
                  />
                  Edit previous working day ({previousWorkingDay})
                </label>
              </p>
              <h3>Tasks for {selectedDay}</h3>
              <ul>
                {TASKS.map(({ name, target }) => {
                  const done = countTaskDays(weekTicks, selectedWeekStart, name);
                  const paused = examWeek && name !== "dsa";
                  const checked = ticks.some(
                    (tick) => tick.day === selectedDay && tick.task === name,
                  );

                  return (
                    <li key={name}>
                      <label>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={
                            paused ||
                            savingTask !== null ||
                            savingExamWeek
                          }
                          onChange={(event) => {
                            void changeTick(name, event.currentTarget.checked);
                          }}
                        />
                        {TASK_LABELS[name]} {done}/{target}
                        {paused && " (paused)"}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
