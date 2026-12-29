import { describe, expect, it } from "vitest";
import {
  addDays,
  countTaskDays,
  getFirstTickDay,
  getFinishedWeeks,
  getMonthScore,
  getPreviousWorkingDay,
  getWeekEnd,
  getWeekMonth,
  getWeekStart,
  getYearScore,
  gradeScore,
  scoreExamWeek,
  scoreWeek,
  type Tick,
} from "./score";

function ticksForWeek(
  weekStart: string,
  counts: Partial<Record<Tick["task"], number>>,
): Tick[] {
  const ticks: Tick[] = [];
  for (const [task, count] of Object.entries(counts)) {
    for (let index = 0; index < (count ?? 0); index++) {
      ticks.push({ day: addDays(weekStart, index), task: task as Tick["task"] });
    }
  }
  return ticks;
}

describe("week calculations", () => {
  it("scores an empty week as zero", () => {
    expect(scoreWeek([], "2026-01-05")).toBe(0);
  });

  it("scores all targets met as 100", () => {
    const ticks = ticksForWeek("2026-01-05", {
      dsa: 6,
      project: 5,
      gym: 4,
      diet: 5,
      system_reading: 4,
      general_reading: 3,
    });
    expect(scoreWeek(ticks, "2026-01-05")).toBe(100);
  });

  it("caps over-target ticks at 100", () => {
    const ticks = ticksForWeek("2026-01-05", {
      dsa: 6,
      project: 5,
      gym: 4,
      diet: 5,
      system_reading: 4,
      general_reading: 3,
    });
    const extra = addDays("2026-01-05", 5);
    ticks.push({ day: extra, task: "dsa" });
    ticks.push({ day: extra, task: "project" });
    expect(scoreWeek(ticks, "2026-01-05")).toBe(100);
  });

  it("counts only distinct tick days for a task", () => {
    const ticks: Tick[] = [
      { day: "2026-01-05", task: "dsa" },
      { day: "2026-01-05", task: "dsa" },
      { day: "2026-01-11", task: "dsa" },
      { day: "2026-01-12", task: "dsa" },
    ];
    expect(countTaskDays(ticks, "2026-01-05", "dsa")).toBe(1);
  });

  it("uses Monday-to-Saturday week boundaries", () => {
    expect(getWeekStart("2026-01-11")).toBe("2026-01-05");
    expect(getWeekEnd("2026-01-05")).toBe("2026-01-10");
  });

  it("uses Thursday for the week month", () => {
    expect(getWeekMonth("2026-04-27")).toBe("2026-04");
  });

  it("uses Thursday's month across month and year boundaries", () => {
    expect(getWeekMonth("2026-03-30")).toBe("2026-04");
    expect(getWeekMonth("2025-12-29")).toBe("2026-01");
  });

  it("caps each task at its weight", () => {
    expect(scoreWeek(ticksForWeek("2026-01-05", { project: 6 }), "2026-01-05"))
      .toBe(25);
  });
});

describe("previous working day", () => {
  it("skips Sunday when today is Monday", () => {
    expect(getPreviousWorkingDay("2026-01-12")).toBe("2026-01-10");
  });

  it("returns the day before for Tuesday through Saturday", () => {
    expect(getPreviousWorkingDay("2026-01-13")).toBe("2026-01-12");
    expect(getPreviousWorkingDay("2026-01-17")).toBe("2026-01-16");
  });

  it("returns Saturday for Sunday", () => {
    expect(getPreviousWorkingDay("2026-01-11")).toBe("2026-01-10");
  });
});

describe("exam and grades", () => {
  it("scores an exam week from DSA, capped at 100", () => {
    const ticks = ticksForWeek("2026-01-05", { dsa: 3 });
    expect(scoreExamWeek(ticks, "2026-01-05")).toBe(100);
    expect(scoreWeek(ticks, "2026-01-05", true)).toBe(100);

    ticks.push({ day: "2026-01-08", task: "dsa" });
    ticks.push({ day: "2026-01-09", task: "dsa" });
    expect(scoreExamWeek(ticks, "2026-01-05")).toBe(100);
  });

  it("ignores non-DSA ticks in an exam week", () => {
    const ticks = ticksForWeek("2026-01-05", {
      dsa: 1,
      project: 5,
      gym: 4,
    });
    expect(scoreWeek(ticks, "2026-01-05", true)).toBe(33);
  });

  it("applies the grade thresholds", () => {
    expect(gradeScore(80)).toBe("great");
    expect(gradeScore(60)).toBe("good");
    expect(gradeScore(40)).toBe("shaky");
    expect(gradeScore(39)).toBe("reset");
  });
});

describe("month and year averages", () => {
  it("excludes the current week and weeks before the first tick", () => {
    const ticks: Tick[] = [{ day: "2026-01-12", task: "dsa" }];
    const weeks = getFinishedWeeks(
      ticks,
      [{ week_start: "2026-01-05" }],
      "2026-01-19",
    );

    expect(getFirstTickDay(ticks)).toBe("2026-01-12");
    expect(weeks.map((week) => week.weekStart)).toEqual(["2026-01-12"]);
  });

  it("includes the finished week on Sunday but excludes it on Saturday", () => {
    const ticks: Tick[] = [{ day: "2026-01-05", task: "dsa" }];

    expect(
      getFinishedWeeks(ticks, [], "2026-01-11").map((week) => week.weekStart),
    ).toEqual(["2026-01-05"]);
    expect(getFinishedWeeks(ticks, [], "2026-01-10")).toEqual([]);
  });

  it("uses Thursday's month instead of the week start month", () => {
    expect(getWeekMonth("2026-01-26")).toBe("2026-01");
  });

  it("averages finished weeks for a month and excludes empty months", () => {
    const ticks = [
      ...ticksForWeek("2026-01-05", {
        dsa: 6,
        project: 5,
        gym: 4,
        diet: 5,
        system_reading: 4,
        general_reading: 3,
      }),
      ...ticksForWeek("2026-01-12", { dsa: 3 }),
    ];

    const month = getMonthScore(ticks, [], "2026-01", "2026-01-26");
    expect(month.score).toBe(39);
    expect(month.grade).toBe("reset");
    expect(month.weeks.map(({ weekStart, score }) => [weekStart, score])).toEqual([
      ["2026-01-05", 100],
      ["2026-01-12", 18],
      ["2026-01-19", 0],
    ]);

    const year = getYearScore(ticks, [], 2026, "2026-01-26");
    expect(year.score).toBe(39);
    expect(year.months[1].score).toBeNull();
  });

  it("includes an empty finished week between ticked weeks in the month average", () => {
    const ticks = [
      ...ticksForWeek("2026-01-05", {
        dsa: 6,
        project: 5,
        gym: 4,
        diet: 5,
        system_reading: 4,
        general_reading: 3,
      }),
      ...ticksForWeek("2026-01-19", { dsa: 3 }),
    ];

    const month = getMonthScore(ticks, [], "2026-01", "2026-01-26");
    expect(month.weeks.map(({ weekStart, score }) => [weekStart, score])).toEqual([
      ["2026-01-05", 100],
      ["2026-01-12", 0],
      ["2026-01-19", 18],
    ]);
    expect(month.score).toBe(39);
  });

  it("preserves identical scores after a JSON export/import round trip", () => {
    const ticks = ticksForWeek("2026-01-05", {
      dsa: 6,
      project: 5,
      gym: 4,
    });
    const exported = JSON.parse(JSON.stringify({ ticks }));
    const before = scoreWeek(ticks, "2026-01-05");
    const after = scoreWeek(exported.ticks, "2026-01-05");

    expect(after).toBe(before);
  });
});
