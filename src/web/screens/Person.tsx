import { useMemo, useState, type ReactNode, type RefObject } from "react";
import { bestCombos } from "../../shared/bestCombos";
import {
  bestLine,
  COMPARE_MIN_GAMES,
  compareMetrics,
  cumulativeTrend,
  mainLine,
  recentResults,
  resultsOf,
  streakOf,
  streakText,
} from "../../shared/insights";
import {
  matchesInScope,
  personDetail,
  scopeLabel as scopeLabelOf,
  SMALL_SAMPLE,
  type PairTally,
  type Tally,
} from "../../shared/stats";
import { LANE_RIVAL_MIN, laneRivals, laneRivalSummary, pairRecord } from "../../shared/headToHead";
import {
  computeRatings,
  ratingTrend,
  ratingOptionsOf,
  RATING_TIER_HELP,
} from "../../shared/rating";
import { resolveMerged } from "../../shared/merge";
import { playedSessions } from "../../shared/sessionGames";
import { POSITIONS, type Snapshot } from "../../shared/types";
import { NameWithTier, nameWithTierText, playerTiersOf, SeatMark, SeatTier } from "../seatTier";
import { formatDate, nameMap, POSITION_LABEL, percentText, rateHueText, rateText, standingsOf } from "../format";
import { attendanceReport } from "../../shared/attendance";
import { personUpsets, UPSET_MMR_GAP } from "../../shared/upset";
import { csvFileName, downloadText, personMatchesCsv } from "../csvExport";
import { MatchCard, useExpectations, useLaneRivals } from "../matchCard";
import { useRowSlide, useSeenCards } from "../motionParts";
import { SectionJump, type JumpTarget } from "../sectionJump";
import "../styles/21-section-jump.css";
import "../styles/26-person-wide.css";
import { useSeriesBadges } from "../seriesPanel";
import { BackLink, Help, ScreenHead, FilterBar, SideFewTag } from "../screenKit";
import { FormDots, Meter, RateBar, RateRing, WinLossBar } from "../rateMeters";
import { PosLabel } from "../roleIcon";
import { ComboBadge, RivalBadge, TitleBadge } from "../rankBadges";
import { RatingTrendLine, TrendLine } from "../trendLines";
import { ProfileTier } from "../tierCard";
import { ScopeBasis, ScopePicker, scopeSuffix, useRouteScope } from "../routeScope";

/** 바로가기 줄의 칸. 768px부터는 구역이 두 단이라 나란히 놓인 두 구역을 한 칸으로 묶었다(왼쪽 구역으로 간다). */
const JUMPS: readonly JumpTarget[] = [
  { label: "요약", section: "요약" },
  { label: "라인", section: "라인별" },
  { label: "동료·상대", section: "시너지" },
  { label: "맞대결", section: "다른 플레이어와 비교" },
  { label: "경기", section: "참여 경기" },
];

function rate(tally: Tally): string {
  return rateText(tally.wins, tally.games);
}

function line(tally: Tally): string {
  if (tally.games === 0) return "기록 없음";
  return `${rate(tally)} · ${tally.wins}승 ${tally.games - tally.wins}패 (${tally.games}경기)`;
}

/** 승률 숫자에 승률 여섯 색(rateHueText)을 입힌 글자. 기록이 없으면 "기록 없음". */
function RateText(props: { tally: Tally }) {
  const { tally } = props;
  if (tally.games === 0) return <>기록 없음</>;
  return <span className={rateHueText(tally.wins, tally.games)}>{rate(tally)}</span>;
}

/** line()과 같은 글이고 승률 숫자만 색 단계를 따른다. */
function RateLine(props: { tally: Tally }) {
  const { tally } = props;
  if (tally.games === 0) return <>기록 없음</>;
  return (
    <>
      <RateText tally={tally} /> · {tally.wins}승 {tally.games - tally.wins}패 ({tally.games}경기)
    </>
  );
}

/** 참여 경기 카드를 처음에 보여주는 수와 "더 보기"로 더 여는 수. */
const FIRST_PAGE = 10;
const PAGE = 20;
/** "최근" 구역에 한 줄씩 미리 보이는 경기 수. 방금 한 경기가 어떻게 들어갔는지 맨 아래까지 내리지 않고 보게 한다. */
const RECENT_PREVIEW = 5;
/** "최근 경기" 아래 링크가 내려가는 참여 경기 구역의 id. */
const MATCHES_ANCHOR = "person-matches";
/** 같은 팀·상대 팀 목록에서 처음에 보여주는 사람 수. 나머지는 "더 보기"로 편다. */
const PAIR_PREVIEW = 6;

/**
 * 개인 통계. 순서: 요약(한눈에 보기) → 최근 → 라인별 → 진영별 → 시너지 → 상대 전적 → 다른 플레이어와 비교 → 맞라인 상대 → 참여 경기(맨 아래).
 * 운영자와 조회자가 같은 화면을 본다. 실력 그룹은 보여주지 않는다.
 */
export function Person(props: {
  snapshot: Snapshot;
  participantId: string;
  back: () => void;
  openMatch: (id: string) => void;
  openPerson: (id: string) => void;
  /**
   * 이 사람과 다른 사람을 비교하는 화면으로 간다. other가 있으면 그 사람과 바로 비교한다.
   * query: 비교 주소 뒤에 그대로 붙일 꼬리("?scope=today" 등, routeScope.tsx scopeSuffix). 지금 고른 기간을 비교로 넘긴다.
   * 부르는 쪽(App.tsx·Viewer.tsx)이 기간을 해석하지 않고 글자만 붙이게 한 것은, 첫 화면 묶음인 App.tsx가 화면 부품(routeScope.tsx)까지
   * 받지 않게 하기 위해서다(check:bundle 첫 화면 예산 17KB).
   */
  openCompare?: (id: string, other?: string, query?: string) => void;
  /** 그래프 분석을 이 사람을 고른 채로 연다(#/graphs/ID). 검색에서 한 명만 맞으면 이 화면으로 오므로 검색 → 분석이 한 번에 이어진다. */
  openGraphs?: (id: string) => void;
}) {
  const { snapshot, participantId } = props;
  // 기간은 주소(?scope=)에 남겨 뒤로 왔을 때·링크로 열 때 그대로 열고, 비교 화면으로 갈 때 넘긴다.
  const [scope, setScope] = useRouteScope(snapshot, participantId);
  const [pairOrder, setPairOrder] = useState<"games" | "rate">("games");
  const [shown, setShown] = useState(FIRST_PAGE);
  const [pairsOpen, setPairsOpen] = useState<{ synergy: boolean; versus: boolean }>({
    synergy: false,
    versus: false,
  });
  const screen = useSeenCards<HTMLDivElement>("section");
  const [synergyList, rememberSynergy] = useRowSlide<HTMLUListElement>();
  const [versusList, rememberVersus] = useRowSlide<HTMLUListElement>();
  const nameOf = useMemo(() => nameMap(snapshot), [snapshot]);
  const seriesBadge = useSeriesBadges(snapshot);
  const expectation = useExpectations(snapshot);
  const hardestByLane = useLaneRivals(snapshot);
  const person = snapshot.participants.find((p) => p.id === participantId);

  const scoped = useMemo(() => matchesInScope(snapshot, scope), [snapshot, scope]);
  const lastSession = useMemo(() => playedSessions(snapshot.matches, participantId)[0] ?? null, [snapshot, participantId]);
  // 기준 줄의 "참여 확정 N경기 · 결과 미입력 n경기는 세지 않아요"는 이 사람이 명단에 있는 경기로 센다.
  const joined = useMemo(
    () => scoped.filter((m) => m.roster.some((r) => r.participantId === participantId)),
    [scoped, participantId],
  );
  const detail = useMemo(
    () => personDetail(scoped, participantId, nameOf),
    [scoped, participantId, nameOf],
  );
  const results = useMemo(() => resultsOf(scoped, participantId), [scoped, participantId]);
  // 이변 지수(upset.ts): 예상은 누적 MMR로, 세는 경기는 고른 범위.
  const upsets = useMemo(
    () => personUpsets(expectation, scoped, participantId),
    [expectation, scoped, participantId],
  );
  // 참석 통계(attendance.ts): 고른 범위 안의 모임 날 기준.
  const attendance = useMemo(
    () => attendanceReport(scoped, snapshot.group.timezone).people.get(participantId) ?? null,
    [scoped, snapshot, participantId],
  );
  // 처음 몇 경기의 누적 승률은 크게 흔들리므로 SMALL_SAMPLE경기째부터 그린다.
  const trend = useMemo(
    () => cumulativeTrend(results).filter((p) => p.game >= SMALL_SAMPLE),
    [results],
  );
  // 배치와 칭호는 범위와 무관하게 전체 누적 기준이다.
  const standings = useMemo(() => standingsOf(snapshot), [snapshot]);
  // 최고의 콤비: 잘 맞는 동료 타일의 그 사람이 나를 똑같이 꼽았으면 배지를 붙인다(bestCombos.ts, 고른 범위 기준).
  const combo = useMemo(
    () => bestCombos(scoped, standings, nameOf).get(participantId) ?? null,
    [scoped, standings, nameOf, participantId],
  );
  // 결과 기반 MMR도 범위와 무관하게 모임 전체 누적 확정 경기로 계산한다(rating.ts).
  const ratingOptions = ratingOptionsOf(snapshot.group.settings);
  const { placementGames } = ratingOptions;
  const rating = useMemo(
    () => computeRatings(snapshot.matches, ratingOptionsOf(snapshot.group.settings)).get(participantId) ?? null,
    [snapshot, participantId],
  );
  const ratingPoints = useMemo(() => (rating ? ratingTrend(rating.history) : []), [rating]);
  // 상대 전적 보기(2026-11-07): 같은 모임의 활성 참가자 중 한 명을 골라 이 사람 기준 상대·같은 팀 전적을 본다.
  const [rival, setRival] = useState<string | null>(null);
  const rivals = useMemo(
    () =>
      snapshot.participants
        .filter((p) => p.status === "active" && !p.mergedInto && p.id !== participantId)
        .sort((a, b) => a.name.localeCompare(b.name, "ko")),
    [snapshot, participantId],
  );
  const pair = useMemo(
    () => (rival ? pairRecord(scoped, participantId, rival) : null),
    [scoped, participantId, rival],
  );
  // 배치 중인 상대는 뺀다. 몇 판 안 뛴 사람과의 한두 경기가 "가장 쉬운·어려운 상대"로 뽑히지 않게(랭킹과 같은 누적 기준).
  const laneOpponents = useMemo(
    () => laneRivals(scoped, participantId).filter((r) => standings.get(r.opponentId)?.done),
    [scoped, participantId, standings],
  );
  const lanePicks = useMemo(() => laneRivalSummary(laneOpponents), [laneOpponents]);

  // 중복 참가자 합치기로 다른 사람에게 합쳐진 이름: 기록은 모두 남은 사람에게 옮겨졌으므로 그쪽으로 안내한다.
  const mergedTarget = person?.mergedInto
    ? snapshot.participants.find((p) => p.id === resolveMerged(snapshot.participants, person.id))
    : undefined;
  if (person && mergedTarget) {
    return (
      <div className="screen">
        <header className="screen-head">
          <BackLink label="← 기록" fallback={props.back} />
          <h1>{person.name}</h1>
        </header>
        <p className="note" role="status">
          {person.name} 님은 {mergedTarget.name} 님에게 합쳐졌어요. 경기 기록은 모두 {mergedTarget.name}{" "}
          님 쪽에 있어요.
        </p>
        <button type="button" className="primary" onClick={() => props.openPerson(mergedTarget.id)}>
          {mergedTarget.name} 님 기록 보기
        </button>
      </div>
    );
  }

  if (!person) {
    return (
      <div className="screen">
        <BackLink label="← 기록" fallback={props.back} />
        <h1>참가자를 찾을 수 없어요</h1>
        <p>지워졌거나 주소가 잘못 적혔을 수 있어요.</p>
        <button type="button" className="primary" onClick={props.back}>
          기록으로
        </button>
      </div>
    );
  }

  const tiers = playerTiersOf(snapshot);
  const scopeLabel = scopeLabelOf(snapshot, scope);
  const placement = standings.get(participantId) ?? {
    games: 0,
    done: false,
    title: null,
    grade: null,
  };
  const streaks = streakOf(results);
  const main = mainLine(detail.byPosition);
  const topRate = bestLine(detail.byPosition);
  // 다른 사람과 비교하는 지표는 누적 COMPARE_MIN_GAMES경기 이상인 사람끼리만(범위와 무관한 누적 기준).
  const cmp = compareMetrics(detail, standings);
  const lockedText = `누적 ${COMPARE_MIN_GAMES}경기부터 보여줘요 (지금 ${cmp.games}경기)`;
  const recent10 = recentResults({ results, ...streaks }, 10);

  const orderPairs = (pairs: PairTally[]) =>
    pairOrder === "games"
      ? pairs
      : [...pairs].sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games);

  const sortPairs = (order: "games" | "rate") => {
    rememberSynergy();
    rememberVersus();
    setPairOrder(order);
  };

  const pairList = (
    pairs: PairTally[],
    all: PairTally[],
    empty: string,
    which: "synergy" | "versus",
    list: RefObject<HTMLUListElement | null>,
  ) => {
    if (!cmp.ready) return <p className="hint">{lockedText}</p>;
    const rule = <p className="hint">누적 {COMPARE_MIN_GAMES}경기 이상인 사람만 보여줘요.</p>;
    if (pairs.length === 0) {
      return (
        <>
          {rule}
          <p className="hint">
            {all.length === 0 ? empty : `누적 ${COMPARE_MIN_GAMES}경기 이상인 상대가 아직 없어요.`}
          </p>
        </>
      );
    }
    const ordered = orderPairs(pairs);
    const open = pairsOpen[which];
    const listedPairs = open ? ordered : ordered.slice(0, PAIR_PREVIEW);
    const rest = ordered.length - listedPairs.length;
    return (
      <>
        {rule}
        <ul className="list list-card" ref={list}>
          {listedPairs.map((pair) => (
            <li key={pair.participantId} data-slide={pair.participantId}>
              <button
                type="button"
                className="list-row has-bar"
                onClick={() => props.openPerson(pair.participantId)}
              >
                <SeatMark name={nameOf(pair.participantId)} seat={tiers?.get(pair.participantId)} size="small" />
                <NameWithTier name={nameOf(pair.participantId)} seat={tiers?.get(pair.participantId)} />
                <span className="stat">
                  <RateLine tally={pair} />
                  {pair.games < SMALL_SAMPLE && <span className="tag">자료 적음</span>}
                </span>
                <RateBar wins={pair.wins} games={pair.games} small hued />
              </button>
            </li>
          ))}
        </ul>
        {rest > 0 && (
          <button
            type="button"
            className="link more"
            onClick={() => setPairsOpen({ ...pairsOpen, [which]: true })}
          >
            나머지 {rest}명 더 보기
          </button>
        )}
        {open && ordered.length > PAIR_PREVIEW && (
          <button
            type="button"
            className="link more"
            onClick={() => setPairsOpen({ ...pairsOpen, [which]: false })}
          >
            {PAIR_PREVIEW}명만 보기
          </button>
        )}
      </>
    );
  };

  const streak = streakText(detail.currentStreak) || "기록 없음";

  const pairTile = (pair: PairTally | null, sub: string, pool: PairTally[], badge: ReactNode = null) =>
    !cmp.ready ? (
      <span className="tile-sub">{lockedText}</span>
    ) : pair ? (
      <>
        <span className="tile-name-row">
          <button type="button" className="link name-link tile-link" onClick={() => props.openPerson(pair.participantId)}>
            {nameOf(pair.participantId)}
          </button>
          {badge}
        </span>
        <span className="tile-sub">
          {sub} <RateLine tally={pair} />
        </span>
        <RateBar wins={pair.wins} games={pair.games} small hued />
      </>
    ) : (
      <span className="tile-sub">
        {pool.length === 0
          ? `누적 ${COMPARE_MIN_GAMES}경기 이상인 상대가 아직 없어요`
          : `${SMALL_SAMPLE}경기 이상 기록이 없어요`}
      </span>
    );

  const lineTile = (picked: ReturnType<typeof mainLine>, none: string) =>
    picked ? (
      <>
        <strong>
          <PosLabel position={picked.position} />
        </strong>
        <span className="tile-sub">
          <RateLine tally={picked.tally} />
          {picked.tally.games < SMALL_SAMPLE ? " · 자료 적음" : ""}
        </span>
        <RateBar wins={picked.tally.wins} games={picked.tally.games} small hued />
      </>
    ) : (
      <span className="tile-sub">{none}</span>
    );

  const listed = detail.matches.slice(0, shown);
  // 라인 비중: 포지션 기록이 있는 경기 중 그 라인으로 뛴 몫.
  const positioned = POSITIONS.reduce((n, p) => n + (detail.byPosition[p]?.games ?? 0), 0);

  return (
    <div className="screen cols person-screen" ref={screen}>
      <SectionJump name={person.name} screen={screen} jumps={JUMPS} />
      <ScreenHead
        back={<BackLink label="← 기록" fallback={props.back} />}
        mark={<SeatMark name={person.name} seat={tiers?.get(participantId)} size="large" />}
        title={person.name}
        badge={person.status === "archived" && <span className="badge">보관</span>}
        desc={`${scopeLabel} 기록`}
        actions={
          <>
            {props.openGraphs && (
              <button type="button" className="secondary" onClick={() => props.openGraphs!(participantId)}>
                그래프 분석 보기
              </button>
            )}
            {props.openCompare && (
              <button type="button" className="secondary" onClick={() => props.openCompare!(participantId, undefined, scopeSuffix(scope))}>
                다른 사람과 비교
              </button>
            )}
          </>
        }
      />

      <FilterBar label="보기 조건">
        <ScopePicker
          snapshot={snapshot}
          scope={scope}
          onChange={(next) => {
            setScope(next);
            setShown(FIRST_PAGE);
          }}
        />
      </FilterBar>
      <ScopeBasis snapshot={snapshot} scope={scope} matches={joined} countPrefix="참여 " />

      <section className="card person-summary full" aria-label="요약">
        {/* 이름은 바로 위 화면 제목이라 되풀이하지 않는다. 두 칸이 저마다 무엇을 센 값인지 머리에 적는다(왼쪽 누적, 오른쪽 고른 범위). */}
        <h2 className="sr-only">요약 ({scopeLabel})</h2>
        <div className="profile-pair">
          <ProfileTier
            rating={rating && rating.games > 0 ? rating : null}
            standing={placement}
            placementGames={placementGames}
            title={placement.title && <TitleBadge name={placement.title} grade={placement.grade} />}
          />
          <div className="profile-rate">
            <p className="tile-label">전적 · {scopeLabel}</p>
            <div className="ps-hero">
              <RateRing wins={detail.summary.wins} games={detail.summary.games} />
              <div className="ps-main">
                {/* 승률 숫자는 바로 왼쪽 고리 가운데에 크게 있어 이 줄에서는 화면 읽기용으로만 둔다(고리는 aria-hidden).
                    같은 62%가 나란히 두 번 보이지 않게 하려는 것이고, 경기가 없으면 고리가 없으니 "기록 없음"을 그대로 쓴다. */}
                <p className="summary-line">
                  {detail.summary.games === 0 ? (
                    line(detail.summary)
                  ) : (
                    <>
                      <span className="sr-only">{rate(detail.summary)} · </span>
                      {detail.summary.wins}승 {detail.summary.losses}패 ({detail.summary.games}경기)
                    </>
                  )}
                </p>
                {recent10.length > 0 && (
                  <div className="ps-form">
                    <span className="tile-label">최근 {recent10.length}경기 (왼쪽이 최근)</span>
                    <FormDots results={recent10} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        {/* ─ 추이 두 장: 위 두 칸과 짝을 맞춰 왼쪽 MMR·오른쪽 승률. 좁으면 하나씩 쌓인다(.trend-pair) ─ */}
        {(trend.length >= 2 || detail.summary.games > 0 || (rating && rating.games >= 2)) && (
          <div className="trend-pair">
            {/* MMR 추이는 범위와 무관한 누적 기준이다(승률 추이는 고른 범위). 2경기부터 그린다. */}
            {rating && rating.games >= 2 && <RatingTrendLine points={ratingPoints} start={ratingOptions.start} now={rating.rating} />}
            {trend.length >= 2 ? (
              <TrendLine points={trend} />
            ) : detail.summary.games > 0 ? (
              // 옆(또는 위) MMR 그래프를 승률 추이로 오해하지 않게 함께 적는다(2026-11-08 화면 점검).
              <p className="hint">
                승률 추이는 {SMALL_SAMPLE + 1}경기부터 그려요{rating && rating.games >= 2 ? "(옆은 MMR 추이)" : ""}.
              </p>
            ) : null}
          </div>
        )}
      </section>

      {/* 요약은 핵심 지표 셋(승률·MMR·최근 10경기)만 두고, 라인·동료·이변·출석은 여기로 내렸다(CLAUDE.md 8절). */}
      {detail.summary.games > 0 && (
        <section className="full person-facts" aria-label="세부 기록">
          <h2>세부 기록</h2>
          <dl className="ps-tiles">
            <div>
              <dt className="tile-label">가장 많이 플레이한 라인</dt>
              <dd>{lineTile(main, "포지션 기록이 없어요")}</dd>
            </div>
            <div>
              <dt className="tile-label">가장 승률 높은 라인</dt>
              <dd>{lineTile(topRate, `라인별 ${SMALL_SAMPLE}경기부터 보여줘요`)}</dd>
            </div>
            <div>
              <dt className="tile-label">잘 맞는 동료</dt>
              <dd>
                {pairTile(
                  cmp.buddy,
                  "같은 팀일 때",
                  cmp.synergy,
                  combo && combo.partnerId === cmp.buddy?.participantId ? (
                    <ComboBadge title={`서로가 서로의 가장 잘 맞는 동료예요(두 사람 평균보다 +${combo.synergy}%p)`} />
                  ) : null,
                )}
              </dd>
            </div>
            <div>
              <dt className="tile-label">어려운 상대</dt>
              <dd>
                {/* 잘 맞는 동료의 콤비 배지와 짝을 맞춘 표식(엇갈린 칼). 이 타일은 라인과 무관한 상대 팀 전적이라
                    팀 짜기·경기 카드의 맞라인 "어려운 상대"와 고르는 사람이 다를 수 있다. */}
                {pairTile(
                  cmp.rival,
                  "상대일 때",
                  cmp.versus,
                  cmp.rival ? <RivalBadge title="상대 팀으로 만났을 때 승률이 가장 낮은 사람이에요(라인 무관)" /> : null,
                )}
              </dd>
            </div>
          </dl>
          {(upsets.upsetWins > 0 || upsets.underdogGames > 0) && (
            <p className="hint">
              이변 승 {upsets.upsetWins}회
              {upsets.underdogGames > 0 &&
                ` · 약팀일 때 승률 ${percentText(upsets.underdogWins, upsets.underdogGames)} (${upsets.underdogGames}경기)`}
            </p>
          )}
          {attendance && (
            <p className="hint">
              참석 {attendance.days}일 · 출석률 {percentText(attendance.days, attendance.eligibleDays)} · 연속{" "}
              {attendance.currentStreak}일 · 마지막 {formatDate(attendance.lastDate, snapshot.group.timezone)}
            </p>
          )}
          <Help>
            동료·상대는 누적 {COMPARE_MIN_GAMES}경기 이상인 사람 중 {SMALL_SAMPLE}경기 이상 함께하거나 만난
            사람에서 골라요. 가장 승률 높은 라인은 {SMALL_SAMPLE}경기 이상 뛴 라인 중에서 골라요. 승률은
            모두 {person.name} 기준이에요. 이변 승은 경기 직전 팀 평균 MMR(누적)이 상대보다 {UPSET_MMR_GAP}점 이상 낮은 팀으로 이긴
            경기이고, 약팀일 때 승률은 팀 평균 MMR이 상대보다 낮았던 경기의 승률이에요(모든 모임이 같은 점수 기준). 출석률은 처음 온 날부터 센 모임 날 중 온
            비율이에요. MMR은 시작 {ratingOptions.start}점에서 팀원·상대까지 감안해 전체 기록으로 계산하고, 3연승·3연패부터 그 경기를 더 무겁게 세어요(최대 1.5배). {RATING_TIER_HELP} 배치 중에는 티어를 붙이지 않아요.
          </Help>
        </section>
      )}

      {/* 참여 경기 목록은 맨 아래에 그대로 두고(카드가 커서 위에 두면 다른 구역이 묻힌다) 여기에는 한 줄씩만 둔다.
          두 단을 가로지르게 둔다. "최근" 칸에 넣으면 왼쪽 단이 길어져 진영별이 라인별 옆에서 밀려난다. */}
      {detail.matches.length > 0 && (
        <section className="full" aria-label="최근 경기">
          <h2>최근 경기</h2>
          <ul className="list list-card recent-strip">
            {detail.matches.slice(0, RECENT_PREVIEW).map((m) => {
              const seat = m.roster.find((r) => r.participantId === participantId);
              const won = seat !== undefined && seat.team === m.winnerTeam;
              return (
                <li key={m.id}>
                  <button type="button" className="list-row" onClick={() => props.openMatch(m.id)}>
                    <span>
                      {formatDate(m.playedAt, snapshot.group.timezone)} · {m.matchNo}경기
                    </span>
                    <span className="stat">
                      <span className={won ? "form-dot win" : "form-dot loss"}>{won ? "승" : "패"}</span>
                      {seat?.position ? ` · ${POSITION_LABEL[seat.position]}` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="page-actions">
            {/* 두 사람 비교의 "그날 경기"로 가장 최근 회차를 넘긴다. 회차가 없는 가져온 경기뿐이면 링크를 두지 않는다. */}
            {props.openCompare && lastSession && (
              <button
                type="button"
                className="link"
                onClick={() =>
                  props.openCompare!(participantId, undefined, `?session=${encodeURIComponent(lastSession.sessionId)}`)
                }
              >
                {formatDate(lastSession.startedAt, snapshot.group.timezone)} 경기를 함께 뛴 사람별로 보기 →
              </button>
            )}
            {detail.matches.length > RECENT_PREVIEW && (
              <button
                type="button"
                className="link"
                onClick={() => document.getElementById(MATCHES_ANCHOR)?.scrollIntoView({ block: "start" })}
              >
                참여 경기 전체 보기 ↓
              </button>
            )}
          </div>
        </section>
      )}

      <section aria-label="최근">
        <h2>최근</h2>
        <ul className="list list-card">
          <li className="list-row static has-bar">
            <span>최근 {detail.recent10.games}경기</span>
            <span className="stat">{line(detail.recent10)}</span>
            <WinLossBar
              wins={detail.recent10.wins}
              losses={detail.recent10.games - detail.recent10.wins}
            />
          </li>
          {detail.recent20.games > 10 && (
            <li className="list-row static has-bar">
              <span>최근 {detail.recent20.games}경기</span>
              <span className="stat">{line(detail.recent20)}</span>
              <WinLossBar
                wins={detail.recent20.wins}
                losses={detail.recent20.games - detail.recent20.wins}
              />
            </li>
          )}
          <li className="list-row static">
            <span>연속</span>
            <span className="stat">
              {streak} · 최다 {detail.longestWinStreak}연승 / {detail.longestLoseStreak}연패
            </span>
          </li>
        </ul>
      </section>

      <section className="person-lines" aria-label="라인별">
        <h2>라인별</h2>
        <ul className="list list-card">
          {POSITIONS.map((position) => {
            const tally = detail.byPosition[position];
            const share = tally && positioned > 0 ? tally.games / positioned : 0;
            return (
              <li key={position} className="list-row static has-bar">
                <PosLabel position={position} />
                <span className="stat">
                  {tally ? <RateLine tally={tally} /> : "기록 없음"}
                  {tally && tally.games < SMALL_SAMPLE && <span className="tag">자료 적음</span>}
                </span>
                {/* 기록 없는 라인은 빈 막대만 두고 숫자는 적지 않는다("0%"로 읽히지 않게). */}
                <span className="meters">
                  <span className="meter-label">비중</span>
                  <Meter value={share} tone="share" />
                  <span className="meter-value">{tally ? percentText(tally.games, positioned) : ""}</span>
                  <span className="meter-label">승률</span>
                  <RateBar wins={tally?.wins ?? 0} games={tally?.games ?? 0} hued />
                  <span className="meter-value">{tally ? <RateText tally={tally} /> : ""}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {detail.positionUnknown > 0 && (
          <p className="hint">포지션 기록이 없는 {detail.positionUnknown}경기는 제외했어요.</p>
        )}
      </section>

      <section aria-label="진영별">
        <h2>진영별</h2>
        <ul className="list list-card">
          <li className="list-row static has-bar">
            <span>
              블루
              <SideFewTag games={detail.bySide.blue.games} />
            </span>
            <span className="stat">{line(detail.bySide.blue)}</span>
            <RateBar wins={detail.bySide.blue.wins} games={detail.bySide.blue.games} tone="blue" />
          </li>
          <li className="list-row static has-bar">
            <span>
              레드
              <SideFewTag games={detail.bySide.red.games} />
            </span>
            <span className="stat">{line(detail.bySide.red)}</span>
            <RateBar wins={detail.bySide.red.wins} games={detail.bySide.red.games} tone="red" />
          </li>
        </ul>
        {detail.sideUnknown > 0 && (
          <p className="hint">진영 미상 {detail.sideUnknown}경기는 제외했어요.</p>
        )}
      </section>

      {/* 순서를 바꿀 목록이 있을 때만(누적 기준 미달이면 목록 대신 안내만 있다). */}
      {cmp.ready && (cmp.synergy.length > 1 || cmp.versus.length > 1) && (
        <div className="segmented" role="group" aria-label="시너지·상대 전적 순서">
          <button type="button" aria-pressed={pairOrder === "games"} onClick={() => sortPairs("games")}>
            경기 수순
          </button>
          <button type="button" aria-pressed={pairOrder === "rate"} onClick={() => sortPairs("rate")}>
            승률순
          </button>
        </div>
      )}

      <section aria-label="시너지">
        <h2>같은 팀일 때</h2>
        {pairList(cmp.synergy, detail.synergy, "같은 팀으로 한 경기가 없어요.", "synergy", synergyList)}
      </section>

      <section aria-label="상대 전적">
        <h2>상대 팀일 때</h2>
        {pairList(cmp.versus, detail.versus, "상대 팀으로 만난 경기가 없어요.", "versus", versusList)}
        <p className="hint">승률은 {person.name} 기준이에요. 경기 수가 적으면 우연일 수 있어요.</p>
      </section>

      {/* 영역 이름은 위 "상대 전적"(상대 팀일 때 목록)과 겹치지 않게 따로 둔다. */}
      <section aria-label="다른 플레이어와 비교">
        <h2>다른 플레이어와 비교</h2>
        <label className="inline-label">
          상대 고르기
          <select value={rival ?? ""} onChange={(e) => setRival(e.target.value || null)}>
            <option value="">고르기</option>
            {rivals.map((p) => (
              <option key={p.id} value={p.id}>
                {nameWithTierText(p.name, tiers?.get(p.id))}
              </option>
            ))}
          </select>
        </label>
        {rival && pair && (
          // PC에서는 전적 두 줄 옆에 두 사람 비교로 가는 큰 버튼을 나란히 둔다(링크 글자 하나로는 눈에 안 띈다는 요청, 2026-11-08).
          <>
          <p className="rival-who">
            <NameWithTier name={nameOf(rival)} seat={tiers?.get(rival)} />
          </p>
          <div className="rival-pane">
            {/* 전적 두 칸은 타일(이름표 위, 값 아래, 막대)로 나란히 두어 빈 공간을 줄인다. list/listitem 구조는 e2e·보조기기용으로 유지. */}
            <ul className="rival-tiles" aria-label={`${nameOf(rival)} 님과의 전적`}>
              <li className="rival-tile">
                <span className="tile-label">상대 팀으로</span>
                <span className="stat">
                  {pair.against.games === 0 ? (
                    "만난 적 없음"
                  ) : (
                    <RateLine tally={{ wins: pair.against.wins, games: pair.against.games }} />
                  )}
                </span>
                <RateBar wins={pair.against.wins} games={pair.against.games} small hued />
              </li>
              <li className="rival-tile">
                <span className="tile-label">같은 팀으로</span>
                <span className="stat">
                  {pair.together.games === 0 ? (
                    "같은 팀으로 뛴 적 없음"
                  ) : (
                    <RateLine tally={pair.together} />
                  )}
                </span>
                <RateBar wins={pair.together.wins} games={pair.together.games} small hued />
              </li>
            </ul>
            {props.openCompare && (
              <button
                type="button"
                className="secondary compare-cta"
                onClick={() => props.openCompare!(participantId, rival, scopeSuffix(scope))}
              >
                <strong>
                  {person.name} vs {nameOf(rival)} 비교 보기
                </strong>
                <span>라인별 승률 · 같은 팀 시너지 · 맞대결 경기를 나란히</span>
              </button>
            )}
          </div>
          </>
        )}
        <p className="hint">
          {person.name} 기준이에요. 결과가 확정된 경기만 세어요(라인 맞대결·두 사람 비교와 같은 기준).
        </p>
      </section>

      <section className="lane-rivals" aria-label="맞라인 상대">
        <h2>맞라인 상대</h2>
        {laneOpponents.length === 0 ? (
          <p className="hint">배치를 마친 상대와 포지션이 기록된 맞대결이 쌓이면 보여요.</p>
        ) : (
          <>
            <p className="hint">같은 라인에서 상대 팀으로 만난 경기만 세요({person.name} 기준). 배치 중인 상대는 빼요.</p>
            <ul className="list list-card">
              {lanePicks.map(({ position, hardest, easiest }) => (
                <li key={position} className="list-row static lane-rival-row">
                  <PosLabel position={position} />
                  {hardest || easiest ? (
                    <span className="chips">
                      {/* 어려운 쪽은 50% 미만, 쉬운 쪽은 50% 초과에서만 고르므로(laneRivalSummary) 하나만 있거나 둘 다 없을 수 있다. */}
                      {hardest && (
                        <span className="chip lane-chip hard">
                          가장 어려운 {nameOf(hardest.opponentId)} <SeatTier seat={tiers?.get(hardest.opponentId)} />{" "}
                          {percentText(hardest.wins, hardest.games)} ({hardest.games}경기)
                        </span>
                      )}
                      {easiest && (
                        <span className="chip lane-chip easy">
                          가장 쉬운 {nameOf(easiest.opponentId)} <SeatTier seat={tiers?.get(easiest.opponentId)} />{" "}
                          {percentText(easiest.wins, easiest.games)} ({easiest.games}경기)
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="hint">
                      {laneOpponents.some((r) => r.position === position && r.games >= LANE_RIVAL_MIN)
                        ? `${LANE_RIVAL_MIN}경기 이상 맞붙은 상대와는 승률이 반반이에요`
                        : `${LANE_RIVAL_MIN}경기 이상 맞붙은 상대가 아직 없어요`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <details>
              <summary>전체 보기 ({laneOpponents.length})</summary>
              <ul className="list">
                {laneOpponents.map((r) => (
                  <li key={`${r.position}:${r.opponentId}`}>
                    <button
                      type="button"
                      className="list-row has-bar"
                      onClick={() =>
                        props.openCompare
                          ? props.openCompare(participantId, r.opponentId, scopeSuffix(scope))
                          : props.openPerson(r.opponentId)
                      }
                    >
                      <NameWithTier
                        before={<><PosLabel position={r.position} /> </>}
                        name={nameOf(r.opponentId)}
                        seat={tiers?.get(r.opponentId)}
                      />
                      <span className="stat">
                        {r.wins}승 {r.losses}패 ({r.games}경기)
                      </span>
                      <RateBar wins={r.wins} games={r.games} small hued />
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </section>

      <section className="full" aria-label="참여 경기" id={MATCHES_ANCHOR}>
        <h2>
          참여 경기 ({scopeLabel}) · {detail.matches.length}경기
        </h2>
        {detail.matches.length === 0 ? (
          <p className="hint">이 범위에는 확정된 경기가 없어요.</p>
        ) : (
          <ul className="list match-cards">
            {listed.map((m) => (
              <MatchCard
                key={m.id}
                match={m}
                nameOf={nameOf}
                tiers={tiers}
                timeZone={snapshot.group.timezone}
                showDate
                focusId={participantId}
                onOpen={() => props.openMatch(m.id)}
                seriesBadge={seriesBadge(m.id)}
                upset={expectation.get(m.id)?.upset}
                laneRivals={hardestByLane}
                onPerson={props.openPerson}
              />
            ))}
          </ul>
        )}
        {detail.matches.length > listed.length && (
          <button type="button" className="link more" onClick={() => setShown(shown + PAGE)}>
            나머지 {detail.matches.length - listed.length}경기 중{" "}
            {Math.min(PAGE, detail.matches.length - listed.length)}경기 더 보기
          </button>
        )}
        {/* 경기 카드 버튼보다 뒤에 둔다(목록의 첫 버튼은 늘 경기 카드). */}
        {detail.matches.length > 0 && (
          <p className="hint csv-row">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                downloadText(
                  csvFileName("내전기록", snapshot, [person.name]),
                  personMatchesCsv(snapshot, participantId, detail.matches),
                )
              }
            >
              CSV 내려받기
            </button>
            <span>
              {scopeLabel} 참여 경기 {detail.matches.length}경기
            </span>
          </p>
        )}
      </section>
    </div>
  );
}
