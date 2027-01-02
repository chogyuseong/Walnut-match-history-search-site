import { describe, expect, it } from "vitest";
import { buildDemoSnapshot } from "../src/shared/demo";
import { latestDay, NIGHT_GAP_MS, scopeEnded, scopeLabel, todayMatches, todayResultsTitle } from "../src/shared/stats";
import type { Snapshot } from "../src/shared/types";

// "오늘" 범위가 가리키는 모임을 언제 오늘이라고 부르는지(stats.ts latestDay). 시계를 넘겨 고정한다. 모임 시간대는 서울.

const HOUR = 60 * 60 * 1000;
const at = (seoul: string) => Date.parse(`${seoul}:00+09:00`);

/** 마지막 모임의 경기가 주어진 서울 시각들에 있었던 모임. open이면 세션이 열려 있고 마지막 활동은 마지막 경기다. */
function meeting(times: string[], open = true): Snapshot {
  const base = buildDemoSnapshot();
  const played = times.map((time) => new Date(at(time)).toISOString());
  const sample = todayMatches(base)[0]!;
  return {
    ...base,
    group: { ...base.group, timezone: "Asia/Seoul" },
    session: open ? { id: "s-last", startedAt: played[0]!, lastActivityAt: played.at(-1)! } : null,
    matches: played.map((playedAt, i) => ({ ...sample, id: `m${i}`, matchNo: i + 1, sessionId: "s-last", playedAt })),
  } as Snapshot;
}

describe("latestDay", () => {
  it("오늘 한 모임은 열려 있든 마쳤든 오늘이다", () => {
    for (const open of [true, false]) {
      const snapshot = meeting(["2026-12-12T20:00", "2026-12-12T22:13"], open);
      const now = at("2026-12-12T23:30");
      expect(latestDay(snapshot, now)).toEqual({ isToday: true, date: "12월 12일" });
      expect(scopeLabel(snapshot, { kind: "today" }, now)).toBe("오늘");
      expect(todayResultsTitle(snapshot, now)).toBe("오늘의 결과");
    }
  });

  it("자정을 넘긴 밤: 마지막 활동에서 12시간 안이면 날짜가 바뀌어도 오늘이다", () => {
    const snapshot = meeting(["2026-12-12T21:00", "2026-12-12T23:40"]);
    const last = at("2026-12-12T23:40");
    expect(latestDay(snapshot, last + 2 * HOUR)?.isToday).toBe(true);
    expect(latestDay(snapshot, last + NIGHT_GAP_MS - 1)?.isToday).toBe(true);
    expect(latestDay(snapshot, last + NIGHT_GAP_MS)?.isToday).toBe(false);
  });

  it("자정 뒤에 끝난 모임은 시작한 날로 부른다", () => {
    const snapshot = meeting(["2026-12-12T23:00", "2026-12-13T01:00"], false);
    expect(latestDay(snapshot, at("2026-12-13T09:00"))).toEqual({ isToday: true, date: "12월 12일" });
    expect(scopeLabel(snapshot, { kind: "today" }, at("2026-12-20T09:00"))).toBe("지난 모임 · 12월 12일");
  });

  it("3주 뒤에는 세션이 열려 있어도 지난 모임이고, 해가 바뀌면 연도를 붙인다", () => {
    const snapshot = meeting(["2026-12-12T20:00", "2026-12-12T22:13"]);
    expect(todayResultsTitle(snapshot, at("2026-12-31T13:15"))).toBe("지난 모임 · 12월 12일 결과");
    expect(scopeLabel(snapshot, { kind: "today" }, at("2027-01-02T13:15"))).toBe("지난 모임 · 2026년 12월 12일");
  });

  it("고르는 경기는 시계와 무관하게 같고, 경기가 없는 모임은 날짜가 없다", () => {
    const snapshot = meeting(["2026-12-12T20:00", "2026-12-12T22:13"]);
    expect(todayMatches(snapshot)).toHaveLength(2);
    expect(latestDay({ ...snapshot, session: null, matches: [] }, at("2026-12-31T13:15"))).toBeNull();
    expect(todayResultsTitle({ ...snapshot, session: null, matches: [] })).toBe("오늘의 결과");
  });
});

describe("scopeEnded", () => {
  const now = at("2027-01-02T15:00");
  const snapshot = {
    ...meeting(["2026-12-12T20:00"]),
    seasons: [
      { id: "old", name: "지난 시즌", startsOn: "2026-10-01", endsOn: "2027-01-01" },
      { id: "now", name: "이번 시즌", startsOn: "2026-10-01", endsOn: "2027-01-02" },
    ],
  } as Snapshot;

  it("지난 모임·끝난 시즌·지난 해는 끝났고, 전체와 진행 중인 범위는 아니다", () => {
    expect(scopeEnded(snapshot, { kind: "today" }, now)).toBe(true);
    expect(scopeEnded(snapshot, { kind: "season", seasonId: "old" }, now)).toBe(true);
    expect(scopeEnded(snapshot, { kind: "year", year: 2026 }, now)).toBe(true);
    expect(scopeEnded(snapshot, { kind: "all" }, now)).toBe(false);
    expect(scopeEnded(snapshot, { kind: "season", seasonId: "now" }, now)).toBe(false);
    expect(scopeEnded(snapshot, { kind: "year", year: 2027 }, now)).toBe(false);
    expect(scopeEnded(meeting(["2027-01-02T14:00"]), { kind: "today" }, now)).toBe(false);
  });
});
