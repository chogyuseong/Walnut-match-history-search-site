import { meetingDayKey } from "./attendance";
import { countedChronological, mainLine, rankAndSearch, rankingGroup, type MainLine, type RankedRow, type RankingGroup } from "./insights";
import {
  computeRatings,
  RATING_TIERS,
  ratingTierOf,
  ratingValues,
  type PersonRating,
  type RatingOptions,
  type RatingTable,
  type RatingTier,
} from "./rating";
import { isCounted, localDate, personRecords, type Placement, type Tally } from "./stats";
import type { MatchView } from "./types";

/**
 * MMR 랭킹 화면(src/web/screens/Ranking.tsx)의 계산. 순위와 묶음은 기록 화면 "플레이어 랭킹"의 MMR 순과 같은
 * 규칙(insights.rankAndSearch)을 그대로 쓰고, 여기서는 그 위에 얹는 요약 타일과 묶음 인원만 뽑는다.
 * MMR 자체가 모임 전체 누적이라 범위(오늘·시즌·연도)를 두지 않는다. 배치와 MMR 모두 유효 확정 경기만 센다.
 * 순위 옆 변동(rankShiftsSinceLastDay)과 주 라인·모스트 챔피언(playStyles)도 여기서 낸다.
 */

/** 누적 50경기 이상 묶음(insights.RANKING_VETERAN_GAMES). 요약 타일 후보는 이 묶음뿐이다. */
const VETERANS: RankingGroup = 0;
/** 배치 진행 중 묶음. MMR이 아직 크게 흔들려(배치 중 K) 막대 눈금·티어 분포에서 뺀다. */
const STILL_PLACING: RankingGroup = 2;

/** 모임 전체 누적 MMR 순위. 순위 숫자는 검색 전 기준이라 검색해도 바뀌지 않는다. */
export function mmrRanking(
  matches: readonly MatchView[],
  table: RatingTable,
  placement: ReadonlyMap<string, Placement>,
  nameOf: (id: string) => string,
  query: string,
): { ranked: RankedRow[]; shown: RankedRow[] } {
  return rankAndSearch([...personRecords(matches).values()], placement, nameOf, "rating", query, ratingValues(table));
}

export interface RankingHighlight {
  row: RankedRow;
  rating: PersonRating;
}

export interface RankingHighlights {
  /** 누적 50경기 이상인 사람 중 맨 위. 그 묶음이 순위표 맨 위라 순위표 1위이자 시상대 1위(podiumOf)와 같다. */
  leader: RankingHighlight | null;
  /** 누적 50경기 이상 중 최근 10경기 MMR이 가장 많이 오른 사람. 반올림해 +1 이상인 사람만 후보다. */
  riser: RankingHighlight | null;
  /** 누적 50경기 이상 중 지금까지의 최고 MMR(peak)이 가장 높은 사람. */
  peak: RankingHighlight | null;
}

/**
 * 요약 타일 세 칸. 후보는 누적 50경기 이상 묶음뿐이다. 배치 중에는 K가 커서 최근 상승이 부풀려 보이고,
 * 배치를 막 마친 사람도 판수가 적어 몇 판 운으로 최고 MMR·최고 상승을 차지하기 쉽다. 그런 사람이 없으면 셋 다 null.
 * 값이 같으면 순위표에서 위에 있는 사람이 이긴다(ranked 순서대로 보고 더 클 때만 바꾼다).
 */
export function rankingHighlights(
  ranked: readonly RankedRow[],
  table: RatingTable,
  placement: ReadonlyMap<string, Placement>,
): RankingHighlights {
  const veterans: RankingHighlight[] = [];
  for (const row of ranked) {
    const rating = table.get(row.participantId);
    if (rating && rankingGroup(placement, row.participantId) === VETERANS) veterans.push({ row, rating });
  }
  const best = (score: (entry: RankingHighlight) => number, eligible: (entry: RankingHighlight) => boolean) => {
    let top: RankingHighlight | null = null;
    for (const entry of veterans) {
      if (eligible(entry) && (!top || score(entry) > score(top))) top = entry;
    }
    return top;
  };
  return {
    leader: veterans[0] ?? null,
    riser: best((entry) => entry.rating.delta10, (entry) => Math.round(entry.rating.delta10) > 0),
    peak: best((entry) => entry.rating.peak, () => true),
  };
}

/** 시상대에 세우는 순위 수(금·은·동). */
export const PODIUM_PLACES = 3;

/**
 * 시상대: 누적 50경기 이상 묶음의 1~3위. 그 묶음이 맨 위라 순위 숫자 그대로 1·2·3이다.
 * 50경기 넘은 사람이 없는 새 모임에서는 비어 있다(배치 완료자를 올리면 몇 판 안 한 사람이 금메달을 단다).
 */
export function podiumOf(ranked: readonly RankedRow[], placement: ReadonlyMap<string, Placement>): RankedRow[] {
  return ranked.filter((row) => row.rank <= PODIUM_PLACES && rankingGroup(placement, row.participantId) === 0);
}

/** 시작값 기준 막대의 눈금: 왼쪽 끝 lo · 오른쪽 끝 hi · 기준선 start. */
export interface MmrScale {
  lo: number;
  hi: number;
  start: number;
}

/**
 * 순위표 막대의 눈금. 배치 완료자의 최저·최고 MMR로 잡되 시작값이 늘 범위 안에 들게 넓힌다(모두 시작값보다
 * 높아도 기준선이 왼쪽 끝에 보여야 "얼마나 올랐나"가 읽힌다). 배치 진행 중은 막대를 그리지 않으므로 빼고,
 * 검색으로 줄이 줄어도 눈금이 흔들리지 않게 검색 전 전체 순위표(ranked)로 계산한다. 배치 완료자가 없으면 null.
 */
export function mmrScale(
  ranked: readonly RankedRow[],
  table: RatingTable,
  placement: ReadonlyMap<string, Placement>,
  start: number,
): MmrScale | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of ranked) {
    const rating = table.get(row.participantId)?.rating;
    if (rating === undefined || rankingGroup(placement, row.participantId) === STILL_PLACING) continue;
    lo = Math.min(lo, rating);
    hi = Math.max(hi, rating);
  }
  if (lo === Infinity) return null;
  return { lo: Math.min(lo, start), hi: Math.max(hi, start), start };
}

/**
 * 한 사람의 막대 위치(0~1 비율). 시작값보다 높으면 기준선에서 오른쪽으로, 낮으면 왼쪽으로 뻗는다.
 * 모두 시작값 그대로라 눈금 폭이 0이면 길이 0(기준선만 보인다).
 */
export function divergingBar(rating: number, scale: MmrScale): { left: number; width: number; up: boolean } {
  const span = scale.hi - scale.lo;
  if (span === 0) return { left: 0, width: 0, up: true };
  const at = (value: number) => (value - scale.lo) / span;
  const up = rating >= scale.start;
  return up
    ? { left: at(scale.start), width: at(rating) - at(scale.start), up }
    : { left: at(rating), width: at(scale.start) - at(rating), up };
}

/** 묶음별 인원(묶음 머리글에 적는다). 검색 전 전체 순위표 기준이다. */
export function rankingGroupSizes(
  ranked: readonly RankedRow[],
  placement: ReadonlyMap<string, Placement>,
): Record<RankingGroup, number> {
  const sizes: Record<RankingGroup, number> = { 0: 0, 1: 0, 2: 0 };
  for (const row of ranked) sizes[rankingGroup(placement, row.participantId)] += 1;
  return sizes;
}

/** 티어별 인원(배치 완료자만, 높은 티어부터). 0명인 티어는 뺀다. 검색 전 전체 순위표 기준이다. */
export function ratingTierCounts(
  ranked: readonly RankedRow[],
  table: RatingTable,
  placement: ReadonlyMap<string, Placement>,
): { tier: RatingTier; count: number }[] {
  const counts = new Map<RatingTier, number>();
  for (const row of ranked) {
    const rating = table.get(row.participantId);
    const tier = rating && ratingTierOf(rating.rating, rankingGroup(placement, row.participantId) !== STILL_PLACING);
    if (tier) counts.set(tier, (counts.get(tier) ?? 0) + 1);
  }
  return RATING_TIERS.filter((tier) => counts.has(tier)).map((tier) => ({ tier, count: counts.get(tier)! }));
}

/**
 * 순위 변동 한 칸. up·down의 by는 올라간·내려간 순위 칸 수(1 이상). new는 지난 모임 날 전에는 배치를 마친 순위에 없던 사람
 * (처음 온 사람, 그때는 아직 배치 중이던 사람)이다. 배치 중일 때의 순위는 점수가 흔들려 비교하면 큰 가짜 상승이 나와 NEW로 둔다.
 */
export type RankShift = { kind: "up" | "down"; by: number } | { kind: "same" } | { kind: "new" };

export interface RankShifts {
  /** 비교 기준인 가장 최근 모임 날(그날 첫 경기의 모임 시간대 날짜, YYYY-MM-DD). 그날 경기 전과 비교한다. */
  dayDate: string;
  /** 사람별 변동. 지금 배치 진행 중인 사람은 넣지 않는다(화면에 표시하지 않음). */
  byPerson: Map<string, RankShift>;
}

/**
 * 지난 모임 날 대비 순위 변동. 가장 최근 경기가 있는 모임 날(attendance.meetingDayKey: 세션 하나, 세션 없는 경기는 날짜)의
 * 경기를 모두 빼고 MMR을 처음부터 다시 맞춰 그때의 순위표를 만든 뒤 지금 순위(ranked의 rank)와 비교한다.
 * 주의: 경기 기록(history)의 after로 옛 순위를 만들면 안 된다. 지금 MMR은 끝에 모두를 함께 다시 맞춘 값이라 after와 기준이 달라
 * 아무도 안 움직여도 순위가 바뀐 것처럼 보인다. 그때의 묶음(50경기 이상·배치 완료)과 정렬도 지금과 같은 규칙(mmrRanking)이다.
 * 계산량은 MMR 한 번 더 맞추는 만큼이다. rating.ts가 이 계산의 중간 상태를 따로 기억해 두어 같은 날 새 경기가 들어와도
 * 처음부터 다시 맞추지 않는다. 모임 날이 하루뿐이거나 경기가 없으면 비교할 것이 없어 null.
 */
export function rankShiftsSinceLastDay(
  matches: readonly MatchView[],
  ranked: readonly RankedRow[],
  placement: ReadonlyMap<string, Placement>,
  options: RatingOptions,
  timeZone: string,
  nameOf: (id: string) => string,
): RankShifts | null {
  const counted = countedChronological(matches);
  const latest = counted.at(-1);
  if (!latest) return null;
  const lastDay = meetingDayKey(latest, timeZone);
  const earlier = counted.filter((m) => meetingDayKey(m, timeZone) !== lastDay);
  if (earlier.length === 0) return null;
  const firstOfDay = counted.find((m) => meetingDayKey(m, timeZone) === lastDay)!;

  const beforeTable = computeRatings(earlier, { start: options.start });
  const beforePlacement = new Map<string, Placement>();
  for (const [id, record] of personRecords(earlier)) {
    beforePlacement.set(id, { games: record.games, done: record.games >= options.placementGames });
  }
  const wasRank = new Map<string, number>();
  for (const row of mmrRanking(earlier, beforeTable, beforePlacement, nameOf, "").ranked) {
    if (rankingGroup(beforePlacement, row.participantId) !== STILL_PLACING) wasRank.set(row.participantId, row.rank);
  }

  const byPerson = new Map<string, RankShift>();
  for (const row of ranked) {
    if (rankingGroup(placement, row.participantId) === STILL_PLACING) continue;
    const was = wasRank.get(row.participantId);
    const by = was === undefined ? 0 : was - row.rank;
    byPerson.set(
      row.participantId,
      was === undefined ? { kind: "new" } : by === 0 ? { kind: "same" } : { kind: by > 0 ? "up" : "down", by: Math.abs(by) },
    );
  }
  return { dayDate: localDate(firstOfDay.playedAt, timeZone), byPerson };
}

/** 랭킹 넓은 화면에 보이는 모스트 챔피언 수. */
export const MOST_CHAMPIONS = 3;

export interface PlayStyle {
  /** 가장 많이 뛴 라인(insights.mainLine). 포지션 기록이 없으면 null. */
  main: MainLine | null;
  /** 가장 많이 쓴 챔피언(판 수 → 승 수 → 키 순, 최대 MOST_CHAMPIONS개). 챔피언 기록이 없으면 빈 배열. */
  champions: (Tally & { key: string })[];
}

/**
 * 사람별 주 라인과 모스트 챔피언(MMR 랭킹 순위표). 모임 전체 누적 유효 확정 경기를 한 번만 훑는다.
 * 사람마다 personDetail을 부르면 경기 수 × 사람 수만큼 돌아서 따로 둔다. 라인 집계 규칙은 personDetail.byPosition과 같다.
 */
export function playStyles(matches: readonly MatchView[]): Map<string, PlayStyle> {
  const lines = new Map<string, Partial<Record<string, Tally>>>();
  const champions = new Map<string, Map<string, Tally & { key: string }>>();
  for (const match of matches) {
    if (!isCounted(match)) continue;
    for (const r of match.roster) {
      const won = r.team === match.winnerTeam ? 1 : 0;
      if (r.position) {
        let byPosition = lines.get(r.participantId);
        if (!byPosition) lines.set(r.participantId, (byPosition = {}));
        const tally = (byPosition[r.position] ??= { games: 0, wins: 0 });
        tally.games += 1;
        tally.wins += won;
      }
      if (r.champion) {
        let mine = champions.get(r.participantId);
        if (!mine) champions.set(r.participantId, (mine = new Map()));
        let tally = mine.get(r.champion);
        if (!tally) mine.set(r.champion, (tally = { key: r.champion, games: 0, wins: 0 }));
        tally.games += 1;
        tally.wins += won;
      }
    }
  }
  const styles = new Map<string, PlayStyle>();
  for (const id of new Set([...lines.keys(), ...champions.keys()])) {
    const used = [...(champions.get(id)?.values() ?? [])].sort(
      (a, b) => b.games - a.games || b.wins - a.wins || a.key.localeCompare(b.key),
    );
    styles.set(id, { main: mainLine(lines.get(id) ?? {}), champions: used.slice(0, MOST_CHAMPIONS) });
  }
  return styles;
}
