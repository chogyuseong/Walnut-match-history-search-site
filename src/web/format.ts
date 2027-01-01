import type { Draft } from "../shared/draft";
import { dateTimeFormat, placementGamesOf, ratePercent, safeTimeZone, SMALL_SAMPLE } from "../shared/stats";
import { standings, titleBandsOf, titleGradeFor, type Standing, type TitleGrade } from "../shared/titles";
import {
  POSITIONS,
  sideOfTeam,
  type MatchView,
  type Position,
  type Side,
  type Snapshot,
  type Team,
} from "../shared/types";

export const POSITION_LABEL: Record<Position, string> = {
  top: "탑",
  jungle: "정글",
  mid: "미드",
  adc: "원딜",
  support: "서폿",
};

/** 순위 숫자를 색으로 강조하는 마지막 순위(그 아래는 흐린 글자). */
const RANK_EMPHASIS_PLACES = 10;

/**
 * 순위 숫자 클래스(2026-11-09 2단계: 색 띠 대신 숫자 색으로만 강조). 1위 포인트 색 · 2위 은 · 3위 동 ·
 * 4~10위 본문 · 11위부터 흐린 글자. quiet이면(배치 진행 중 등) 순위와 관계없이 흐린 글자다.
 */
export function rankClass(rank: number, quiet = false): string {
  if (quiet || rank > RANK_EMPHASIS_PLACES) return "rank rank-rest";
  if (rank <= 3) return `rank rank-${rank}`;
  return "rank rank-mid";
}

export const SIDE_LABEL: Record<Side, string> = {
  blue: "블루",
  red: "레드",
  unknown: "진영 미상",
};

/**
 * 저장된 팀 A·B의 기호. "팀 A"처럼 저장된 이름으로 부르는 지난 경기 입력과, A가 늘 블루인 편성판에서만 쓴다.
 * 블루팀·레드팀으로 부르는 곳은 teamMark를 쓴다.
 */
export const TEAM_MARK: Record<Team, string> = { A: "●", B: "■" };

/** 팀의 진영이 정해져 있으면 "blue"/"red", 모르면(진영 미정·미상) null. */
export function knownSideOf(team: Team, teamASide: Side | null | undefined): "blue" | "red" | null {
  const side = sideOfTeam(team, teamASide ?? null);
  return side === "blue" || side === "red" ? side : null;
}

/**
 * 화면에 보이는 팀의 진영. 진영을 아는 경기는 그 진영, 모르는 경기는 팀 A를 블루·B를 레드로 보여 준다
 * (사용자 결정: 팀 A·B라는 이름이 낯설어서 진영 미상 경기도 블루팀·레드팀으로 부른다).
 * 보여 주기만 그렇고 저장된 진영은 "unknown" 그대로라 진영별 승률 계산에서는 계속 빠진다.
 * 표의 블루 칸에 A, 레드 칸에 B를 놓는 규칙(Dashboard teamInColumn)과 같은 짝이다.
 */
export function sideColorOf(team: Team, teamASide: Side | null | undefined): "blue" | "red" {
  return knownSideOf(team, teamASide) ?? (team === "A" ? "blue" : "red");
}

/**
 * 팀 이름 규칙(모든 화면 공통): "블루팀"/"레드팀". 진영을 모르는 경기도 sideColorOf대로 부른다.
 * 보이는 순서와 기호도 진영을 따른다(teamsBlueFirst·teamMark). 저장된 팀 A·B는 그대로다.
 * 진영을 묻는 질문("이긴 팀은 실제로 어느 진영이었나요?")에서는 진영을 모를 때 이 이름을 붙이지 않는다.
 * 모르는 진영을 묻는데 "블루팀"이라고 부르면 답이 정해진 것처럼 읽힌다.
 */
export function teamName(team: Team, teamASide: Side | null | undefined): string {
  return sideColorOf(team, teamASide) === "blue" ? "블루팀" : "레드팀";
}

/** 팀 이름 앞 기호. 저장된 팀과 무관하게 블루팀은 늘 ●, 레드팀은 늘 ■다. */
export function teamMark(team: Team, teamASide: Side | null | undefined): string {
  return sideColorOf(team, teamASide) === "blue" ? "●" : "■";
}

/** 두 팀을 보이는 순서: 블루가 왼쪽·위. 시리즈 점수(블루:레드)와 같은 순서라야 거꾸로 읽히지 않는다. */
export function teamsBlueFirst(teamASide: Side | null | undefined): readonly [Team, Team] {
  return sideColorOf("A", teamASide) === "blue" ? ["A", "B"] : ["B", "A"];
}

/** 팀 상자 클래스. 보이는 진영(sideColorOf) 색의 테두리(styles.css .team.side-blue/red). */
export function teamBoxClass(team: Team, teamASide: Side | null | undefined): string {
  return `team side-${sideColorOf(team, teamASide)}`;
}


export const STATE_LABEL: Record<MatchView["state"], string> = {
  in_progress: "진행 중",
  awaiting_result: "결과 미입력",
  confirmed: "결과 확정",
  canceled: "미진행 취소",
  excluded: "전적 제외",
};

export function formatTime(iso: string | null | undefined, timeZone = "Asia/Seoul"): string {
  if (!iso) return "";
  return dateTimeFormat("ko-KR", {
    timeZone: safeTimeZone(timeZone),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/**
 * 날짜 조각(연·월·일). 날짜만 있는 값("2026-07-01", 시즌 기간·입력칸)은 시간대 변환 없이 그대로 읽고,
 * 시각이 있는 값은 모임 시간대로 바꿔 읽는다.
 */
function dateParts(iso: string, timeZone: string): { y: number; m: number; d: number } {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (plain) return { y: Number(plain[1]), m: Number(plain[2]), d: Number(plain[3]) };
  const parts = dateTimeFormat("en-US", {
    timeZone: safeTimeZone(timeZone),
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(iso));
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { y: pick("year"), m: pick("month"), d: pick("day") };
}

function thisYear(timeZone: string): number {
  return dateParts(new Date().toISOString(), timeZone).y;
}

/**
 * 날짜 표기(모든 화면 공통, 2026-11-08 통일): 올해는 "11월 7일", 올해가 아니면 "2025년 11월 7일".
 * 입력칸 값·파일 이름·CSV는 ISO("2026-07-01")를 그대로 쓴다.
 */
export function formatDate(iso: string | null | undefined, timeZone = "Asia/Seoul"): string {
  if (!iso) return "";
  const { y, m, d } = dateParts(iso, timeZone);
  return y === thisYear(timeZone) ? `${m}월 ${d}일` : `${y}년 ${m}월 ${d}일`;
}

/**
 * 기간 표기: "7월 1일 ~ 8월 31일". 두 날짜의 연도가 다르면 양쪽에 연도를 쓰고,
 * 같은 해지만 올해가 아니면 앞에만 연도를 쓴다("2025년 7월 1일 ~ 8월 31일"). 끝이 없으면 "7월 1일 ~".
 */
export function formatRange(
  startIso: string | null | undefined,
  endIso: string | null | undefined,
  timeZone = "Asia/Seoul",
): string {
  if (!startIso) return endIso ? `~ ${formatDate(endIso, timeZone)}` : "";
  if (!endIso) return `${formatDate(startIso, timeZone)} ~`;
  const a = dateParts(startIso, timeZone);
  const b = dateParts(endIso, timeZone);
  if (a.y !== b.y) return `${a.y}년 ${a.m}월 ${a.d}일 ~ ${b.y}년 ${b.m}월 ${b.d}일`;
  const head = a.y === thisYear(timeZone) ? "" : `${a.y}년 `;
  return `${head}${a.m}월 ${a.d}일 ~ ${b.m}월 ${b.d}일`;
}

/**
 * 모든 사람의 누적 배치·칭호. 검색·랭킹·개인 통계·그래프가 모두 이것 하나를 쓴다.
 * 범위가 적용되지 않은 모임 전체 경기로 계산하므로 범위 필터가 칭호를 바꾸지 않는다.
 */
export function standingsOf(snapshot: Snapshot): Map<string, ShownStanding> {
  const bands = titleBandsOf(snapshot.group.settings);
  const result = new Map<string, ShownStanding>();
  for (const [id, s] of standings(snapshot.matches, bands, placementGamesOf(snapshot.group.settings))) {
    result.set(id, { ...s, grade: s.title ? titleGradeFor(s.wins, s.games, bands) : null });
  }
  return result;
}

/** 화면에 보이는 누적 기준 상태. 칭호의 등급(색·엠블럼)을 함께 둔다(서버 응답 형식은 그대로). */
export interface ShownStanding extends Standing {
  grade: TitleGrade | null;
}

export function nameMap(snapshot: Snapshot | null): (id: string) => string {
  const map = new Map((snapshot?.participants ?? []).map((p) => [p.id, p.name]));
  return (id) => map.get(id) ?? "(알 수 없음)";
}

function positionIndex(position: Position | null): number {
  return position === null ? 99 : POSITIONS.indexOf(position);
}

export function teamRoster(match: MatchView, team: Team): MatchView["roster"] {
  return match.roster
    .filter((r) => r.team === team)
    .sort((a, b) => positionIndex(a.position) - positionIndex(b.position));
}

export function resultLine(match: MatchView): string {
  if (match.state !== "confirmed" || !match.winnerTeam) return STATE_LABEL[match.state];
  return winnerText(match.winnerTeam, match.teamASide);
}

/** "블루팀 승". 진영을 모르는 경기도 teamName 규칙대로 "블루팀 승"/"레드팀 승"이다. */
export function winnerText(winnerTeam: Team, teamASide: Side | null | undefined, verb = "승"): string {
  return `${teamName(winnerTeam, teamASide)} ${verb}`;
}

/**
 * 경기 줄의 색조. 이긴 팀의 진영을 따른다.
 * 결과가 확정되지 않았거나 진영을 모르면 색을 입히지 않는다.
 */
export function matchTone(match: MatchView): "blue" | "red" | "none" {
  if (match.state !== "confirmed" || !match.winnerTeam) return "none";
  const side = sideOfTeam(match.winnerTeam, match.teamASide);
  return side === "blue" || side === "red" ? side : "none";
}

/** 승률 색 단계를 적용하기 시작하는 경기 수(SMALL_SAMPLE). 이보다 적으면 우연일 수 있어 색을 입히지 않는다. */
export const RATE_HEAT_MIN_GAMES = SMALL_SAMPLE;

/**
 * 승률 색 단계의 경계(%). 45~54%는 기준 구간(기본 색)이다.
 * - 높은 쪽: 55 이상 → 1단계, 60 이상 → 2, 65 이상 → 3, 70 이상 → 4.
 * - 낮은 쪽: 45 미만 → -1단계, 40 이하 → -2, 35 이하 → -3, 30 이하 → -4.
 * 정확히 55%는 높음(2026-11-12 사용자 결정: "55% 이상"), 정확히 45%는 기준 구간이다. 화면 색은 세 단뿐이라(styles.css .heat-*: 높음 강조색 · 기준 주요 글자 ·
 * 낮음 보조 글자) 1~4단계는 같은 색이다. 단계 수를 남긴 것은 시험·정렬 없는 비교(rate-colors e2e)가 단계 이름을 쓰기 때문이다.
 */
export const RATE_HEAT_HOT = [55, 60, 65, 70] as const;
export const RATE_HEAT_COLD = [45, 40, 35, 30] as const;

/** 승률 색 단계: -4(가장 낮음)~0(기준)~4(가장 높음). 경기가 적으면 null(색 없음). */
export type RateHeat = -4 | -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4;

/**
 * 승률 → 색 단계. 막대·고리·표 칸·숫자 글자가 모두 이 함수 하나를 쓴다.
 * 화면에 보이는 정수 승률(ratePercent)로 비교한다: 69.6%는 "70%"로 보이므로 4단계, 44.9%는 "45%"로 보이므로 기준 구간.
 * (예전에는 정확한 분수로 비교해 "70%"인데 3단계 색, "55%"인데 1단계 색처럼 숫자와 색이 어긋났다.)
 */
export function rateHeat(wins: number, games: number): RateHeat | null {
  if (games < RATE_HEAT_MIN_GAMES) return null;
  const pct = ratePercent(wins, games);
  const [h1, h2, h3, h4] = RATE_HEAT_HOT;
  const [c1, c2, c3, c4] = RATE_HEAT_COLD;
  if (pct >= h4) return 4;
  if (pct >= h3) return 3;
  if (pct >= h2) return 2;
  if (pct >= h1) return 1;
  if (pct <= c4) return -4;
  if (pct <= c3) return -3;
  if (pct <= c2) return -2;
  if (pct < c1) return -1;
  return 0;
}

/** 화면에 쓰는 승률 글("57%"). 경기가 없으면 "기록 없음". */
export function rateText(wins: number, games: number): string {
  return games === 0 ? "기록 없음" : `${ratePercent(wins, games)}%`;
}

/** 부분/전체를 정수 %로 적은 글("57%"). 승률과 같은 반올림(ratePercent)이고 전체가 0이면 "0%"(그때 "기록 없음"이 필요하면 rateText). */
export function percentText(part: number, whole: number): string {
  return `${ratePercent(part, whole)}%`;
}

/** 색 단계의 클래스 이름: heat-h1~h4(높음), heat-0(기준), heat-l1~l4(낮음). 경기가 적으면 빈 문자열. */
export function heatClass(wins: number, games: number): string {
  const heat = rateHeat(wins, games);
  if (heat === null) return "";
  return heat > 0 ? `heat-h${heat}` : heat < 0 ? `heat-l${-heat}` : "heat-0";
}

/**
 * 승률 숫자 글자의 클래스 이름. 막대와 같은 색 단계(heatClass)를 쓴다.
 * 기준 구간은 기본 글자 색, 경기가 적으면 색 없이 굵기만.
 */
export function rateTier(wins: number, games: number): string {
  const heat = heatClass(wins, games);
  return heat ? `rate ${heat}` : "rate";
}

/**
 * 승률 여섯 칸 경계(사용자 요청 예외, CLAUDE.md 5절). rateHueClass(여섯 색)가 쓴다.
 * 40% 미만 · 40~44 · 45~49 · 50~54 · 55~59 · 60% 이상. 사람이 몰리는 40~60%를 5%씩 나눠 막대끼리 구별되게 했다.
 */
export const PEOPLE_BAR_STEPS = [40, 45, 50, 55, 60] as const;

/** 승률 여섯 칸 번호(1이 가장 낮음 ~ 6이 가장 높음). 경기가 적으면 null(색 없음). */
function rateStepOf(wins: number, games: number): number | null {
  if (games < RATE_HEAT_MIN_GAMES) return null;
  const pct = ratePercent(wins, games);
  return 1 + PEOPLE_BAR_STEPS.filter((edge) => pct >= edge).length;
}

/**
 * 개인별·라인별 승률 막대와 숫자, 플레이어 × 라인 칸 숫자, 승률 고리, MMR 랭킹 막대의 여섯 색(rate-hue-1~6, 2026-11-12 사용자 요청). 경계는 위와 같고, 칸마다 색 자체가
 * 다르다(분홍·주황·노랑·연두·초록·청록, 진영 뜻인 파랑·빨강은 쓰지 않는다). 경기가 적으면 색 없음.
 */
export function rateHueClass(wins: number, games: number): string {
  const step = rateStepOf(wins, games);
  return step === null ? "" : `rate-hue-${step}`;
}

/** 승률 숫자 글자를 여섯 색으로(요약 화면 등). 경기가 적으면 색 없이 굵기만("rate"). */
export function rateHueText(wins: number, games: number): string {
  const hue = rateHueClass(wins, games);
  return hue ? `rate ${hue}` : "rate";
}

/**
 * 명단 텍스트(docs/P1 후보 C). 복사한 시점의 내용이며 끝에 기준 시각을 붙인다.
 * 팀 이름은 teamName 규칙(진영이 정해졌으면 블루팀·레드팀, 아니면 팀 A·B). 실력 그룹은 넣지 않는다.
 */
export function matchRosterText(snapshot: Snapshot, match: MatchView, link: string | null): string {
  const nameOf = nameMap(snapshot);
  const lines = [`${snapshot.group.name} · ${match.matchNo}경기 · ${STATE_LABEL[match.state]}`];
  for (const team of teamsBlueFirst(match.teamASide)) {
    lines.push("", `${teamMark(team, match.teamASide)} ${teamName(team, match.teamASide)}`);
    for (const entry of teamRoster(match, team)) {
      const position = entry.position ? POSITION_LABEL[entry.position] : "-";
      lines.push(`${position} ${nameOf(entry.participantId)}`);
    }
  }
  lines.push("", `${formatTime(snapshot.serverTime, snapshot.group.timezone)} 기준`);
  if (link) lines.push(`최신 상태: ${link}`);
  return lines.join("\n");
}

/**
 * 롤 채팅 글꼴에서 한글 한 글자 폭으로 보는 글자들(한글·자모·한자·전각 기호). 그 밖(영문·숫자·반각 기호)은 반 폭으로 센다.
 * 실제 글꼴은 비례 폭이라 영문 이름은 반 칸쯤 어긋날 수 있다. 한글 이름끼리는 맞는다.
 */
const CHAT_FULL_WIDTH = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff01-\uff60]/u;
/** 한글 한 글자 폭의 빈칸. 일반 공백은 한글보다 훨씬 좁아 이름 길이 차이를 메우지 못한다. */
const CHAT_FULL_SPACE = "\u3000";

/** 반 칸 단위 폭(한글 2, 영문 1). */
function chatWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += CHAT_FULL_WIDTH.test(ch) || ch === CHAT_FULL_SPACE ? 2 : 1;
  return width;
}

/** text 뒤를 빈칸으로 채워 width(반 칸 단위)에 맞춘다. 한 칸은 전각 공백, 남는 반 칸은 일반 공백 하나. */
function padChatCell(text: string, width: number): string {
  const gap = Math.max(0, width - chatWidth(text));
  return text + CHAT_FULL_SPACE.repeat(Math.floor(gap / 2)) + (gap % 2 ? " " : "");
}

/**
 * 아직 시작하지 않은 편성의 명단 텍스트(준비 화면 "팀 매칭 복사"). 롤 게임 안 채팅에 붙여 넣는 글이라
 * 라인 이름을 맨 위 한 줄에만 쓰고, 블루·레드 줄은 그 순서대로 이름만 둔다(2026-12-13 사용자 요청, 예전엔 한 사람 한 줄).
 *   라인 | 탑\u3000 / 정글 / …
 *   블루 | 가람 / 나래 / …
 * 칸마다 세 줄 중 가장 긴 글에 맞춰 빈칸을 채워 "/"가 위아래로 맞게 한다. 머리 글(라인·블루·레드)이 모두 두 글자라 앞은 따로 맞추지 않는다.
 * 블루 줄이 늘 먼저다(팀 A가 레드여도). 제목·기준 시각·링크·실력 그룹은 넣지 않는다. 경기 화면의 matchRosterText는 단톡방용이라 세로 그대로다.
 */
export function draftRosterText(draft: Draft): string {
  const nameOf = new Map(draft.people.map((p) => [p.key, p.name]));
  const namesOf = (team: Team) =>
    POSITIONS.map((position) => {
      const slot = draft.slots.find((s) => s.team === team && s.position === position);
      return slot ? (nameOf.get(slot.key) ?? "-") : "-";
    });
  const blueTeam: Team = (draft.teamASide ?? "blue") === "blue" ? "A" : "B";
  const rows: [string, string[]][] = [
    ["라인", POSITIONS.map((position) => POSITION_LABEL[position])],
    [SIDE_LABEL.blue, namesOf(blueTeam)],
    [SIDE_LABEL.red, namesOf(blueTeam === "A" ? "B" : "A")],
  ];
  const columnWidths = POSITIONS.map((_, i) => Math.max(...rows.map(([, cells]) => chatWidth(cells[i]!))));
  return rows
    .map(([label, cells]) => {
      const padded = cells.map((cell, i) => (i === cells.length - 1 ? cell : padChatCell(cell, columnWidths[i]!)));
      return `${label} | ${padded.join(" / ")}`;
    })
    .join("\n");
}

/**
 * 참가자에게 보내는 모임 링크. 운영자가 나눠 주는 링크는 이것 하나다(2026-11-17, 예전엔 조회·편성 링크 둘).
 * /live로 여는 까닭: 경기 날 휴대폰에서 가장 먼저 필요한 화면이 편성이고, 편성 화면 묶음이 작아 빨리 열린다.
 * 내전이 열려 있지 않으면 편성 화면이 조회 첫 화면(/now)으로 넘긴다(ViewerLive.tsx). 예전 /now 링크는 경기 중이면
 * 편성 화면으로 넘어온다(Viewer.tsx). 두 넘김 조건이 겹치지 않아야 오가며 돌지 않는다.
 */
export function viewLink(token: string): string {
  return `${location.origin}/#/v/${token}/live`;
}

/**
 * 받침에 맞춘 목적격 조사("을"/"를"). 이름 끝이 한글이 아니면(영문·숫자) "을(를)"로 둔다.
 * 예: "용호" → "용호를", "김민" → "김민을".
 */
export function objectParticle(word: string): string {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? "를" : "을";
  if (/[0-9]/.test(last)) return "013678".includes(last) ? "을" : "를";
  return "을(를)";
}
