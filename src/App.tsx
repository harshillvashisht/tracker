import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { formatLocalDate, TASKS, type TaskName } from "./score";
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
  const [ticks, setTicks] = useState<TaskName[]>([]);
  const [ticksLoading, setTicksLoading] = useState(false);
  const [savingTask, setSavingTask] = useState<TaskName | null>(null);
  const [today] = useState(() => formatLocalDate(new Date()));
  const [error, setError] = useState("");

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
      setTicksLoading(false);
      return;
    }

    let active = true;
    setTicksLoading(true);
    setError("");

    void (async () => {
      try {
        const { data, error: queryError } = await supabaseClient
          .from("ticks")
          .select("task")
          .eq("day", today);
        if (!active) return;
        if (queryError) {
          setError(`Could not load today's ticks: ${queryError.message}`);
        } else {
          setTicks((data ?? []).map((row) => row.task).filter(isTaskName));
        }
      } catch (queryError: unknown) {
        if (active) {
          setError(`Could not load today's ticks: ${errorMessage(queryError)}`);
        }
      } finally {
        if (active) setTicksLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [session, today]);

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
    if (!supabaseClient) return;

    setSavingTask(task);
    setError("");
    try {
      const result = checked
        ? await supabaseClient.from("ticks").insert({ day: today, task })
        : await supabaseClient
            .from("ticks")
            .delete()
            .eq("day", today)
            .eq("task", task);

      if (result.error) {
        setError(
          `Could not ${checked ? "save" : "remove"} ${TASK_LABELS[task]}: ${result.error.message}`,
        );
      } else {
        setTicks((current) =>
          checked
            ? current.includes(task)
              ? current
              : [...current, task]
            : current.filter((savedTask) => savedTask !== task),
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

  return (
    <main>
      <h1>Ticks for {today}</h1>
      <p>Signed in as {session.user.email}</p>
      <button type="button" onClick={() => void signOut()}>Sign out</button>
      {ticksLoading ? (
        <p>Loading ticks…</p>
      ) : (
        <ul>
          {TASKS.map(({ name }) => (
            <li key={name}>
              <label>
                <input
                  type="checkbox"
                  checked={ticks.includes(name)}
                  disabled={savingTask !== null}
                  onChange={(event) => {
                    void changeTick(name, event.currentTarget.checked);
                  }}
                />
                {TASK_LABELS[name]}
              </label>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
