export type TaskName =
  | "dsa"
  | "project"
  | "gym"
  | "diet"
  | "system_reading"
  | "general_reading";

export interface Task {
  name: TaskName;
  weight: number;
  target: number;
}

export interface Tick {
  day: string;
  task: TaskName;
}

export type ExamWeek = { week_start: string } | string;

export interface WeekScore {
  weekStart: string;
  weekEnd: string;
  month: string;
  score: number;
  grade: string | null;
  exam: boolean;
}

export interface MonthScore {
  month: string;
  score: number | null;
  grade: string | null;
  weeks: WeekScore[];
}

export const TASKS: readonly Task[] = [
  { name: "dsa", weight: 35, target: 6 },
  { name: "project", weight: 25, target: 5 },
  { name: "gym", weight: 15, target: 4 },
  { name: "diet", weight: 10, target: 5 },
  { name: "system_reading", weight: 10, target: 4 },
  { name: "general_reading", weight: 5, target: 3 },
] as const;

export const TASK_WEIGHTS: Readonly<Record<TaskName, number>> = {
  dsa: 35,
  project: 25,
  gym: 15,
  diet: 10,
  system_reading: 10,
  general_reading: 5,
};

export const TASK_TARGETS: Readonly<Record<TaskName, number>> = {
  dsa: 6,
  project: 5,
  gym: 4,
  diet: 5,
  system_reading: 4,
  general_reading: 3,
};

export function parseLocalDate(day: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error(`Invalid local date: ${day}`);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const value = new Date(year, month - 1, date, 12);

  if (
    value.getFullYear() !== year ||
    value.getMonth() !== month - 1 ||
    value.getDate() !== date
  ) {
    throw new Error(`Invalid local date: ${day}`);
  }

  return value;
}

export function formatLocalDate(day: Date): string {
  const year = day.getFullYear();
  const month = String(day.getMonth() + 1).padStart(2, "0");
  const date = String(day.getDate()).padStart(2, "0");
  return `${year}-${month}-${date}`;
}

export function addDays(day: string, amount: number): string {
  const value = parseLocalDate(day);
  value.setDate(value.getDate() + amount);
  return formatLocalDate(value);
}

export function getPreviousWorkingDay(day: string): string {
  const weekday = parseLocalDate(day).getDay();
  return addDays(day, weekday === 1 ? -2 : -1);
}

export function getWeekStart(day: string): string {
  const value = parseLocalDate(day);
  const mondayOffset = (value.getDay() + 6) % 7;
  value.setDate(value.getDate() - mondayOffset);
  return formatLocalDate(value);
}

export function getWeekEnd(weekStart: string): string {
  return addDays(weekStart, 5);
}

export function getWeekMonth(weekStart: string): string {
  const thursday = addDays(weekStart, 3);
  return thursday.slice(0, 7);
}

export function monthKeyForWeek(weekStart: string): string {
  return getWeekMonth(weekStart);
}

export function countTaskDays(
  ticks: readonly Tick[],
  weekStart: string,
  task: TaskName,
): number {
  const weekEnd = getWeekEnd(weekStart);
  const days = new Set<string>();

  for (const tick of ticks) {
    if (
      tick.task === task &&
      tick.day >= weekStart &&
      tick.day <= weekEnd
    ) {
      days.add(tick.day);
    }
  }

  return days.size;
}

export function scoreExamWeek(ticks: readonly Tick[], weekStart: string): number {
  const dsaDays = countTaskDays(ticks, weekStart, "dsa");
  return Math.round(Math.min(dsaDays / 3, 1) * 100);
}

export function scoreWeek(
  ticks: readonly Tick[],
  weekStart: string,
  exam = false,
): number {
  if (exam) return scoreExamWeek(ticks, weekStart);

  let score = 0;
  for (const task of TASKS) {
    const daysDone = countTaskDays(ticks, weekStart, task.name);
    score += task.weight * Math.min(daysDone / task.target, 1);
  }
  return Math.round(score);
}

export function gradeScore(score: number): "great" | "good" | "shaky" | "reset" {
  if (score >= 80) return "great";
  if (score >= 60) return "good";
  if (score >= 40) return "shaky";
  return "reset";
}

export function getGrade(score: number): "great" | "good" | "shaky" | "reset" {
  return gradeScore(score);
}

export function average(scores: readonly number[]): number | null {
  if (scores.length === 0) return null;
  return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
}

export function getFirstTickDay(ticks: readonly Tick[]): string | null {
  if (ticks.length === 0) return null;
  return ticks.map((tick) => tick.day).sort()[0];
}

export function isExamWeek(
  examWeeks: readonly ExamWeek[],
  weekStart: string,
): boolean {
  return examWeeks.some((examWeek) =>
    (typeof examWeek === "string" ? examWeek : examWeek.week_start) === weekStart,
  );
}

export function getFinishedWeeks(
  ticks: readonly Tick[],
  examWeeks: readonly ExamWeek[],
  today: string,
): WeekScore[] {
  const firstTick = getFirstTickDay(ticks);
  if (!firstTick) return [];

  const finishedWeeks: WeekScore[] = [];
  let weekStart = getWeekStart(firstTick);

  while (getWeekEnd(weekStart) < today) {
    const weekEnd = getWeekEnd(weekStart);
    if (weekEnd >= firstTick) {
      const exam = isExamWeek(examWeeks, weekStart);
      const score = scoreWeek(ticks, weekStart, exam);
      finishedWeeks.push({
        weekStart,
        weekEnd,
        month: getWeekMonth(weekStart),
        score,
        grade: gradeScore(score),
        exam,
      });
    }
    weekStart = addDays(weekStart, 7);
  }

  return finishedWeeks;
}

export function getMonthScore(
  ticks: readonly Tick[],
  examWeeks: readonly ExamWeek[],
  month: string,
  today: string,
): MonthScore {
  const weeks = getFinishedWeeks(ticks, examWeeks, today).filter(
    (week) => week.month === month,
  );
  const score = average(weeks.map((week) => week.score));

  return {
    month,
    score,
    grade: score === null ? null : gradeScore(score),
    weeks,
  };
}

export function getYearScore(
  ticks: readonly Tick[],
  examWeeks: readonly ExamWeek[],
  year: number,
  today: string,
): { score: number | null; grade: string | null; months: MonthScore[] } {
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    return getMonthScore(ticks, examWeeks, month, today);
  });
  const scoredMonths = months.filter(
    (month): month is MonthScore & { score: number } => month.score !== null,
  );
  const score = average(scoredMonths.map((month) => month.score));

  return {
    score,
    grade: score === null ? null : gradeScore(score),
    months,
  };
}
