import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  addDays,
  countTaskDays,
  formatLocalDate,
  getFirstTickDay,
  getMonthScore,
  getPreviousWorkingDay,
  getWeekEnd,
  getWeekMonth,
  getWeekStart,
  getYearScore,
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

type PendingTickSave = {
  day: string;
  task: TaskName;
  persisted: boolean;
  desired: boolean;
  revision: number;
};

type TrackerCache = {
  version: 1;
  ticks: Tick[];
  examWeekStarts: string[];
  monthNotes: Record<string, string>;
};

const TRACKER_CACHE_PREFIX = "steady-tracker-cache-v1:";

function emptyTrackerCache(): TrackerCache {
  return { version: 1, ticks: [], examWeekStarts: [], monthNotes: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readTrackerCache(userId: string): TrackerCache | null {
  const serialized = window.localStorage.getItem(
    `${TRACKER_CACHE_PREFIX}${userId}`,
  );
  if (serialized === null) return null;

  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch (cacheError: unknown) {
    throw new Error(`Saved tracker data is invalid: ${errorMessage(cacheError)}`);
  }

  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !Array.isArray(value.ticks) ||
    !value.ticks.every(
      (tick) =>
        isRecord(tick) &&
        typeof tick.day === "string" &&
        isTaskName(String(tick.task)),
    ) ||
    !Array.isArray(value.examWeekStarts) ||
    !value.examWeekStarts.every((weekStart) => typeof weekStart === "string") ||
    !isRecord(value.monthNotes) ||
    !Object.entries(value.monthNotes).every(
      ([month, note]) => /^\d{4}-\d{2}$/.test(month) && typeof note === "string",
    )
  ) {
    throw new Error("Saved tracker data has an unsupported format.");
  }

  return {
    version: 1,
    ticks: value.ticks as Tick[],
    examWeekStarts: value.examWeekStarts as string[],
    monthNotes: value.monthNotes as Record<string, string>,
  };
}

function writeTrackerCache(userId: string, cache: TrackerCache): void {
  window.localStorage.setItem(
    `${TRACKER_CACHE_PREFIX}${userId}`,
    JSON.stringify(cache),
  );
}

function updateTick(
  ticks: Tick[],
  day: string,
  task: TaskName,
  checked: boolean,
): Tick[] {
  if (checked) {
    return ticks.some((tick) => tick.day === day && tick.task === task)
      ? ticks
      : [...ticks, { day, task }];
  }
  return ticks.filter((tick) => !(tick.day === day && tick.task === task));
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

function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return parseLocalDate(
    `${year}-${String(monthNumber).padStart(2, "0")}-01`,
  ).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function formatGrade(grade: string | null): string {
  return grade ? `${grade[0].toUpperCase()}${grade.slice(1)}` : "--";
}

function shiftMonth(month: string, amount: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(year, monthNumber - 1 + amount, 1, 12);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

async function loadAllPages<T>(
  loadPage: (
    from: number,
    to: number,
  ) => Promise<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const pageSize = 1000;
  const rows: T[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await loadPage(offset, offset + pageSize - 1);
    if (error) throw new Error(error.message);

    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [examWeekStarts, setExamWeekStarts] = useState<string[]>([]);
  const [ticksLoading, setTicksLoading] = useState(true);
  const [ticksReady, setTicksReady] = useState(false);
  const [dataLoadFailed, setDataLoadFailed] = useState(false);
  const [historySnapshotAvailable, setHistorySnapshotAvailable] = useState(false);
  const [historyFresh, setHistoryFresh] = useState(false);
  const [savingTickCount, setSavingTickCount] = useState(0);
  const [savingExamWeek, setSavingExamWeek] = useState(false);
  const [editingPreviousDay, setEditingPreviousDay] = useState(false);
  const [pendingExamWeek, setPendingExamWeek] = useState<boolean | null>(null);
  const [displayedScore, setDisplayedScore] = useState(0);
  const [scoreSegmentsFilled, setScoreSegmentsFilled] = useState(false);
  const [today] = useState(() => formatLocalDate(new Date()));
  const [selectedMonth, setSelectedMonth] = useState(() => today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState(() => Number(today.slice(0, 4)));
  const [rightView, setRightView] = useState<"month" | "year">("month");
  const [mobileView, setMobileView] = useState<"today" | "month" | "year">("today");
  const [monthNote, setMonthNote] = useState("");
  const [savedMonthNote, setSavedMonthNote] = useState("");
  const [monthNoteLoading, setMonthNoteLoading] = useState(false);
  const [monthNoteReady, setMonthNoteReady] = useState(false);
  const [savingMonthNote, setSavingMonthNote] = useState(false);
  const [monthNoteError, setMonthNoteError] = useState("");
  const [yearNotes, setYearNotes] = useState<Record<string, string>>({});
  const [yearNotesLoading, setYearNotesLoading] = useState(false);
  const [yearNotesError, setYearNotesError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [error, setError] = useState("");
  const examDialogRef = useRef<HTMLDialogElement>(null);
  const pendingTickSaves = useRef(new Map<string, PendingTickSave>());
  const trackerCacheRef = useRef<TrackerCache | null>(null);
  const cacheHasHistoryRef = useRef(false);
  const sessionRef = useRef<Session | null>(null);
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
  const isSyncing = ticksLoading || monthNoteLoading || yearNotesLoading;
  const selectedDateLabel = parseLocalDate(selectedDay).toLocaleDateString(
    "en-US",
    { weekday: "long", month: "short", day: "numeric" },
  );
  const weekRange = formatWeekRange(selectedWeekStart);
  const monthResult = getMonthScore(ticks, examWeekStarts, selectedMonth, today);
  const yearResult = getYearScore(ticks, examWeekStarts, selectedYear, today);
  const firstTickDay = getFirstTickDay(ticks);
  const currentWeekBelongsToMonth =
    !isSunday &&
    getWeekMonth(currentWeekStart) === selectedMonth &&
    firstTickDay !== null &&
    getWeekEnd(currentWeekStart) >= firstTickDay;
  const bestWeekScore =
    monthResult.weeks.length > 0
      ? Math.max(...monthResult.weeks.map(({ score }) => score))
      : null;
  const worstWeekScore =
    monthResult.weeks.length > 0
      ? Math.min(...monthResult.weeks.map(({ score }) => score))
      : null;
  const monthStartDate = parseLocalDate(`${selectedMonth}-01`);
  const monthLastDate = formatLocalDate(
    new Date(
      monthStartDate.getFullYear(),
      monthStartDate.getMonth() + 1,
      0,
      12,
    ),
  );
  const calendarStart = getWeekStart(`${selectedMonth}-01`);
  const calendarEnd = addDays(getWeekStart(monthLastDate), 6);
  const calendarDays: string[] = [];
  for (let day = calendarStart; day <= calendarEnd; day = addDays(day, 1)) {
    calendarDays.push(day);
  }
  const activityByDay = new Map<string, Set<TaskName>>();
  for (const tick of ticks) {
    const tasks = activityByDay.get(tick.day) ?? new Set<TaskName>();
    tasks.add(tick.task);
    activityByDay.set(tick.day, tasks);
  }

  function updateTrackerCache(
    userId: string,
    updates: Partial<Omit<TrackerCache, "version">>,
  ) {
    if (updates.ticks !== undefined || updates.examWeekStarts !== undefined) {
      cacheHasHistoryRef.current = true;
    }
    const next = {
      ...(trackerCacheRef.current ?? emptyTrackerCache()),
      ...updates,
      version: 1 as const,
    };
    trackerCacheRef.current = next;
    if (!cacheHasHistoryRef.current) return;
    try {
      writeTrackerCache(userId, next);
    } catch (cacheError: unknown) {
      setError(`Could not save tracker cache: ${errorMessage(cacheError)}`);
    }
  }

  useEffect(() => {
    if (!supabaseClient) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((event, nextSession) => {
      const previousSession = sessionRef.current;
      sessionRef.current = nextSession;
      setSession(nextSession);
      setError("");
      if (event === "SIGNED_OUT" && previousSession) {
        try {
          window.localStorage.removeItem(
            `${TRACKER_CACHE_PREFIX}${previousSession.user.id}`,
          );
          trackerCacheRef.current = null;
          cacheHasHistoryRef.current = false;
        } catch (cacheError: unknown) {
          setError(`Could not clear tracker cache: ${errorMessage(cacheError)}`);
        }
      }
    });

    void supabaseClient.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setError(`Could not restore your session: ${sessionError.message}`);
        } else {
          sessionRef.current = data.session;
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
    if (!session) {
      trackerCacheRef.current = null;
      cacheHasHistoryRef.current = false;
      setTicks([]);
      setExamWeekStarts([]);
      setYearNotes({});
      setMonthNote("");
      setSavedMonthNote("");
      setMonthNoteReady(false);
      setHistorySnapshotAvailable(false);
      setHistoryFresh(false);
      setTicksReady(false);
      setDataLoadFailed(false);
      return;
    }

    setError("");
    let cached: TrackerCache | null = null;
    try {
      cached = readTrackerCache(session.user.id);
    } catch (cacheError: unknown) {
      setError(`Could not read tracker cache: ${errorMessage(cacheError)}`);
    }
    trackerCacheRef.current = cached;
    cacheHasHistoryRef.current = cached !== null;
    setTicks(cached?.ticks ?? []);
    setExamWeekStarts(cached?.examWeekStarts ?? []);
    setYearNotes(cached?.monthNotes ?? {});
    setMonthNoteReady(false);
    setHistorySnapshotAvailable(cached !== null);
    setHistoryFresh(false);
    setTicksReady(cached !== null);
    setDataLoadFailed(false);
  }, [session]);

  useEffect(() => {
    const client = supabaseClient;
    if (!client || !session) {
      setTicks([]);
      setExamWeekStarts([]);
      setTicksLoading(false);
      setTicksReady(false);
      setDataLoadFailed(false);
      setHistorySnapshotAvailable(false);
      setHistoryFresh(false);
      displayedScoreRef.current = 0;
      hasAnimatedScoreRef.current = false;
      setDisplayedScore(0);
      setScoreSegmentsFilled(false);
      return;
    }

    let active = true;
    setTicksLoading(true);
    setHistoryFresh(false);
    setDataLoadFailed(false);

    void (async () => {
      try {
        const pageSize = 1000;
        const loadTicks = async () => {
          const rows: Tick[] = [];
          for (let offset = 0; ; offset += pageSize) {
            const result = await client
              .from("ticks")
              .select("day, task")
              .order("day", { ascending: true })
              .range(offset, offset + pageSize - 1);
            if (result.error) throw new Error(`Could not load ticks: ${result.error.message}`);
            const page = result.data ?? [];
            rows.push(
              ...page.flatMap((row) =>
                isTaskName(row.task) ? [{ day: row.day, task: row.task }] : [],
              ),
            );
            if (page.length < pageSize) return rows;
          }
        };
        const loadExamWeeks = async () => {
          const rows: string[] = [];
          for (let offset = 0; ; offset += pageSize) {
            const result = await client
              .from("exam_weeks")
              .select("week_start")
              .order("week_start", { ascending: true })
              .range(offset, offset + pageSize - 1);
            if (result.error) {
              throw new Error(`Could not load exam weeks: ${result.error.message}`);
            }
            const page = result.data ?? [];
            rows.push(...page.map((row) => row.week_start));
            if (page.length < pageSize) return rows;
          }
        };
        const [loadedTicks, loadedExamWeeks] = await Promise.all([
          loadTicks(),
          loadExamWeeks(),
        ]);
        if (!active) return;

        setError("");
        setTicks(loadedTicks);
        setExamWeekStarts(loadedExamWeeks);
        setHistorySnapshotAvailable(true);
        setHistoryFresh(true);
        updateTrackerCache(session.user.id, {
          ticks: loadedTicks,
          examWeekStarts: loadedExamWeeks,
        });
      } catch (loadError: unknown) {
        if (active) {
          setDataLoadFailed(true);
          setError(`Could not load tracker history: ${errorMessage(loadError)}`);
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
    const client = supabaseClient;
    if (!client || !session) {
      setMonthNote("");
      setSavedMonthNote("");
      setMonthNoteLoading(false);
      setMonthNoteReady(false);
      setMonthNoteError("");
      return;
    }

    let active = true;
    const cachedNote =
      trackerCacheRef.current?.monthNotes[selectedMonth] ?? "";
    setMonthNote(cachedNote);
    setSavedMonthNote(cachedNote);
    setMonthNoteLoading(true);
    setMonthNoteReady(false);
    setMonthNoteError("");

    void (async () => {
      try {
        const { data, error: noteLoadError } = await client
          .from("month_notes")
          .select("note")
          .eq("month", `${selectedMonth}-01`)
          .maybeSingle();
        if (!active) return;
        if (noteLoadError) {
          setMonthNoteError(`Could not load this month’s note: ${noteLoadError.message}`);
          return;
        }
        const note = data?.note ?? "";
        setMonthNote(note);
        setSavedMonthNote(note);
        setMonthNoteReady(true);
        const monthNotes = {
          ...(trackerCacheRef.current?.monthNotes ?? {}),
        };
        if (note) monthNotes[selectedMonth] = note;
        else delete monthNotes[selectedMonth];
        updateTrackerCache(session.user.id, { monthNotes });
      } catch (noteLoadError: unknown) {
        if (active) {
          setMonthNoteError(
            `Could not load this month’s note: ${errorMessage(noteLoadError)}`,
          );
        }
      } finally {
        if (active) setMonthNoteLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [selectedMonth, session]);

  useEffect(() => {
    const client = supabaseClient;
    if (!client || !session) {
      setYearNotes({});
      setYearNotesLoading(false);
      setYearNotesError("");
      return;
    }

    let active = true;
    const cachedYearNotes = Object.fromEntries(
      Object.entries(trackerCacheRef.current?.monthNotes ?? {}).filter(
        ([month]) => month.startsWith(`${selectedYear}-`),
      ),
    );
    setYearNotes(cachedYearNotes);
    setYearNotesLoading(true);
    setYearNotesError("");

    void (async () => {
      try {
        const { data, error: notesLoadError } = await client
          .from("month_notes")
          .select("month, note")
          .gte("month", `${selectedYear}-01-01`)
          .lt("month", `${selectedYear + 1}-01-01`);
        if (!active) return;
        if (notesLoadError) {
          setYearNotesError(`Could not load this year’s notes: ${notesLoadError.message}`);
          return;
        }
        const freshYearNotes = Object.fromEntries(
          (data ?? []).map((row) => [row.month.slice(0, 7), row.note]),
        );
        setYearNotes(freshYearNotes);
        const monthNotes = {
          ...(trackerCacheRef.current?.monthNotes ?? {}),
        };
        for (const month of Object.keys(monthNotes)) {
          if (month.startsWith(`${selectedYear}-`)) delete monthNotes[month];
        }
        updateTrackerCache(session.user.id, {
          monthNotes: { ...monthNotes, ...freshYearNotes },
        });
      } catch (notesLoadError: unknown) {
        if (active) {
          setYearNotesError(
            `Could not load this year’s notes: ${errorMessage(notesLoadError)}`,
          );
        }
      } finally {
        if (active) setYearNotesLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [selectedYear, session]);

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
    if (
      !session ||
      (!historySnapshotAvailable && (ticksLoading || dataLoadFailed))
    ) {
      setScoreSegmentsFilled(false);
      return;
    }

    setScoreSegmentsFilled(false);
    const frame = requestAnimationFrame(() => setScoreSegmentsFilled(true));
    return () => cancelAnimationFrame(frame);
  }, [dataLoadFailed, historySnapshotAvailable, session, ticksLoading, weekScore]);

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

  async function persistTick(
    client: NonNullable<typeof supabaseClient>,
    key: string,
    pending: PendingTickSave,
    userId: string,
  ) {
    setSavingTickCount((count) => count + 1);
    try {
      while (pending.desired !== pending.persisted) {
        const checked = pending.desired;
        const revision = pending.revision;
        try {
          const result = checked
            ? await client
                .from("ticks")
                .insert({ day: pending.day, task: pending.task })
            : await client
                .from("ticks")
                .delete()
                .eq("day", pending.day)
                .eq("task", pending.task);

          if (result.error) throw new Error(result.error.message);
          pending.persisted = checked;
        } catch (tickError: unknown) {
          setError(
            `Could not ${checked ? "save" : "remove"} ${TASK_LABELS[pending.task]}: ${errorMessage(tickError)}`,
          );
          if (pending.revision === revision) {
            pending.desired = pending.persisted;
            setTicks((current) =>
              updateTick(current, pending.day, pending.task, pending.persisted),
            );
            break;
          }
        }
      }
    } finally {
      if (pendingTickSaves.current.get(key) === pending) {
        pendingTickSaves.current.delete(key);
      }
      if (sessionRef.current?.user.id === userId) {
        const cachedTicks = trackerCacheRef.current?.ticks ?? [];
        updateTrackerCache(userId, {
          ticks: updateTick(
            cachedTicks,
            pending.day,
            pending.task,
            pending.persisted,
          ),
        });
      }
      setSavingTickCount((count) => Math.max(0, count - 1));
    }
  }

  function changeTick(task: TaskName, checked: boolean) {
    if (
      !supabaseClient ||
      !session ||
      !historyFresh ||
      isSunday ||
      (examWeek && task !== "dsa")
    ) {
      return;
    }

    const client = supabaseClient;
    const day = selectedDay;
    const key = `${day}:${task}`;
    let pending = pendingTickSaves.current.get(key);
    if (pending) {
      pending.desired = checked;
      pending.revision += 1;
    } else {
      pending = {
        day,
        task,
        persisted: !checked,
        desired: checked,
        revision: 1,
      };
      pendingTickSaves.current.set(key, pending);
    }

    setTicks((current) => updateTick(current, day, task, checked));
    setError("");
    if (pending.revision === 1) {
      void persistTick(client, key, pending, session.user.id);
    }
  }

  async function changeExamWeek(checked: boolean) {
    if (!supabaseClient || !session || !historyFresh) return;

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
        const next = checked
          ? examWeekStarts.includes(selectedWeekStart)
            ? examWeekStarts
            : [...examWeekStarts, selectedWeekStart]
          : examWeekStarts.filter((weekStart) => weekStart !== selectedWeekStart);
        setExamWeekStarts(next);
        if (sessionRef.current?.user.id === session.user.id) {
          updateTrackerCache(session.user.id, { examWeekStarts: next });
        }
      }
    } catch (examError: unknown) {
      setError(
        `Could not ${checked ? "mark" : "unmark"} exam week: ${errorMessage(examError)}`,
      );
    } finally {
      setSavingExamWeek(false);
    }
  }

  async function saveMonthNote() {
    if (
      !supabaseClient ||
      !session ||
      savingMonthNote ||
      monthNoteLoading ||
      !monthNoteReady
    ) {
      return;
    }

    const month = selectedMonth;
    const note = monthNote.trim();
    setSavingMonthNote(true);
    setMonthNoteError("");
    try {
      const result = note
        ? await supabaseClient
            .from("month_notes")
            .upsert(
              { month: `${month}-01`, note },
              { onConflict: "user_id,month" },
            )
        : await supabaseClient
            .from("month_notes")
            .delete()
            .eq("month", `${month}-01`);

      if (result.error) {
        setMonthNoteError(`Could not save this month’s note: ${result.error.message}`);
      } else {
        setMonthNote(note);
        setSavedMonthNote(note);
        setYearNotes((notes) => ({ ...notes, [month]: note }));
        if (sessionRef.current?.user.id === session.user.id) {
          const monthNotes = {
            ...(trackerCacheRef.current?.monthNotes ?? {}),
          };
          if (note) monthNotes[month] = note;
          else delete monthNotes[month];
          updateTrackerCache(session.user.id, { monthNotes });
        }
      }
    } catch (noteSaveError: unknown) {
      setMonthNoteError(
        `Could not save this month’s note: ${errorMessage(noteSaveError)}`,
      );
    } finally {
      setSavingMonthNote(false);
    }
  }

  async function signOut() {
    if (!supabaseClient || !session) return;

    try {
      const { error: signOutError } = await supabaseClient.auth.signOut();
      if (signOutError) {
        setError(`Could not sign out: ${signOutError.message}`);
      } else {
        try {
          window.localStorage.removeItem(
            `${TRACKER_CACHE_PREFIX}${session.user.id}`,
          );
        } catch (cacheError: unknown) {
          setError(`Could not clear tracker cache: ${errorMessage(cacheError)}`);
        }
        trackerCacheRef.current = null;
        cacheHasHistoryRef.current = false;
        sessionRef.current = null;
      }
    } catch (signOutError: unknown) {
      setError(`Could not sign out: ${errorMessage(signOutError)}`);
    }
  }

  async function exportData() {
    const client = supabaseClient;
    if (!client || exporting) return;

    setExporting(true);
    setExportError("");
    try {
      const [ticks, examWeeks, monthNotes] = await Promise.all([
        loadAllPages<{ day: string; task: string }>(async (from, to) =>
          await client
            .from("ticks")
            .select("day, task")
            .order("day", { ascending: true })
            .order("task", { ascending: true })
            .range(from, to),
        ),
        loadAllPages<{ week_start: string }>(async (from, to) =>
          await client
            .from("exam_weeks")
            .select("week_start")
            .order("week_start", { ascending: true })
            .range(from, to),
        ),
        loadAllPages<{ month: string; note: string }>(async (from, to) =>
          await client
            .from("month_notes")
            .select("month, note")
            .order("month", { ascending: true })
            .range(from, to),
        ),
      ]);
      const contents = JSON.stringify(
        { ticks, exam_weeks: examWeeks, month_notes: monthNotes },
        null,
        2,
      );
      const downloadUrl = URL.createObjectURL(
        new Blob([contents], { type: "application/json" }),
      );
      const downloadLink = document.createElement("a");
      downloadLink.href = downloadUrl;
      downloadLink.download = `tracker-export-${formatLocalDate(new Date())}.json`;
      document.body.append(downloadLink);
      downloadLink.click();
      downloadLink.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    } catch (exportError: unknown) {
      setExportError(`Could not export tracker data: ${errorMessage(exportError)}`);
    } finally {
      setExporting(false);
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
    <main
      className="app-shell"
      data-mobile-view={mobileView}
      data-right-view={rightView}
    >
      <header className="masthead">
        <a className="brand" href="/" aria-label="Steady home">
          <span className="brand-mark" aria-hidden="true" />
          <span>steady</span>
        </a>
        <div className="account-controls">
          <span className="user-email">{session.user.email}</span>
          <button
            className="text-button"
            type="button"
            disabled={exporting}
            onClick={() => void exportData()}
          >
            {exporting ? "Exporting…" : "Export"}
          </button>
          <button className="text-button" type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </header>
      {isSyncing && (
        <p className="sync-status" role="status">Syncing…</p>
      )}
      {dataLoadFailed && historySnapshotAvailable && error && (
        <p className="error-message" role="alert">{error}</p>
      )}
      {exportError && <p className="error-message" role="alert">{exportError}</p>}

      <div className="tracker-layout">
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
                  disabled={savingTickCount > 0 || savingExamWeek}
                  onClick={() => setEditingPreviousDay(false)}
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-pressed={editingPreviousDay}
                  disabled={savingTickCount > 0 || savingExamWeek}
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
                disabled={!historyFresh || savingExamWeek || savingTickCount > 0}
                onChange={(event) => {
                  setPendingExamWeek(event.currentTarget.checked);
                }}
              />
              <span className="switch-track" aria-hidden="true"><i /></span>
              <span>Exam week</span>
            </label>
          </div>
        </div>

        {ticksLoading && !historySnapshotAvailable ? (
          <p className="loading-message">Loading this week’s data…</p>
        ) : !historySnapshotAvailable ? null : (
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
                            !historyFresh ||
                            paused ||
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
        {error && !(dataLoadFailed && historySnapshotAvailable) && (
          <p className="error-message" role="alert">{error}</p>
        )}
        </section>

        <div className="history-panel">
          <div className="history-view-switch" role="group" aria-label="History view">
            <button
              type="button"
              aria-pressed={rightView === "month"}
              onClick={() => setRightView("month")}
            >
              Month
            </button>
            <button
              type="button"
              aria-pressed={rightView === "year"}
              onClick={() => setRightView("year")}
            >
              Year
            </button>
          </div>
        <section className="month-panel" aria-labelledby="month-title">
          <div className="section-heading month-heading">
            <div>
              <h2 id="month-title">{formatMonthLabel(selectedMonth)}</h2>
              <p className="month-meta">
                Month score
                <strong>
                  {monthResult.score === null
                    ? "--"
                    : `${monthResult.score} · ${formatGrade(monthResult.grade)}`}
                </strong>
              </p>
            </div>
            <div className="month-navigation" role="group" aria-label="Month navigation">
              <button
                type="button"
                aria-label="Previous month"
                disabled={
                  monthNoteLoading ||
                  savingMonthNote ||
                  monthNote.trim() !== savedMonthNote
                }
                onClick={() => setSelectedMonth((month) => shiftMonth(month, -1))}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next month"
                disabled={
                  monthNoteLoading ||
                  savingMonthNote ||
                  monthNote.trim() !== savedMonthNote
                }
                onClick={() => setSelectedMonth((month) => shiftMonth(month, 1))}
              >
                ›
              </button>
            </div>
          </div>

          {ticksLoading && !historySnapshotAvailable ? (
            <p className="loading-message">Loading month history…</p>
          ) : !historySnapshotAvailable ? (
            <p className="error-message" role="alert">{error}</p>
          ) : (
            <>
              <div className="month-calendar" aria-label={`${formatMonthLabel(selectedMonth)} activity`}>
                <div className="month-weekdays" aria-hidden="true">
                  <span>M</span><span>T</span><span>W</span><span>T</span>
                  <span>F</span><span>S</span><span>S</span>
                </div>
                <div className="month-days">
                  {calendarDays.map((day, index) => {
                    const date = parseLocalDate(day);
                    const dayTasks = activityByDay.get(day);
                    const count = date.getDay() === 0 ? 0 : dayTasks?.size ?? 0;
                    const previousActive =
                      count > 0 &&
                      (activityByDay.get(addDays(day, -1))?.size ?? 0) > 0;
                    const nextActive =
                      count > 0 &&
                      (activityByDay.get(addDays(day, 1))?.size ?? 0) > 0;
                    const classes = [
                      "month-day",
                      day.slice(0, 7) !== selectedMonth ? "outside" : "",
                      date.getDay() === 0 ? "rest" : "",
                      count > 0
                        ? `active active-${count <= 2 ? "low" : count <= 4 ? "mid" : "high"}`
                        : "",
                      count > 0 && !previousActive ? "start" : "",
                      count > 0 && !nextActive ? "end" : "",
                      count > 0 && !previousActive && !nextActive ? "solo" : "",
                      day === today ? "today" : "",
                    ]
                      .filter(Boolean)
                      .join(" ");

                    return (
                      <span
                        className={classes}
                        key={day}
                        style={{ "--day-index": index } as CSSProperties}
                        aria-label={`${date.toLocaleDateString("en-US", {
                          weekday: "long",
                          month: "long",
                          day: "numeric",
                        })}: ${count} tasks done`}
                      >
                        {date.getDate()}
                      </span>
                    );
                  })}
                </div>
              </div>
              <div className="month-activity-legend" aria-label="Activity levels">
                <span><i className="low" aria-hidden="true" />1–2 tasks</span>
                <span><i className="mid" aria-hidden="true" />3–4 tasks</span>
                <span><i className="high" aria-hidden="true" />5–6 tasks</span>
              </div>

              <div className="week-list" aria-label={`${formatMonthLabel(selectedMonth)} weekly scores`}>
                {monthResult.weeks.map((week) => {
                  const isBest = week.score === bestWeekScore;
                  const isWorst = week.score === worstWeekScore;
                  const weekNotes = [
                    week.weekStart.slice(0, 7) !== selectedMonth
                      ? `Assigned to ${formatMonthLabel(selectedMonth)}`
                      : "",
                    week.exam ? "Exam week · DSA only" : "",
                  ].filter(Boolean);
                  const distinctions = [
                    isBest ? "Best" : "",
                    isWorst ? "Worst" : "",
                  ].filter(Boolean);

                  return (
                    <div className="week-row" key={week.weekStart}>
                      <span className="week-date">
                        {formatWeekRange(week.weekStart)}
                        {weekNotes.length > 0 && <small>{weekNotes.join(" · ")}</small>}
                      </span>
                      <strong className="week-score">{week.score}</strong>
                      <span className={`week-grade${distinctions.length > 0 ? " emphasis" : ""}`}>
                        {distinctions.length > 0 && `${distinctions.join(" / ")} · `}
                        {formatGrade(week.grade)}
                      </span>
                    </div>
                  );
                })}
                {currentWeekBelongsToMonth && (
                  <div className="week-row current" key={currentWeekStart}>
                    <span className="week-date">
                      {formatWeekRange(currentWeekStart)}
                      <small>
                        {examWeekStarts.includes(currentWeekStart)
                          ? "In progress · Exam week · DSA only"
                          : "In progress"}
                      </small>
                    </span>
                    <strong className="week-score">--</strong>
                    <span className="week-grade">In progress</span>
                  </div>
                )}
                {monthResult.weeks.length === 0 && (
                  <p className="month-empty">No finished weeks in this month yet.</p>
                )}
              </div>
            </>
          )}

          <div className="month-note-editor">
            <label htmlFor="month-note">Month note</label>
            <textarea
              id="month-note"
              value={monthNote}
              disabled={monthNoteLoading || savingMonthNote || !monthNoteReady}
              placeholder="What shaped this month?"
              onChange={(event) => {
                setMonthNote(event.currentTarget.value);
                setMonthNoteError("");
              }}
            />
            <div className="month-note-actions">
              <span className="month-note-status" aria-live="polite">
                {monthNoteLoading
                  ? "Loading note…"
                  : !monthNoteReady
                    ? "Note unavailable"
                  : savingMonthNote
                    ? "Saving…"
                    : monthNote.trim() === savedMonthNote
                      ? savedMonthNote
                        ? "Saved"
                        : ""
                      : "Unsaved changes"}
              </span>
              <button
                type="button"
                disabled={
                  monthNoteLoading ||
                  savingMonthNote ||
                  !monthNoteReady ||
                  monthNote.trim() === savedMonthNote
                }
                onClick={() => void saveMonthNote()}
              >
                Save note
              </button>
            </div>
            {monthNoteError && (
              <p className="error-message" role="alert">{monthNoteError}</p>
            )}
          </div>
        </section>
        <section className="year-panel" aria-labelledby="year-title">
          <div className="section-heading month-heading">
            <div>
              <h2 id="year-title">{selectedYear}</h2>
              <p className="month-meta">
                Year score
                <strong>
                  {yearResult.score === null
                    ? "--"
                    : `${yearResult.score} · ${formatGrade(yearResult.grade)}`}
                </strong>
              </p>
            </div>
            <div className="month-navigation" role="group" aria-label="Year navigation">
              <button
                type="button"
                aria-label="Previous year"
                onClick={() => setSelectedYear((year) => year - 1)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Next year"
                onClick={() => setSelectedYear((year) => year + 1)}
              >
                ›
              </button>
            </div>
          </div>
          {!historySnapshotAvailable && (ticksLoading || yearNotesLoading) ? (
            <p className="loading-message">Loading year history…</p>
          ) : !historySnapshotAvailable ? (
            <p className="error-message" role="alert">
              {yearNotesError || error}
            </p>
          ) : (
            <div className="year-list" aria-label={`${selectedYear} monthly scores`}>
              {yearResult.months.map((month) => {
                const monthNoteText = yearNotes[month.month]?.trim();
                return (
                  <button
                    className="year-row"
                    key={month.month}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(month.month);
                      setRightView("month");
                      setMobileView("month");
                    }}
                  >
                    <span className="year-month-copy">
                      <strong>{formatMonthLabel(month.month).split(" ")[0]}</strong>
                      <small>{monthNoteText || "No note yet"}</small>
                    </span>
                    <strong className="year-month-score">
                      {month.score === null ? "--" : month.score}
                    </strong>
                    <span className="year-month-grade">{formatGrade(month.grade)}</span>
                  </button>
                );
              })}
            </div>
          )}
          {yearNotesError && (
            <p className="error-message" role="alert">{yearNotesError}</p>
          )}
        </section>
        </div>
      </div>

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
      <nav className="phone-tabs" aria-label="Tracker views">
        <button
          type="button"
          aria-pressed={mobileView === "today"}
          onClick={() => setMobileView("today")}
        >
          Today
        </button>
        <button
          type="button"
          aria-pressed={mobileView === "month"}
          onClick={() => {
            setMobileView("month");
            setRightView("month");
          }}
        >
          Month
        </button>
        <button
          type="button"
          aria-pressed={mobileView === "year"}
          onClick={() => {
            setMobileView("year");
            setRightView("year");
          }}
        >
          Year
        </button>
      </nav>
    </main>
  );
}
