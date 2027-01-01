import { useMemo } from "react";
import {
  ACTIVE_WINDOW,
  HOT_STREAK_MIN,
  lineRanking,
  newestFirst,
  personForms,
  rankAndSearch,
  RECENT_FORM_GAMES,
  recentResults,
  streakText,
  trends,
} from "../../shared/insights";
import { isCounted, placementGamesOf, ratePercent } from "../../shared/stats";
import type { MatchView, Snapshot, Team } from "../../shared/types";
import { useChampionNames } from "../championNames";
import { NameWithTier, playerTiersOf, SeatMark, SeatTier, type PlayerTiers } from "../seatTier";
import { ChampionPortrait } from "../championPortrait";
import { formatDate, formatTime, knownSideOf, nameMap, rankClass, rateHueText, rateText, resultLine, sideColorOf, standingsOf, teamName, teamRoster } from "../format";
import { MatchCard, MatchScoreboard, useExpectations } from "../matchCard";
import { seriesScoreOfMatch, useSeriesBadges } from "../seriesPanel";
import { DataTable, type TableColumn } from "../dataTable";
import { CountUp, rise, useSeenCards } from "../motionParts";
import { FormDots } from "../rateMeters";
import { StandingNote } from "../rankBadges";
import { useMediaQuery } from "../screenKit";
import "../styles/19-dashboard.css";

/** 결과를 저장한 경기가 없을 때(모임 링크·예시의 요약 탭). 무엇이 쌓이는지만 짧게 알려준다.
 *  운영자 오늘 화면은 이 패널 대신 "지금 할 일" 안내 하나만 둔다(Today.tsx). */
function DashboardEmpty() {
  return (
    <section className="card dash-empty" aria-label="기록 요약 안내">
      <h2>기록이 쌓이면 여기에</h2>
      <ul className="dash-empty-list">
        <li>최근 경기 5개 — 양 팀 명단과 이긴 팀</li>
        <li>승률 상위 5명 — 배치를 마친 사람 먼저</li>
        <li>요즘 흐름 — 3연승 이상 이어가는 사람, 최근 10경기 승률</li>
      </ul>
      <p className="hint">경기 결과를 저장하면 바로 채워져요.</p>
    </section>
  );
}

/** 홈에 보여주는 최근 경기·랭킹 수. */
const RECENT_MATCHES = 5;
const TOP_PEOPLE = 5;
/** 이전 경기 표의 초상화 폭(px). 경기 카드와 같은 크기다. */
const TABLE_PORTRAIT_SIZE = 24;
/**
 * "기록 전체 보기"·"승률 순위 전체"가 여는 기록 화면의 범위. 이 요약은 전체 누적이라 범위를 꼭 적는다.
 * 빼면 기록 화면은 오늘 경기가 있는 날 "오늘"로 열려 위 목록과 다른 사람·순서가 나온다(recordsView.tsx readRecordsView).
 */
const ALL_RECORDS_QUERY = "?scope=all";

/**
 * 홈 아래쪽 요약: 최근 경기 5개, 승률 상위 5명(전체 누적), 요즘 흐름(연승 중·최근 10경기 승률).
 * 운영자 홈과 모임 링크의 요약 화면이 같이 쓴다. 확정 경기가 없으면 안내 한 줄만 낸다.
 * 요약 탭(headline)에서는 가장 최근 확정 경기를 전광판(MatchScoreboard)으로 크게 올리고 나머지를 "이전 경기"로 둔다.
 * 운영자 홈은 위에 오늘의 결과가 따로 있어 전광판을 두지 않는다.
 * PC(1200px 이상)는 2단: 왼쪽 넓은 단(.dash-main)에 전광판과 이전 경기 표(한 경기 한 줄), 오른쪽 좁은 단(.dash-grid)에
 * 승률 상위·요즘 흐름. 좁은 화면은 한 단으로 쌓고 이전 경기는 경기 카드 모양이다(표의 다섯 명 칸이 들어갈 폭이 없다).
 */
export function Dashboard(props: {
  snapshot: Snapshot;
  openMatch: (id: string) => void;
  openPerson: (id: string) => void;
  /** 기록 화면을 연다. query("?scope=all")를 경로 뒤에 그대로 붙인다. */
  openRanking: (query: string) => void;
  /** 위에서 이미 보여준 경기(오늘의 결과)는 최근 경기에서 뺀다. */
  skipIds?: ReadonlySet<string>;
  /** 가장 최근 확정 경기를 전광판으로 올린다(조회·예시 요약 탭). */
  headline?: boolean;
}) {
  const { snapshot, skipIds } = props;
  const screen = useSeenCards<HTMLDivElement>(".rank-lead");
  const nameOf = useMemo(() => nameMap(snapshot), [snapshot]);
  const tiers = playerTiersOf(snapshot);
  const seriesBadge = useSeriesBadges(snapshot);
  const expectation = useExpectations(snapshot);
  const counted = useMemo(() => snapshot.matches.filter(isCounted), [snapshot]);
  // 전광판은 확정 경기만 올린다(결과 미입력·제외 경기는 크게 걸 승패가 없다). 그보다 새 미확정 경기는 아래 카드에 남는다.
  // 전광판까지 합쳐 최근 경기 RECENT_MATCHES개다.
  const { headline, olderOnly, recent } = useMemo(() => {
    const newest = newestFirst(snapshot.matches.filter((m) => m.state !== "canceled" && !skipIds?.has(m.id)));
    const top = props.headline ? (newest.find(isCounted) ?? null) : null;
    return {
      headline: top,
      // 전광판 경기보다 새 미확정 경기가 아래 목록에 있으면 그 목록을 "이전 경기"라고 부를 수 없다.
      olderOnly: top !== null && newest[0] === top,
      recent: newest.filter((m) => m !== top).slice(0, top ? RECENT_MATCHES - 1 : RECENT_MATCHES),
    };
  }, [snapshot, skipIds, props.headline]);
  const championName = useChampionNames(headline ? [headline, ...recent] : recent);
  const headlineSeries = useMemo(() => (headline ? seriesScoreOfMatch(snapshot, headline) : null), [snapshot, headline]);
  const placement = useMemo(() => standingsOf(snapshot), [snapshot]);
  const placementGames = placementGamesOf(snapshot.group.settings);
  const top = useMemo(
    () =>
      rankAndSearch(lineRanking(snapshot.matches, null), placement, nameOf, "rate", "").ranked.slice(
        0,
        TOP_PEOPLE,
      ),
    [snapshot, placement, nameOf],
  );
  const forms = useMemo(() => personForms(snapshot.matches), [snapshot]);
  const flow = useMemo(() => trends(snapshot.matches, nameOf), [snapshot, nameOf]);
  const wide = useMediaQuery("(min-width: 1200px)");

  if (counted.length === 0) return <DashboardEmpty />;

  return (
    <div className="dashboard" ref={screen}>
      <div className="dash-main">
        {headline && (
          <MatchScoreboard
            match={headline}
            nameOf={nameOf}
            tiers={tiers}
            timeZone={snapshot.group.timezone}
            onOpen={() => props.openMatch(headline.id)}
            onPerson={props.openPerson}
            series={headlineSeries}
            upset={expectation.get(headline.id)?.upset}
            championName={championName}
          />
        )}
        {recent.length > 0 && (
          <section className="dash-recent rise" style={rise(2)} aria-label={olderOnly ? "이전 경기" : "최근 경기"}>
            <div className="section-head">
              <h2>{olderOnly ? "이전 경기" : "최근 경기"}</h2>
              <button type="button" className="link" onClick={() => props.openRanking(ALL_RECORDS_QUERY)}>
                기록 전체 보기
              </button>
            </div>
            {wide ? (
              <RecentMatchTable
                matches={recent}
                nameOf={nameOf}
                tiers={tiers}
                timeZone={snapshot.group.timezone}
                openMatch={props.openMatch}
                seriesBadge={seriesBadge}
                upset={(id) => expectation.get(id)?.upset === true}
                championName={championName}
              />
            ) : (
              <ul className="list match-cards">
                {recent.map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    nameOf={nameOf}
                    tiers={tiers}
                    timeZone={snapshot.group.timezone}
                    showDate
                    onOpen={() => props.openMatch(m.id)}
                    seriesBadge={seriesBadge(m.id)}
                    upset={expectation.get(m.id)?.upset}
                    onPerson={props.openPerson}
                    championName={championName}
                  />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <div className="dash-grid">
        {/* MMR 랭킹 화면의 1위와 다를 수 있어 제목에 승률 순서라고 밝힌다. */}
        <section aria-label="승률 상위">
          <div className="section-head">
            <h2>승률 상위 {top.length}명 (전체)</h2>
            <button type="button" className="link" onClick={() => props.openRanking(ALL_RECORDS_QUERY)}>
              승률 순위 전체
            </button>
          </div>
          <p className="sub-head">칭호와 배치는 누적 기준</p>
          <ul className="list list-card dash-rank-list">
            {top.map((r, place) => place === 0 ? (
              // 1위는 이 화면의 주인공이라 이름과 승률을 크게 따로 짠다. 나머지 넷은 한 줄씩이다.
              <li key={r.participantId} className="rise">
                <button type="button" className="list-row rank-lead" onClick={() => props.openPerson(r.participantId)}>
                  <SeatMark name={r.name} seat={tiers?.get(r.participantId)} size="large" />
                  <span className="rank-lead-name">
                    <span className={rankClass(r.rank)}>{r.rank}</span> <span className="rank-person">{r.name}</span>
                  </span>
                  <span className={`rank-lead-rate ${rateHueText(r.wins, r.games)}`}>
                    <CountUp value={ratePercent(r.wins, r.games)} suffix="%" />
                  </span>
                  <span className="rank-lead-record">
                    {r.wins}승 {r.games - r.wins}패 ({r.games}경기)
                  </span>
                  <span className="rank-lead-note hint">
                    <span>
                      <SeatTier seat={tiers?.get(r.participantId)} marked />{" "}
                      <StandingNote standing={placement.get(r.participantId)} placementGames={placementGames} compact basisInHeading />
                    </span>
                    <FormDots results={recentResults(forms.get(r.participantId))} />
                  </span>
                </button>
              </li>
            ) : (
              <li key={r.participantId} className="rise" style={rise(place)}>
                <button
                  type="button"
                  className="list-row rank-row"
                  onClick={() => props.openPerson(r.participantId)}
                >
                  <SeatMark name={r.name} seat={tiers?.get(r.participantId)} />
                  <span className="rank-main">
                    <span className="rank-name">
                      <span className={rankClass(r.rank)}>{r.rank}</span>{" "}
                      <span className="rank-person">{r.name}</span>
                    </span>
                    <span className="form-line">
                      {/* 이름 줄에 두면 360px에서 네 글자 이름이 잘린다. */}
                      <SeatTier seat={tiers?.get(r.participantId)} marked />
                      <FormDots results={recentResults(forms.get(r.participantId))} />
                    </span>
                  </span>
                  <span className="stat">
                    <span className={rateHueText(r.wins, r.games)}>
                      {rateText(r.wins, r.games)}
                    </span>{" "}
                    · {r.wins}승 {r.games - r.wins}패 ({r.games}경기)
                    <br />
                    <span className="hint">
                      <StandingNote standing={placement.get(r.participantId)} placementGames={placementGames} compact basisInHeading />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="home-flow" aria-label="요즘 흐름">
          <h2>요즘 흐름</h2>
          <h3 className="sub-head">{HOT_STREAK_MIN}연승 이상 이어가는 중</h3>
          {flow.hotStreaks.length === 0 ? (
            <p className="hint">지금 {HOT_STREAK_MIN}연승 이상인 사람이 없어요.</p>
          ) : (
            <ul className="list list-card">
              {flow.hotStreaks.map((row, i) => (
                <li key={row.participantId} className="rise" style={rise(i)}>
                  <button
                    type="button"
                    className="list-row"
                    onClick={() => props.openPerson(row.participantId)}
                  >
                    <SeatMark name={nameOf(row.participantId)} seat={tiers?.get(row.participantId)} size="small" />
                    <NameWithTier name={nameOf(row.participantId)} seat={tiers?.get(row.participantId)} marked />
                    <span className="stat">
                      <strong className="streak win">{streakText(row.streak)}</strong>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <h3 className="sub-head">최근 {RECENT_FORM_GAMES}경기 승률</h3>
          {flow.recentBest.length === 0 ? (
            <p className="hint">최근 {RECENT_FORM_GAMES}경기를 채운 사람이 아직 없어요.</p>
          ) : (
            <ul className="list list-card">
              {flow.recentBest.map((row, i) => (
                <li key={row.participantId} className="rise" style={rise(i)}>
                  <button
                    type="button"
                    className="list-row"
                    onClick={() => props.openPerson(row.participantId)}
                  >
                    <SeatMark name={nameOf(row.participantId)} seat={tiers?.get(row.participantId)} size="small" />
                    <NameWithTier name={nameOf(row.participantId)} seat={tiers?.get(row.participantId)} marked />
                    <span className="stat">
                      <span className={rateHueText(row.recent.wins, row.recent.games)}>
                        {rateText(row.recent.wins, row.recent.games)}
                      </span>{" "}
                      · {row.recent.wins}승 {row.recent.games - row.recent.wins}패 ({row.recent.games}경기)
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">
            모임의 최근 {ACTIVE_WINDOW}경기에 나온 사람만 봐요. 최근 승률은 {RECENT_FORM_GAMES}경기를
            채운 사람만 넣어요. 결과 미입력·전적 제외 경기는 세지 않아요.
          </p>
        </section>
      </div>
    </div>
  );
}

/**
 * 결과 글자("블루팀 승"/"레드팀 승")의 색. 진영 미상 경기도 글자가 블루팀·레드팀이므로 그 이름의 색을 따른다
 * (matchTone은 실제 진영을 아는 경기만 칠한다). 확정 전·제외 경기는 resultLine이 상태 글자라 색을 두지 않는다.
 */
function resultTone(match: MatchView): "blue" | "red" | "none" {
  if (match.state !== "confirmed" || !match.winnerTeam) return "none";
  return sideColorOf(match.winnerTeam, match.teamASide);
}

/** 표의 블루 칸·레드 칸에 놓을 팀. 진영을 모르는 경기는 팀 A를 블루 칸에 둔다(teamName 규칙: A는 블루팀). */
function teamInColumn(match: MatchView, column: "blue" | "red"): Team {
  const aSide = knownSideOf("A", match.teamASide);
  if (aSide === null) return column === "blue" ? "A" : "B";
  return aSide === column ? "A" : "B";
}

/**
 * 이전 경기 표(PC): 한 경기 한 줄. 번호 · 일시(시리즈·이변 표시) · 결과 · 블루 다섯 · 레드 다섯.
 * 줄 아무 데나 누르면 경기 상세(번호 칸 버튼이 키보드 길). 이긴 팀 칸은 굵게, 진 팀은 흐리게.
 * 팀 칸은 윗줄에 팀 이름, 아랫줄에 다섯 이름을 한 줄로 둔다. 이름 앞에 팀 이름을 붙이면 3명·2명으로 꺾였다.
 * 이름은 버튼이 아니라 글자다: 이름마다 44px 누르는 칸을 두면 다섯 이름이 두 줄로 꺾여 줄이 100px 넘게 높아졌다.
 * 줄 전체(48px 이상)가 누르는 영역이고, 개인 통계는 경기 상세의 이름이나 오른쪽 랭킹에서 연다.
 * 챔피언을 기록한 사람은 이름 위에 초상화를 둔다. 옆에 두면 다섯 이름이 한 줄에 들어가지 않는다.
 * 메모는 없는 경기가 많아 칸을 두지 않는다(빈 칸이 줄줄이 생긴다). 경기 상세에서 본다.
 */
function RecentMatchTable(props: {
  matches: readonly MatchView[];
  nameOf: (id: string) => string;
  tiers: PlayerTiers;
  timeZone: string;
  openMatch: (id: string) => void;
  seriesBadge: (id: string) => string | null;
  upset: (id: string) => boolean;
  championName: (key: string) => string;
}) {
  const team = (column: "blue" | "red"): TableColumn<MatchView> => ({
    key: column,
    label: column === "blue" ? "블루" : "레드",
    className: `rm-team rm-${column}`,
    cell: (m) => {
      const t = teamInColumn(m, column);
      const won = m.state === "confirmed" && m.winnerTeam ? m.winnerTeam === t : null;
      return (
        <span className={won === null ? "rm-cell" : won ? "rm-cell is-win" : "rm-cell is-loss"}>
          <span className="rm-team-name">{teamName(t, m.teamASide)}</span>
          <span className="rm-names">
            {teamRoster(m, t).map((entry) => (
              <span
                key={entry.participantId}
                className="rm-name"
                title={(entry.champion && props.championName(entry.champion)) || undefined}
              >
                {entry.champion && <ChampionPortrait championKey={entry.champion} size={TABLE_PORTRAIT_SIZE} />}
                {props.nameOf(entry.participantId)}
                <SeatTier seat={props.tiers?.get(entry.participantId)} />
              </span>
            ))}
          </span>
        </span>
      );
    },
  });
  const columns: TableColumn<MatchView>[] = [
    {
      key: "no",
      label: "경기",
      num: true,
      cell: (m) => (
        <button
          type="button"
          className="link rm-open"
          onClick={(e) => {
            e.stopPropagation();
            props.openMatch(m.id);
          }}
        >
          {m.matchNo}
        </button>
      ),
    },
    {
      key: "when",
      label: "일시",
      className: "rm-when",
      cell: (m) => {
        const series = props.seriesBadge(m.id);
        return (
          <>
            <span className="rm-date">{formatDate(m.playedAt, props.timeZone)}</span>
            <span className="rm-date">{formatTime(m.playedAt, props.timeZone)}</span>
            {(series || props.upset(m.id)) && (
              <span className="rm-tags">
                {props.upset(m.id) && <span className="series-badge">이변</span>}
                {series && <span className="series-badge">{series}</span>}
              </span>
            )}
          </>
        );
      },
    },
    {
      key: "result",
      label: "결과",
      className: "rm-result",
      cell: (m) => <span className={`rm-tone tone-${resultTone(m)}`}>{resultLine(m)}</span>,
    },
    team("blue"),
    team("red"),
  ];
  return (
    <DataTable
      caption="이전 경기"
      className="recent-table"
      columns={columns}
      rows={props.matches}
      rowKey={(m) => m.id}
      onRowClick={(m) => props.openMatch(m.id)}
      rowClass={(m) => (m.state === "excluded" ? "is-excluded" : "")}
    />
  );
}
