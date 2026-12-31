import { useMemo, type ReactNode } from "react";
import { hardestLaneRivals, laneRivalMeetings, type HardestLaneRivals } from "../shared/headToHead";
import { memoOneLine } from "../shared/memo";
import { ratingOptionsOf } from "../shared/rating";
import { isCounted } from "../shared/stats";
import { POSITIONS, TEAMS, type MatchView, type Snapshot, type Team } from "../shared/types";
import { matchExpectations, UPSET_MMR_GAP, type MatchExpectation } from "../shared/upset";
import {
  formatDate,
  formatTime,
  knownSideOf,
  sideColorOf,
  matchTone,
  POSITION_LABEL,
  resultLine,
  SIDE_LABEL,
  standingsOf,
  teamName,
  teamRoster,
} from "./format";
import { ChampionPortrait } from "./championPortrait";
import { rise } from "./motionParts";
import { laneRivalTitle, RivalBadge, RivalMark } from "./rankBadges";
import { PosLabel } from "./roleIcon";
import { SeatMark, SeatTier, type PlayerTiers } from "./seatTier";

/**
 * 이변 배지의 뜻. 마우스를 올리면 풍선(title)으로, 화면 읽기 프로그램에는 배지 안 숨은 글로 전한다
 * (title만으로는 터치·화면 읽기 프로그램에 닿지 않는다). 기준은 모든 모임이 같은 점수다(upset.ts UPSET_MMR_GAP).
 */
/** 기록 카드 이름 위 초상화 폭(px). 폰에서 이름 칸이 54px이라 그보다 작아야 하고, 다른 화면 초상화(24~44px) 중 가장 작은 값에 맞췄다. */
const CARD_PORTRAIT_SIZE = 24;
/** 전광판 초상화 폭(px). 대신하는 작은 선수 문양(.player-mark.small)과 같아야 두 팀의 이름이 한 줄로 선다. */
const SCOREBOARD_PORTRAIT_SIZE = 28;

const UPSET_BADGE_TITLE = `팀 평균 MMR이 ${UPSET_MMR_GAP}점 이상 낮은 팀이 이겼어요`;

/**
 * 경기 카드. 기록 목록·홈·개인 통계·비교가 함께 쓴다.
 * - 맨 위 줄(경기 번호·결과·시각)이 경기 상세로 가는 버튼이고, 카드의 빈 곳을 눌러도 같은 곳으로 간다.
 * - 이름은 따로 누를 수 있는 버튼이며 그 사람의 개인 통계로 간다.
 * - 두 팀은 한 줄씩(위: 팀 A, 아래: 팀 B). 포지션이 모두 있으면 라인 순서로 칸을 맞추고 위에 라인 이름을 둔다.
 *   줄 머리는 "블루"/"레드". 진영을 모르는 경기도 A 블루·B 레드로 부른다(팀 이름 규칙 teamName과 같다).
 * - 색: 전체 목록은 이긴 팀의 진영, 개인 화면(focusId)은 그 사람의 승·패. 미확정·진영 미상은 색 없음.
 *   승·패는 글자로도 적어 색만으로 구분하지 않는다.
 */
export function MatchCard(props: {
  match: MatchView;
  nameOf: (id: string) => string;
  /** 이름 아래에 붙일 지금 내전 티어(seatTier.tsx playerTiersOf). */
  tiers: PlayerTiers;
  timeZone: string;
  onOpen: () => void;
  onPerson: (id: string) => void;
  /** 개인 화면: 이 사람의 승패로 색을 입히고 이름을 강조한다. */
  focusId?: string | null;
  /** 비교 화면: 함께 강조할 사람들. */
  highlightIds?: readonly string[];
  /** 날짜를 함께 쓸지(오늘 목록에서는 시각만). */
  showDate?: boolean;
  /** 카드 머리 오른쪽에 둘 동작(예: 결과 입력). */
  action?: ReactNode;
  /** 이 경기가 속한 시리즈의 짧은 표시(예: "결승 · 2:1"). 없으면 배지를 그리지 않는다. */
  seriesBadge?: string | null;
  /** 이변 경기면 "이변" 배지를 붙인다(src/shared/upset.ts, useExpectations). */
  upset?: boolean;
  /**
   * 있으면(기록 화면) 같은 라인에 마주 선 "어려운 상대"를 이변 배지 줄에 적는다(useLaneRivals).
   * 이름 칸은 폰에서 54px이라 배지를 넣을 자리가 없어 카드 위 줄에 "탑 ○○"로 모은다.
   */
  laneRivals?: HardestLaneRivals;
  /**
   * 기록 화면만 true: 배지 대신 마크 + "맞라이너가 어려워하는 상대 탑 ○○, 원딜 ○○"로 풀어 쓴다(2026-11-27 사용자 요청,
   * 기록 화면에서만). 검색·개인 통계 카드는 예전 배지 그대로다.
   */
  spellOutRivals?: boolean;
  /**
   * 있으면(기록·오늘·요약 화면) 챔피언을 기록한 사람의 이름 위에 초상화를 둔다. 검색·개인 기록·비교는 전적을 보는
   * 화면이라 두지 않는다(2026-12-30 사용자 결정). 챔피언 목록(src/shared/champions.ts)을 이 카드를 쓰는 모든 화면 조각에
   * 싣지 않으려고 이름 함수를 부르는 화면에서 받는다(MatchTeams의 championName과 같은 까닭). 이름은 화면 읽기 글과
   * title로만 전하고, 아직 못 받아 빈 글자여도(championNames.ts) 초상화는 그린다.
   */
  championName?: (key: string) => string;
  /** 있으면(기록 화면) 목록이 열릴 때 이 순번대로 차례로 올라온다. */
  order?: number;
}) {
  const { match, nameOf, focusId } = props;
  const rivals = props.laneRivals ? laneRivalMeetings(match.roster, props.laneRivals) : [];
  const rivalsTitle = `${rivals
    .map((r) => `${nameOf(r.strongId)}: ${laneRivalTitle(r.position, nameOf(r.weakId), r.rival)}`)
    .join(" / ")} (${LANE_RIVAL_BASIS})`;
  const confirmed = isCounted(match);
  const me = focusId ? (match.roster.find((r) => r.participantId === focusId) ?? null) : null;
  const myWin = me && confirmed ? me.team === match.winnerTeam : null;
  const tone = focusId ? (myWin === null ? "none" : myWin ? "win" : "loss") : matchTone(match);
  const withPositions = match.roster.length > 0 && match.roster.every((r) => r.position !== null);
  const highlight = new Set(props.highlightIds ?? []);
  if (focusId) highlight.add(focusId);
  const when = `${props.showDate ? `${formatDate(match.playedAt, props.timeZone)} ` : ""}${formatTime(match.playedAt, props.timeZone)}`;

  return (
    <li
      className={`match-card match-row tone-${tone}${match.state === "excluded" ? " is-excluded" : ""}${props.order === undefined ? "" : " rise"}`}
      style={props.order === undefined ? undefined : rise(props.order)}
      data-match-id={match.id}
    >
      <div className="mc-head">
        <button type="button" className="mc-main" onClick={props.onOpen}>
          <span className="mc-title">
            {myWin !== null && (
              <span className={myWin ? "mc-result result-win" : "mc-result result-loss"}>
                {myWin ? "승" : "패"}
              </span>
            )}
            <span>
              {match.matchNo}경기 · {resultLine(match)}
            </span>
          </span>
          <span className="mc-when">{when}</span>
        </button>
        {props.action && <span className="mc-action">{props.action}</span>}
      </div>
      {(props.seriesBadge || props.upset || match.memo || rivals.length > 0) && (
        // 시리즈·이변·어려운 상대 배지와 메모 한 줄(넘치면 말줄임). 메모는 글자로만 그린다(HTML로 해석하지 않음).
        <p className="mc-extra">
          {props.upset && (
            <span className="series-badge" data-tip={UPSET_BADGE_TITLE}>
              이변<span className="sr-only">: {UPSET_BADGE_TITLE}</span>
            </span>
          )}
          {rivals.length > 0 &&
            (props.spellOutRivals ? (
              // 배지(칭호처럼 보임) 대신 마크 + 풀어 쓴 글. 라인이 둘 이상이면 "탑 ○○, 원딜 ○○"로 잇고,
              // 좁은 폰에서는 라인 단위로 다음 줄에 내려간다(이름을 말줄임하지 않음).
              <span className="mc-rivals spelled" title={rivalsTitle}>
                <span className="mc-rivals-label">
                  <RivalMark />
                  {LANE_RIVAL_LABEL}
                </span>
                <span className="mc-rivals-who">
                  {rivals.map((r, i) => (
                    <span key={r.position} className="mc-rival">
                      {POSITION_LABEL[r.position]} {nameOf(r.strongId)}
                      {i < rivals.length - 1 && ","}
                    </span>
                  ))}
                </span>
              </span>
            ) : (
              <span className="mc-rivals">
                <RivalBadge title={rivalsTitle} />
                <span className="mc-rivals-who">
                  {rivals.map((r) => `${POSITION_LABEL[r.position]} ${nameOf(r.strongId)}`).join(" · ")}
                </span>
              </span>
            ))}
          {props.seriesBadge && <span className="series-badge">{props.seriesBadge}</span>}
          {match.memo && (
            <span className="mc-memo" title={match.memo}>
              <span className="mc-memo-label">메모</span> 
              {memoOneLine(match.memo)}
            </span>
          )}
        </p>
      )}
      <div className={withPositions ? "mc-grid with-pos" : "mc-grid"}>
        {withPositions && (
          <div className="mc-roles" aria-hidden="true">
            <span />
            {POSITIONS.map((p) => (
              <span key={p} className="mc-role">
                <PosLabel position={p} />
              </span>
            ))}
          </div>
        )}
        {TEAMS.map((team) => (
          <TeamLine
            key={team}
            match={match}
            team={team}
            nameOf={nameOf}
            tiers={props.tiers}
            highlight={highlight}
            onPerson={props.onPerson}
            withPositions={withPositions}
            championName={props.championName}
          />
        ))}
      </div>
    </li>
  );
}

function TeamLine(props: {
  match: MatchView;
  team: Team;
  nameOf: (id: string) => string;
  tiers: PlayerTiers;
  highlight: ReadonlySet<string>;
  onPerson: (id: string) => void;
  withPositions: boolean;
  championName?: (key: string) => string;
}) {
  const { match, team } = props;
  const confirmed = isCounted(match);
  const won = confirmed ? match.winnerTeam === team : null;
  const side = sideColorOf(team, match.teamASide);
  const label = `${teamName(team, match.teamASide)}${won === null ? "" : won ? " 승리" : " 패배"}`;
  return (
    <div
      className={won === null ? "mc-team" : won ? "mc-team is-win" : "mc-team is-loss"}
      role="group"
      aria-label={label}
    >
      <span className="mc-team-label" aria-hidden="true">
        <span className={`mc-team-name side-${side}`}>{SIDE_LABEL[side]}</span>
        {won !== null && <span className="mc-team-result">{won ? "승" : "패"}</span>}
      </span>
      {teamRoster(match, team).map((entry) => {
        const name = props.nameOf(entry.participantId);
        const position = entry.position ? POSITION_LABEL[entry.position] : null;
        const champion = props.championName ? entry.champion : undefined;
        const championLabel = champion && props.championName!(champion);
        const who = position && !props.withPositions ? `${position} ${name}` : name;
        return (
          <button
            key={entry.participantId}
            type="button"
            className={`mc-name${props.highlight.has(entry.participantId) ? " is-me" : ""}${champion ? " with-champ" : ""}`}
            title={championLabel ? `${who} · ${championLabel}` : who}
            onClick={() => props.onPerson(entry.participantId)}
          >
            {champion && <ChampionPortrait championKey={champion} size={CARD_PORTRAIT_SIZE} />}
            <span className="mc-who">
              <span className="mc-name-text">{name}</span>
              <SeatTier seat={props.tiers?.get(entry.participantId)} />
            </span>
            {championLabel && <span className="sr-only"> 챔피언 {championLabel}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * 요약 화면 맨 위의 전광판(2026-11-10 시안 "중계 화면"): 가장 최근 확정 경기 하나를 크게 보여 준다.
 * 경기 카드(MatchCard)와 같은 약속을 지킨다: 머리 줄이 경기 상세로 가는 버튼이고 빈 곳을 눌러도 같은 곳,
 * 이름은 개인 통계 버튼, 팀마다 "블루팀 승리" 같은 이름의 group.
 * - 왼쪽은 블루, 오른쪽은 레드. 진영을 모르면 팀 A가 왼쪽 블루, B가 오른쪽 레드다(teamName 규칙).
 * - 포지션이 모두 있으면 가운데 라인 칸을 두고 라인끼리 마주 세운다. 없으면 라인 칸 없이 두 줄로만 나눈다.
 *   라인 칸은 두 팀 group 사이에 따로 두어(읽지 않음) 팀 group 안에는 그 팀 이름만 들어간다.
 * - 가운데 숫자는 시리즈 점수(seriesScoreOfMatch)이고, 시리즈가 아니면 숫자 없이 승패만 쓴다.
 * - 챔피언을 기록한 사람은 선수 문양 자리에 초상화가 온다. 크기가 같아 이름 칸 폭은 그대로다.
 */
export function MatchScoreboard(props: {
  match: MatchView;
  nameOf: (id: string) => string;
  /** 이름 아래에 붙일 지금 내전 티어(seatTier.tsx playerTiersOf). */
  tiers: PlayerTiers;
  timeZone: string;
  onOpen: () => void;
  onPerson: (id: string) => void;
  /** 이 경기의 시리즈 이름과 팀별 시리즈 승수. 없으면 가운데 숫자를 그리지 않는다. */
  series: { title: string; wins: Record<Team, number> } | null;
  upset?: boolean;
  championName: (key: string) => string;
}) {
  const { match, series } = props;
  // 팀 A가 레드인 경기만 B를 왼쪽에 둔다(블루가 늘 왼쪽). 진영 미상은 A가 왼쪽.
  const [left, right]: [Team, Team] = knownSideOf("A", match.teamASide) === "red" ? ["B", "A"] : ["A", "B"];
  const withPositions = match.roster.length > 0 && match.roster.every((r) => r.position !== null);
  const when = `${formatDate(match.playedAt, props.timeZone)} ${formatTime(match.playedAt, props.timeZone)}`;
  const side = (team: Team, end: "left" | "right") => {
    const won = isCounted(match) ? match.winnerTeam === team : null;
    const shownSide = sideColorOf(team, match.teamASide);
    return (
      <div className={`sb-side ${end} sb-${shownSide}${won === false ? " lost" : ""}`} aria-hidden="true">
        <span className="sb-side-name">{SIDE_LABEL[shownSide]}</span>
        {won !== null && <span className={won ? "sb-verdict win" : "sb-verdict"}>{won ? "승리" : "패배"}</span>}
      </div>
    );
  };
  const team = (t: Team, end: "left" | "right") => {
    const won = isCounted(match) ? match.winnerTeam === t : null;
    return (
      <div
        className={`sb-team from-${end} ${end}${won === null ? "" : won ? " is-win" : " is-loss"}`}
        role="group"
        aria-label={`${teamName(t, match.teamASide)}${won === null ? "" : won ? " 승리" : " 패배"}`}
      >
        {teamRoster(match, t).map((entry) => {
          const name = props.nameOf(entry.participantId);
          const who = entry.position && !withPositions ? `${POSITION_LABEL[entry.position]} ${name}` : name;
          const champion = entry.champion && props.championName(entry.champion);
          const mark = <SeatMark name={name} seat={props.tiers?.get(entry.participantId)} size="small" />;
          return (
            <button
              key={entry.participantId}
              type="button"
              className="sb-name"
              title={champion ? `${who} · ${champion}` : who}
              onClick={() => props.onPerson(entry.participantId)}
            >
              {entry.champion ? (
                <ChampionPortrait championKey={entry.champion} size={SCOREBOARD_PORTRAIT_SIZE} instead={mark} />
              ) : (
                mark
              )}
              <span className="sb-who">
                <span className="sb-name-text">{name}</span>
                <SeatTier seat={props.tiers?.get(entry.participantId)} />
              </span>
              {champion && <span className="sr-only"> 챔피언 {champion}</span>}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <article className={`scoreboard lift tone-${matchTone(match)}`} aria-label={`최근 경기 ${match.matchNo}경기`}>
      <button type="button" className="sb-main" onClick={props.onOpen}>
        <span className="sb-kicker">
          최근 경기 · {match.matchNo}경기<span className="sr-only"> · {resultLine(match)}</span>
        </span>
        <span className="sb-when">
          {series && <>{series.title} · </>}
          {when}
        </span>
      </button>
      {(props.upset || match.memo) && (
        <p className="mc-extra sb-extra">
          {props.upset && (
            <span className="series-badge" data-tip={UPSET_BADGE_TITLE}>
              이변<span className="sr-only">: {UPSET_BADGE_TITLE}</span>
            </span>
          )}
          {match.memo && (
            <span className="mc-memo" title={match.memo}>
              <span className="mc-memo-label">메모</span>
              {memoOneLine(match.memo)}
            </span>
          )}
        </p>
      )}
      <div className="sb-score">
        {side(left, "left")}
        {series ? (
          <p className="sb-series rise">
            <span className="sr-only">시리즈 점수 </span>
            <span className={series.wins[left] < series.wins[right] ? "sb-series-num trail" : "sb-series-num"}>
              {series.wins[left]}
            </span>
            <span className="sb-series-colon" aria-hidden="true">
              :
            </span>
            <span className="sr-only"> 대 </span>
            <span className={series.wins[right] < series.wins[left] ? "sb-series-num trail" : "sb-series-num"}>
              {series.wins[right]}
            </span>
          </p>
        ) : (
          <span className="sb-vs" aria-hidden="true">
            vs
          </span>
        )}
        {side(right, "right")}
      </div>
      <div className={withPositions ? "sb-lanes with-pos" : "sb-lanes"}>
        {team(left, "left")}
        {withPositions && (
          <div className="sb-roles" aria-hidden="true">
            {POSITIONS.map((p) => (
              <span key={p} className="sb-role">
                <PosLabel position={p} />
              </span>
            ))}
          </div>
        )}
        {team(right, "right")}
      </div>
    </article>
  );
}

/**
 * 경기마다의 경기 전 예상(이변 지수, src/shared/upset.ts). 모임 전체 누적 MMR로 계산하므로 스냅숏이 바뀔 때만 다시 센다.
 * 경기 ID → 예상. 유효 확정 경기가 아니면 없다.
 */
/**
 * 기록 화면의 "어려운 상대" 표시(경기 카드·경기 상세)에 쓰는 모든 참가자의 라인별 가장 어려운 상대.
 * 경기 당시가 아니라 지금까지의 누적 기준이라(개인 통계와 같음) 화면 설명에도 "지금까지 누적"을 적는다.
 * 사람마다 전체 경기를 훑으므로 스냅숏이 바뀔 때만 다시 센다.
 */
export function useLaneRivals(snapshot: Snapshot | null): HardestLaneRivals {
  return useMemo(
    () =>
      snapshot
        ? hardestLaneRivals(snapshot.matches, snapshot.participants.map((p) => p.id), standingsOf(snapshot))
        : new Map(),
    [snapshot],
  );
}

/** 기록 화면에서 "어려운 상대" 설명 끝에 붙이는 기준. 옛 경기에도 지금 누적 전적으로 판정한다. */
export const LANE_RIVAL_BASIS = "지금까지 누적 기준";
/** 경기 카드 줄의 이름. 팀 짜기·경기 상세의 짧은 배지 "어려운 상대"를 처음 보는 사람도 알게 풀어 쓴다. */
const LANE_RIVAL_LABEL = "맞라이너가 어려워하는 상대";

export function useExpectations(snapshot: Snapshot | null): ReadonlyMap<string, MatchExpectation> {
  return useMemo(
    () => (snapshot ? matchExpectations(snapshot.matches, ratingOptionsOf(snapshot.group.settings)) : new Map()),
    [snapshot],
  );
}
