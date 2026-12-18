import { describe, expect, it } from "vitest";
import { compositionKey, seriesBadgeText, seriesLine, seriesScore, seriesTeamNames } from "../src/shared/series";
import type { MatchView, SeriesView } from "../src/shared/types";

// 시리즈 점수 계산(src/shared/series.ts). 사람 기준 팀, 제외 판·구성 다른 판 처리.

let seq = 0;
function game(a: string[], b: string[], winner: "A" | "B" | null, state: MatchView["state"] = "confirmed"): MatchView {
  seq += 1;
  const at = `2026-10-01T0${seq % 10}:00:00.000Z`;
  return {
    id: `g${seq}`,
    matchNo: seq,
    sessionId: null,
    state,
    source: "live",
    startedAt: at,
    endedAt: at,
    playedAt: at,
    confirmedAt: winner ? at : null,
    winnerTeam: winner,
    teamASide: winner ? "blue" : null,
    version: 1,
    roster: [
      ...a.map((id) => ({ participantId: id, team: "A" as const, position: null })),
      ...b.map((id) => ({ participantId: id, team: "B" as const, position: null })),
    ],
  };
}

const X = ["a", "b", "c", "d", "e"];
const Y = ["f", "g", "h", "i", "j"];
const series = (format: SeriesView["format"], matches: MatchView[], name: string | null = null): SeriesView => ({
  id: "s",
  name,
  format,
  createdAt: "2026-10-01T00:00:00.000Z",
  matchIds: matches.map((m) => m.id),
});

describe("시리즈 점수", () => {
  it("진영(팀 A/B)이 바뀌어도 같은 사람들의 팀으로 센다", () => {
    const games = [game(X, Y, "A"), game(Y, X, "B"), game(Y, X, "A")];
    expect(compositionKey(games[0]!.roster)).toBe(compositionKey(games[1]!.roster));
    const score = seriesScore(series("bo5", games, "결승"), games);
    expect(score.wins).toEqual([2, 1]);
    expect(score.winner).toBeNull();
    // 마지막 판의 블루(팀 A)는 Y라 Y의 1승이 앞이다.
    expect(seriesLine(score)).toBe("결승 · 5판 3선승 · 1:2");
    expect(seriesLine(score, games[0])).toBe("결승 · 5판 3선승 · 2:1");
  });

  it("구성이 달라진 판(넣은 뒤 참가자 교체 등)은 점수에서 빼고 센다. 진행 중 판은 기다린다", () => {
    const games = [game(X, Y, "A"), game(["a", "b", "c", "d", "z"], Y, "B"), game(X, Y, null, "in_progress")];
    const score = seriesScore(series("bo3", games), games);
    expect(score.games.map((g) => g.status)).toEqual(["counted", "mismatch", "pending"]);
    expect(score.mismatched).toBe(1);
    expect(score.wins).toEqual([1, 0]);
    expect(seriesLine(score)).toBe("시리즈 · 3판 2선승 · 1:0");
  });

  it("자유 형식은 승자를 정하지 않고 넘침 경고도 없다", () => {
    const games = [game(X, Y, "A"), game(X, Y, "A"), game(X, Y, "A"), game(X, Y, "B")];
    const score = seriesScore(series("free", games), games);
    expect(score.wins).toEqual([3, 1]);
    expect(score.winner).toBeNull();
    expect(score.overflow).toBe(false);
    const bo3 = seriesScore(series("bo3", games), games);
    expect(bo3.winner).toBe(0);
    expect(bo3.overflow).toBe(true);
  });

  it("팀 이름은 구성원 중 이름 순 첫 사람 + 팀, 겹치면 팀 1/팀 2", () => {
    const names: Record<string, string> = { a: "다온", b: "가람", f: "나래", g: "바다" };
    const nameOf = (id: string) => names[id] ?? `사람${id}`;
    expect(seriesTeamNames([["a", "b"], ["f", "g"]], nameOf)).toEqual(["가람팀", "나래팀"]);
    expect(seriesTeamNames([["a"], ["a"]], nameOf)).toEqual(["팀 1", "팀 2"]);
    expect(seriesTeamNames([[], []], nameOf)).toEqual(["팀 1", "팀 2"]);
  });
});

describe("시리즈 배지", () => {
  it("배지 점수는 그 경기의 블루:레드 순이다. 진영을 바꾼 판은 숫자 순서도 바뀐다", () => {
    const blueX = game(X, Y, "A");
    const redX = { ...game(X, Y, "A"), teamASide: "red" as const };
    const swapped = game(Y, X, "B");
    const unknown = { ...game(X, Y, "A"), teamASide: null };
    const changed = game(["a", "b", "c", "d", "z"], Y, "A");
    const games = [blueX, redX, swapped, unknown, changed];
    const score = seriesScore(series("free", games, "결승"), games);
    expect(seriesBadgeText(score, blueX)).toBe("결승 · 4:0");
    expect(seriesBadgeText(score, redX)).toBe("결승 · 0:4");
    expect(seriesBadgeText(score, swapped)).toBe("결승 · 0:4");
    // 진영을 모르는 경기는 팀 A를 블루팀으로 부른다(format.ts sideColorOf).
    expect(seriesBadgeText(score, unknown)).toBe("결승 · 4:0");
    // 구성이 달라 점수에 안 들어가는 판은 어느 쪽 점수인지 정할 수 없어 이름만.
    expect(seriesBadgeText(score, changed)).toBe("결승");
    // 한 줄 요약은 보고 있는 경기 기준, 그 경기의 구성이 다르면 점수에 드는 가장 최근 판 기준.
    expect(seriesLine(score, redX)).toBe("결승 · 자유 · 0:4");
    expect(seriesLine(score, changed)).toBe(seriesLine(score));
  });
});
