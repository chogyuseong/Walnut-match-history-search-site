import { describe, expect, it } from "vitest";
import { rankingGroup } from "../src/shared/insights";
import {
  divergingBar,
  mmrRanking,
  mmrScale,
  MOST_CHAMPIONS,
  playStyles,
  podiumOf,
  rankingGroupSizes,
  rankingHighlights,
  rankShiftsSinceLastDay,
} from "../src/shared/ranking";
import { DEFAULT_TITLE_BANDS, standings } from "../src/shared/titles";
import { computeRatings, DEFAULT_RATING_OPTIONS } from "../src/shared/rating";
import type { MatchView, Team } from "../src/shared/types";

// MMR 랭킹 화면의 계산(src/shared/ranking.ts): 기록 화면 MMR 순과 같은 순서, 요약 타일 세 칸, 묶음 인원.

function match(no: number, teamA: number[], teamB: number[], winner: Team): MatchView {
  const playedAt = new Date(Date.UTC(2026, 9, 1) + no * 3600_000).toISOString();
  return {
    id: `m${no}`,
    matchNo: no,
    sessionId: "s1",
    state: "confirmed",
    source: "live",
    startedAt: playedAt,
    endedAt: playedAt,
    playedAt,
    confirmedAt: playedAt,
    winnerTeam: winner,
    teamASide: "blue",
    version: 1,
    roster: [
      ...teamA.map((i) => ({ participantId: `id${i}`, team: "A" as const, position: null })),
      ...teamB.map((i) => ({ participantId: `id${i}`, team: "B" as const, position: null })),
    ],
  } as MatchView;
}

const nameOf = (id: string) => `선수${id.slice(2)}`;

/**
 * id0~9: 50경기 이상(id4·id9는 딱 50) · id10·11: 12경기(배치 완료, 50 미만) · id12·13: 8경기(배치 진행 중).
 * id12는 여덟 판 다 이겨 K=40으로 크게 오른다(요약 타일에서 빠지는지 본다).
 */
function season(): MatchView[] {
  const matches: MatchView[] = [];
  let no = 0;
  for (let i = 0; i < 50; i++) matches.push(match(++no, [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], i % 5 === 0 ? "B" : "A"));
  for (let i = 0; i < 12; i++) matches.push(match(++no, [0, 1, 2, 3, 10], [5, 6, 7, 8, 11], i % 2 === 0 ? "A" : "B"));
  for (let i = 0; i < 8; i++) matches.push(match(++no, [0, 1, 2, 3, 12], [5, 6, 7, 8, 13], "A"));
  return matches;
}

describe("MMR 랭킹", () => {
  it("경기가 없으면 빈 순위표, 요약 타일은 모두 비고 묶음 인원은 0", () => {
    const table = computeRatings([]);
    const placement = standings([], DEFAULT_TITLE_BANDS);
    const ranking = mmrRanking([], table, placement, nameOf, "");
    expect(ranking.ranked).toEqual([]);
    expect(rankingHighlights(ranking.ranked, table, placement)).toEqual({ leader: null, riser: null, peak: null });
    expect(rankingGroupSizes(ranking.ranked, placement)).toEqual({ 0: 0, 1: 0, 2: 0 });
  });

  it("묶음(50경기 이상 → 배치 완료 → 배치 진행 중) 안에서 MMR 내림차순, 묶음 인원", () => {
    const matches = season();
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    expect(ranked.map((r) => r.rank)).toEqual(ranked.map((_, i) => i + 1));
    expect(rankingGroupSizes(ranked, placement)).toEqual({ 0: 10, 1: 2, 2: 2 });
    for (let i = 1; i < ranked.length; i++) {
      const prev = ranked[i - 1]!;
      const cur = ranked[i]!;
      const groupPrev = rankingGroup(placement, prev.participantId);
      const groupCur = rankingGroup(placement, cur.participantId);
      expect(groupCur).toBeGreaterThanOrEqual(groupPrev);
      if (groupCur === groupPrev) {
        expect(table.get(cur.participantId)!.rating).toBeLessThanOrEqual(table.get(prev.participantId)!.rating);
      }
    }
    // 배치 진행 중인 두 사람은 MMR과 상관없이 맨 아래다.
    expect(ranked.slice(-2).map((r) => r.participantId).sort()).toEqual(["id12", "id13"]);
  });

  it("검색해도 순위 숫자는 검색 전 그대로", () => {
    const matches = season();
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const all = mmrRanking(matches, table, placement, nameOf, "");
    const found = mmrRanking(matches, table, placement, nameOf, "선수12");
    expect(found.shown).toHaveLength(1);
    expect(found.shown[0]!.rank).toBe(all.ranked.find((r) => r.participantId === "id12")!.rank);
  });

  it("요약 타일: 세 칸 모두 누적 50경기 이상인 사람 중에서 고르고, 1위는 순위표 맨 위다", () => {
    const matches = season();
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    // 50경기 미만(id10 배치 완료, id12 배치 진행 중)의 최근 상승·최고 MMR을 누구보다 크게 만든다.
    for (const id of ["id10", "id12"]) {
      table.get(id)!.delta10 = 999;
      table.get(id)!.peak = 9999;
    }
    const highlights = rankingHighlights(ranked, table, placement);
    expect(highlights.leader?.row.participantId).toBe(ranked[0]!.participantId);
    expect(rankingGroup(placement, ranked[0]!.participantId)).toBe(0);

    const veterans = [...table.values()].filter((p) => rankingGroup(placement, p.participantId) === 0);
    expect(veterans).toHaveLength(10);
    expect(highlights.riser?.rating.delta10).toBe(Math.max(...veterans.map((p) => p.delta10)));
    expect(highlights.peak?.rating.peak).toBe(Math.max(...veterans.map((p) => p.peak)));
    for (const pick of [highlights.leader, highlights.riser, highlights.peak])
      expect(rankingGroup(placement, pick!.row.participantId)).toBe(0);
  });

  it("누적 50경기 이상인 사람이 없으면 배치를 마친 사람이 있어도 요약 타일은 모두 빈다", () => {
    // 열 명이 12경기씩: 모두 배치 완료(50경기 미만)다.
    const matches = Array.from({ length: 12 }, (_, i) => match(i + 1, [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], i % 3 === 0 ? "B" : "A"));
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    expect(ranked).toHaveLength(10);
    expect(ranked.every((r) => rankingGroup(placement, r.participantId) === 1)).toBe(true);
    expect(rankingHighlights(ranked, table, placement)).toEqual({ leader: null, riser: null, peak: null });
  });

  it("최근 10경기 변화가 반올림해 +1 미만이면 최고 상승 후보가 아니다", () => {
    const matches = season();
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    // 배치 완료자의 최근 변화를 모두 +0.4 이하로 바꾼다(반올림하면 0).
    for (const person of table.values()) person.delta10 = Math.min(person.delta10, 0.4);
    expect(rankingHighlights(ranked, table, placement).riser).toBeNull();
    table.get("id4")!.delta10 = 0.6;
    expect(rankingHighlights(ranked, table, placement).riser?.row.participantId).toBe("id4");
  });

  it("시상대는 누적 50경기 이상 묶음의 1~3위, 그런 사람이 없으면 비어 있다", () => {
    const matches = season();
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    expect(podiumOf(ranked, placement).map((r) => r.rank)).toEqual([1, 2, 3]);
    const fresh = [match(1, [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], "A")];
    const freshPlacement = standings(fresh, DEFAULT_TITLE_BANDS);
    const freshRanked = mmrRanking(fresh, computeRatings(fresh), freshPlacement, nameOf, "").ranked;
    expect(podiumOf(freshRanked, freshPlacement)).toEqual([]);
  });

  it("MMR 막대 눈금: 배치 완료자의 최저·최고에 시작값을 넣어 넓히고, 배치 완료자가 없으면 null", () => {
    const matches = season();
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    const placed = ranked.filter((r) => rankingGroup(placement, r.participantId) !== 2);
    const values = placed.map((r) => table.get(r.participantId)!.rating);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    expect(mmrScale(ranked, table, placement, 1200)).toEqual({ lo: Math.min(lo, 1200), hi: Math.max(hi, 1200), start: 1200 });
    // 시작값이 모두보다 낮으면 왼쪽 끝이 시작값이다.
    expect(mmrScale(ranked, table, placement, lo - 50)!.lo).toBe(lo - 50);
    expect(mmrScale([], table, placement, 1200)).toBeNull();
  });

  it("MMR 막대: 시작값보다 높으면 기준선에서 오른쪽, 낮으면 왼쪽, 눈금 폭이 0이면 길이 0", () => {
    const scale = { lo: 1000, hi: 1600, start: 1200 };
    const up = divergingBar(1500, scale);
    expect(up.up).toBe(true);
    expect(up.left).toBeCloseTo(1 / 3, 10);
    expect(up.width).toBeCloseTo(0.5, 10);
    const down = divergingBar(1050, scale);
    expect(down.up).toBe(false);
    expect(down.left).toBeCloseTo(50 / 600, 10);
    expect(down.width).toBeCloseTo(150 / 600, 10);
    expect(divergingBar(1200, scale).width).toBe(0);
    expect(divergingBar(1200, { lo: 1200, hi: 1200, start: 1200 })).toEqual({ left: 0, width: 0, up: true });
  });
});

describe("지난 모임 날 대비 순위 변동", () => {
  const ZONE = "Asia/Seoul";
  /** 모임 날(세션) 하나의 경기들. day번째 주 같은 시각에 한 시간 간격으로 둔다. */
  function day(session: string, dayNo: number, games: [number[], number[], Team][]): MatchView[] {
    return games.map(([teamA, teamB, winner], i) => {
      const base = match(dayNo * 100 + i, teamA, teamB, winner);
      const playedAt = new Date(Date.UTC(2026, 9, 1 + dayNo * 7, 10) + i * 3600_000).toISOString();
      return { ...base, sessionId: session, playedAt, startedAt: playedAt, endedAt: playedAt, confirmedAt: playedAt };
    });
  }
  const repeat = (n: number, teamA: number[], teamB: number[], winner: (i: number) => Team) =>
    Array.from({ length: n }, (_, i) => [teamA, teamB, winner(i)] as [number[], number[], Team]);

  /** 첫 모임 날: id0~9가 12판(배치 완료), 0~4 팀이 대부분 이긴다. */
  const first = day("s1", 0, repeat(12, [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], (i) => (i % 4 === 0 ? "B" : "A")));
  /**
   * 마지막 모임 날: 5~8과 새로 온 id10이 0~4를 12판 내리 이긴다(id10은 오늘 배치를 마친다).
   * id11은 두 판만 뛰어 아직 배치 중이다.
   */
  const last = day("s2", 1, [
    ...repeat(12, [5, 6, 7, 8, 10], [0, 1, 2, 3, 4], () => "A"),
    ...repeat(2, [5, 6, 7, 8, 11], [0, 1, 2, 3, 9], () => "B"),
  ]);

  function shiftsOf(matches: MatchView[]) {
    const table = computeRatings(matches);
    const placement = standings(matches, DEFAULT_TITLE_BANDS);
    const { ranked } = mmrRanking(matches, table, placement, nameOf, "");
    return { ranked, shifts: rankShiftsSinceLastDay(matches, ranked, placement, DEFAULT_RATING_OPTIONS, ZONE, nameOf) };
  }

  it("마지막 모임 날 경기를 뺀 순위와 비교한다: 오른 사람 ▲, 내린 사람 ▼, 칸 수는 순위 차", () => {
    const { ranked, shifts } = shiftsOf([...first, ...last]);
    expect(shifts).not.toBeNull();
    expect(shifts!.dayDate).toBe("2026-10-08");

    const before = mmrRanking(first, computeRatings(first), standings(first, DEFAULT_TITLE_BANDS), nameOf, "").ranked;
    const wasRank = new Map(before.map((r) => [r.participantId, r.rank]));
    for (const row of ranked) {
      const shift = shifts!.byPerson.get(row.participantId);
      if (!wasRank.has(row.participantId)) continue;
      const by = wasRank.get(row.participantId)! - row.rank;
      expect(shift, row.participantId).toEqual(by === 0 ? { kind: "same" } : { kind: by > 0 ? "up" : "down", by: Math.abs(by) });
    }
    // 이긴 쪽(5~8)은 올랐고 진 쪽(0~4)은 내렸다.
    for (const id of ["id5", "id6", "id7", "id8"]) expect(shifts!.byPerson.get(id)?.kind).toBe("up");
    for (const id of ["id0", "id1", "id2", "id3", "id4"]) expect(shifts!.byPerson.get(id)?.kind).toBe("down");
  });

  it("그때 없던 사람은 NEW, 지금 배치 진행 중인 사람은 변동이 없다", () => {
    const { shifts } = shiftsOf([...first, ...last]);
    expect(shifts!.byPerson.get("id10")).toEqual({ kind: "new" });
    expect(shifts!.byPerson.has("id11")).toBe(false);
  });

  it("그때 배치 중이던 사람도 NEW다(배치 중 순위와 비교하면 가짜 상승이 나온다)", () => {
    // 첫날 id10이 세 판만 뛰었다: 첫날 기준으로는 배치 진행 중.
    const early = [...first, ...day("s1b", 0, repeat(3, [0, 1, 2, 3, 10], [5, 6, 7, 8, 9], () => "A"))];
    const { shifts } = shiftsOf([...early, ...last]);
    expect(shifts!.byPerson.get("id10")).toEqual({ kind: "new" });
  });

  it("모임 날이 하루뿐이거나 경기가 없으면 비교하지 않는다(null)", () => {
    expect(shiftsOf(first).shifts).toBeNull();
    expect(shiftsOf([]).shifts).toBeNull();
  });
});

describe("주 라인·모스트 챔피언", () => {
  it("가장 많이 뛴 라인과 많이 쓴 챔피언 최대 셋, 기록이 없으면 null·빈 배열", () => {
    const champs = ["ahri", "ahri", "zed", "zed", "zed", "lux", "jinx"];
    const matches = champs.map((champion, i) => {
      const base = match(i + 1, [0, 1, 2, 3, 4], [5, 6, 7, 8, 9], i % 2 === 0 ? "A" : "B");
      return {
        ...base,
        roster: base.roster.map((r) =>
          r.participantId === "id0" ? { ...r, position: i < 5 ? ("mid" as const) : ("top" as const), champion } : r,
        ),
      };
    });
    const styles = playStyles(matches);
    const mine = styles.get("id0")!;
    expect(mine.main?.position).toBe("mid");
    expect(mine.main?.tally.games).toBe(5);
    expect(mine.champions).toHaveLength(MOST_CHAMPIONS);
    expect(mine.champions.map((c) => [c.key, c.games])).toEqual([
      ["zed", 3],
      ["ahri", 2],
      // 1판씩이면 승 수 → 키 순: lux(6번째 경기, B 승 → id0 패)보다 jinx(7번째 경기, A 승 → id0 승)가 앞이다.
      ["jinx", 1],
    ]);
    // 라인·챔피언 기록이 하나도 없는 사람은 표에 없다.
    expect(styles.get("id1")).toBeUndefined();
  });
});
