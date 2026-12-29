import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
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

function formatWeekRange(weekStart: string): string {
  const start = parseLocalDate(weekStart);
  const end = parseLocalDate(getWeekEnd(weekStart));
  const startLabel = start.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const endLabel = end.toLocaleDateString(
    "en-US",
    start.getMonth() === end.getMonth()
      ? { day: "numeric" }
      : { month: "short", day: "numeric" },
  );
  return `${startLabel}–${endLabel}`;
}

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [examWeekStarts, setExamWeekStarts] = useState<string[]>([]);
  const [ticksLoading, setTicksLoading] = useState(false);
  const [ticksReady, setTicksReady] = useState(false);
  const [dataLoadFailed, setDataLoadFailed] = useState(false);
  const [savingTask, setSavingTask] = useState<TaskName | null>(null);
  const [savingExamWeek, setSavingExamWeek] = useState(false);
  const [editingPreviousDay, setEditingPreviousDay] = useState(false);
  const [pendingExamWeek, setPendingExamWeek] = useState<boolean | null>(null);
  const [displayedScore, setDisplayedScore] = useState(0);
  const [scoreSegmentsFilled, setScoreSegmentsFilled] = useState(false);
  const [today] = useState(() => formatLocalDate(new Date()));
  const [error, setError] = useState("");
  const examDialogRef = useRef<HTMLDialogElement>(null);
  const displayedScoreRef = useRef(0);
  const hasAnimatedScoreRef = useRef(false);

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
  const selectedDateLabel = parseLocalDate(selectedDay).toLocaleDateString(
    "en-US",
    { weekday: "long", month: "short", day: "numeric" },
  );
  const weekRange = formatWeekRange(selectedWeekStart);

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
      setTicksReady(false);
      setDataLoadFailed(false);
      displayedScoreRef.current = 0;
      hasAnimatedScoreRef.current = false;
      setDisplayedScore(0);
      setScoreSegmentsFilled(false);
      return;
    }

    let active = true;
    const firstLoadedDay = addDays(currentWeekStart, -7);
    const lastLoadedDay = getWeekEnd(currentWeekStart);
    setTicks([]);
    setExamWeekStarts([]);
    setTicksLoading(true);
    setTicksReady(false);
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
        if (active) {
          setTicksLoading(false);
          setTicksReady(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [session, currentWeekStart]);

  useEffect(() => {
    const dialog = examDialogRef.current;
    if (!dialog) return;

    if (pendingExamWeek === null) {
      if (dialog.open) dialog.close();
    } else if (!dialog.open) {
      dialog.showModal();
    }
  }, [pendingExamWeek]);

  useEffect(() => {
    if (!session || !ticksReady || dataLoadFailed) return;

    const hasPreviousScore = hasAnimatedScoreRef.current;
    const from = hasPreviousScore ? displayedScoreRef.current : 0;
    const duration = hasPreviousScore ? 220 : 440;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      displayedScoreRef.current = weekScore;
      setDisplayedScore(weekScore);
      hasAnimatedScoreRef.current = true;
      return;
    }

    const startedAt = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        displayedScoreRef.current = weekScore;
        hasAnimatedScoreRef.current = true;
        setDisplayedScore(weekScore);
        return;
      }

      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      const nextScore = Math.round(from + (weekScore - from) * eased);
      displayedScoreRef.current = nextScore;
      hasAnimatedScoreRef.current = true;
      setDisplayedScore(nextScore);

      if (progress < 1) {
        frame = requestAnimationFrame(animate);
      } else {
        displayedScoreRef.current = weekScore;
        setDisplayedScore(weekScore);
      }
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [dataLoadFailed, session, ticksReady, weekScore]);

  useEffect(() => {
    if (!session || ticksLoading || dataLoadFailed) {
      setScoreSegmentsFilled(false);
      return;
    }

    setScoreSegmentsFilled(false);
    const frame = requestAnimationFrame(() => setScoreSegmentsFilled(true));
    return () => cancelAnimationFrame(frame);
  }, [dataLoadFailed, session, ticksLoading, weekScore]);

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
      <main className="app-shell">
        <header className="masthead">
          <a className="brand" href="/" aria-label="Steady home">
            <span className="brand-mark" aria-hidden="true" />
            <span>steady</span>
          </a>
        </header>
        <section className="auth-panel">
          <h1>Connect your tracker</h1>
          <p>Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local, then restart the dev server.</p>
        </section>
      </main>
    );
  }

  if (authLoading) {
    return (
      <main className="app-shell">
        <header className="masthead">
          <a className="brand" href="/" aria-label="Steady home">
            <span className="brand-mark" aria-hidden="true" />
            <span>steady</span>
          </a>
        </header>
        <p className="loading-message">Loading your tracker…</p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="app-shell">
        <header className="masthead">
          <a className="brand" href="/" aria-label="Steady home">
            <span className="brand-mark" aria-hidden="true" />
            <span>steady</span>
          </a>
        </header>
        <section className="auth-panel">
          <h1>Welcome back</h1>
          <p className="auth-intro">Sign in to see your progress for the week.</p>
          <form className="auth-form" onSubmit={signIn}>
            <label>
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label>
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <button type="submit">Sign in</button>
          </form>
          {error && <p className="error-message" role="alert">{error}</p>}
        </section>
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
    <main className="app-shell">
      <header className="masthead">
        <a className="brand" href="/" aria-label="Steady home">
          <span className="brand-mark" aria-hidden="true" />
          <span>steady</span>
        </a>
        <div className="account-controls">
          <span className="user-email">{session.user.email}</span>
          <button className="text-button" type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>

      <section className="today-panel" aria-labelledby="today-title">
        <div className="section-heading">
          <div>
            <h1 id="today-title" className="date-heading" key={selectedDay}>
              {selectedDateLabel}
            </h1>
            <p className="day-context">
              {editingPreviousDay ? "Previous working day" : isSunday ? "A day to rest" : "Today"}
            </p>
          </div>
          <div className="today-controls">
            {!isSunday && (
              <div
                className={`day-switch${editingPreviousDay ? " previous-selected" : ""}`}
                role="group"
                aria-label="Choose a day to edit"
              >
                <button
                  type="button"
                  aria-pressed={!editingPreviousDay}
                  disabled={savingTask !== null || savingExamWeek}
                  onClick={() => setEditingPreviousDay(false)}
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-pressed={editingPreviousDay}
                  disabled={savingTask !== null || savingExamWeek}
                  onClick={() => setEditingPreviousDay(true)}
                >
                  Previous day
                </button>
                <span className="day-switch-indicator" aria-hidden="true" />
              </div>
            )}
            <label className={`exam-toggle${examWeek ? " active" : ""}`}>
              <input
                type="checkbox"
                checked={examWeek}
                disabled={savingExamWeek || savingTask !== null}
                onChange={(event) => {
                  setPendingExamWeek(event.currentTarget.checked);
                }}
              />
              <span className="switch-track" aria-hidden="true"><i /></span>
              <span>Exam week</span>
            </label>
          </div>
        </div>

        {ticksLoading ? (
          <p className="loading-message">Loading this week’s data…</p>
        ) : dataLoadFailed ? null : (
          <>
            <div className="score-row">
              <strong
                className="score-number"
                key={`${selectedWeekStart}-${weekScore}`}
              >
                {displayedScore}
              </strong>
              <span className="score-copy">
                <strong>{weekTitle}</strong>
                <span>{isSunday ? "Finished" : selectedWeekIsCurrent ? "In progress" : "Finished"}</span>
                <span>{weekRange}</span>
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={weekTitle}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={weekScore}
              className={`score-segments${scoreSegmentsFilled ? " is-filled" : ""}`}
            >
              {Array.from({ length: 20 }, (_, index) => {
                const fill = Math.min(Math.max((weekScore - index * 5) / 5, 0), 1);
                return (
                  <span className="score-segment" key={index}>
                    <i
                      style={
                        {
                          "--fill": fill,
                          "--index": index,
                        } as CSSProperties
                      }
                    />
                  </span>
                );
              })}
            </div>
            <div className="score-caption">
              <span><strong>{displayedScore}</strong> points earned</span>
              <span>out of 100</span>
            </div>

            {examWeek && (
              <p className="exam-note">{examWeekMessage} Other tasks are paused.</p>
            )}

            {isSunday ? (
              <div className="rest-panel">
                <span className="rest-indicator" aria-hidden="true" />
                <div>
                  <h2>Rest day</h2>
                  <p>No ticking today. Your finished week scored {weekScore}.</p>
                </div>
              </div>
            ) : (
              <>
                <div className="task-list" aria-label={`Tasks for ${selectedDay}`}>
                  {TASKS.map(({ name, target, weight }) => {
                    const done = countTaskDays(weekTicks, selectedWeekStart, name);
                    const paused = examWeek && name !== "dsa";
                    const checked = ticks.some(
                      (tick) => tick.day === selectedDay && tick.task === name,
                    );

                    return (
                      <label className={`task-row${paused ? " paused" : ""}`} key={name}>
                        <input
                          className="task-check"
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
                          aria-label={`Mark ${TASK_LABELS[name]} ${checked ? "not done" : "done"} for ${selectedDay}`}
                        />
                        <span className="checkmark" aria-hidden="true">
                          <svg viewBox="0 0 16 16"><path d="m3 8 3.2 3.2L13 4.8" /></svg>
                        </span>
                        <span className="task-copy">
                          <span className="task-name">
                            {TASK_LABELS[name]}{paused && <span className="paused-label">Paused</span>}
                          </span>
                          <span className="task-count">{done} of {target} days</span>
                        </span>
                        {!paused && (
                          <span className="task-meta">
                            <span>{examWeek ? "100%" : `${weight}%`}</span>
                            <strong>{done}/{target}</strong>
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
                <div className="rest-row">
                  <span>Sunday</span>
                  <strong>Rest day, never missed</strong>
                </div>
              </>
            )}
          </>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>
      <dialog
        ref={examDialogRef}
        className="exam-dialog"
        aria-labelledby="exam-dialog-title"
        aria-describedby="exam-dialog-copy"
        onCancel={(event) => {
          event.preventDefault();
          setPendingExamWeek(null);
        }}
        onClose={() => setPendingExamWeek(null)}
      >
        <h2 id="exam-dialog-title">
          {pendingExamWeek ? "Start an exam week?" : "End exam week?"}
        </h2>
        <p id="exam-dialog-copy">
          {pendingExamWeek
            ? "Only DSA will count toward the score. The other five tasks will be paused."
            : "The week will return to its regular scoring, and all six tasks will count again."}
        </p>
        <div className="dialog-actions">
          <button type="button" onClick={() => setPendingExamWeek(null)}>
            Cancel
          </button>
          <button
            className="dialog-confirm"
            type="button"
            onClick={() => {
              const nextExamWeek = pendingExamWeek;
              setPendingExamWeek(null);
              if (nextExamWeek !== null) void changeExamWeek(nextExamWeek);
            }}
          >
            Confirm
          </button>
        </div>
      </dialog>
    </main>
  );
}
