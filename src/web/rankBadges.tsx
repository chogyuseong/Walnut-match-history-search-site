// 칭호 엠블럼·칭호 표식, MMR 티어 이름표, 배치·칭호 한 줄(StandingNote). 요약·랭킹·개인 통계·검색·칭호 설정이 쓴다.
import type { ReactNode } from "react";
import type { LaneRival } from "../shared/headToHead";
import { ratingDivisionOf, ratingTierOf, type RatingTierKey } from "../shared/rating";
import type { TitleGrade } from "../shared/titles";
import type { Position } from "../shared/types";
import { POSITION_LABEL, type ShownStanding } from "./format";

/**
 * 칭호 엠블럼. 등급(구간 순서)마다 직접 그린 단순한 도형이다(게임의 랭크 엠블럼을 본뜨지 않았다).
 * 1 왕관 · 2 보석 · 3 별 · 4 방패 · 5 검 · 6 깃발 · 7 새싹 · 8 고리. 꾸밈이고 뜻은 옆의 이름 글자가 전한다.
 * 편성 이미지(shareImage.tsx)도 같은 도형을 캔버스에 그리므로 24 눈금의 path 글자 하나로 둔다.
 * 등급 수(titles.ts TITLE_GRADE_COUNT)와 개수가 같아야 한다(Record 타입이 빠진 등급을 잡는다).
 */
export const TITLE_EMBLEMS: Record<TitleGrade, string> = {
  1: "M3 18.5H21M4 16L3 7L8.5 11L12 4.5L15.5 11L21 7L20 16H4Z",
  2: "M7.5 4H16.5L21 9L12 20L3 9L7.5 4ZM3 9H21M9.5 4L12 9L14.5 4M12 9V20",
  3: "M12 3.5L14.6 9L20.5 9.6L16 13.6L17.3 19.5L12 16.5L6.7 19.5L8 13.6L3.5 9.6L9.4 9L12 3.5Z",
  4: "M12 3.5L19 6.5V12C19 16 16.2 19 12 20.5C7.8 19 5 16 5 12V6.5L12 3.5ZM12 8V16",
  5: "M17.5 4H20V6.5L10.5 16L8 13.5L17.5 4ZM6 12L12 18M8.5 15.5L4.5 19.5",
  6: "M6 20.5V4M6 4.5H18L15.5 8.5L18 12.5H6",
  7: "M12 20.5V11M12 12.5C12 8.5 9.5 6.5 5 6.5C5 10.5 7.5 12.5 12 12.5ZM12 11C12 7.5 14.5 5 19 5C19 9 16.5 11 12 11Z",
  8: "M12 4.5A7.5 7.5 0 1 0 12 19.5A7.5 7.5 0 1 0 12 4.5ZM12 9A3 3 0 1 0 12 15A3 3 0 1 0 12 9Z",
};

/** 칭호 엠블럼 하나(꾸밈, 화면 읽기에서 숨김). 색은 둘러싼 요소의 grade-N 클래스를 따른다. */
export function TitleEmblem(props: { grade: TitleGrade }) {
  return (
    <svg className="title-emblem" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={TITLE_EMBLEMS[props.grade]} />
    </svg>
  );
}

/**
 * 칭호 표식: 엠블럼 + 이름, 등급 색. 칭호가 나오는 모든 화면이 이것 하나를 쓴다.
 * grade가 없으면(알 수 없는 이름 등) 예전처럼 색 없는 테두리 표식이다.
 * compact: 목록 줄(홈 상위 5명·플레이어 랭킹·MMR 순위표·그래프 개인별·검색 결과)에서 쓰는 꼴로, 테두리 없이
 * 등급 색 글자 + 작은 엠블럼만 둔다. 테두리 배지는 개인 통계·두 사람 비교 요약·랭킹 시상대처럼 한 사람을 크게 보일 때.
 */
export function TitleBadge(props: { name: string; grade: TitleGrade | null; compact?: boolean }) {
  const { grade } = props;
  const base = props.compact ? "title-chip compact" : "title-chip";
  return (
    <span className={grade ? `${base} grade-${grade}` : base}>
      {grade && <TitleEmblem grade={grade} />}
      <span className="title-name">{props.name}</span>
    </span>
  );
}

/**
 * 두 사람 사이를 뜻하는 마크. 시즌 시상(SeasonSummary.tsx)의 "최고의 듀오"·"천적 관계"와 콤비·어려운 상대 배지가
 * 같은 도형을 쓴다. 뜻이 같은 곳에 같은 마크가 보이게 하려는 것이라 한쪽만 바꾸지 않는다.
 */
export const DUO_SHAPE = (
  <>
    <circle cx="9" cy="8" r="3" />
    <circle cx="16.5" cy="9" r="2.5" />
    <path d="M3.5 19.5c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5M15.5 14.2c2.9 0 5 1.9 5 5.3" />
  </>
);
export const RIVAL_SHAPE = <path d="M4.5 4.5l11 11M19.5 4.5l-11 11M6 15l3 3M18 15l-3 3M4.5 19.5l2.5-2.5M19.5 19.5L17 17" />;

/**
 * 배지 글자 앞 16px 마크(꾸밈, 낭독기에서 숨김). 선 굵기는 24 눈금에서 2.25라 16px로 그리면 1.5px(CLAUDE.md 7절).
 * 색은 배지 글자색(currentColor)을 따라 콤비 쌍 색(.combo-hue-n)도 그대로 받는다.
 */
function BadgeMark(props: { children: ReactNode }) {
  return (
    <svg
      className="badge-mark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {props.children}
    </svg>
  );
}

/**
 * 최고의 콤비 표식(shared/bestCombos.ts): 서로가 서로의 잘 맞는 동료인 두 사람에게 똑같이 붙는다.
 * 개인 칭호와 다투지 않게 등급 색 없이 회색 테두리 배지(.tag)로 둔다(CLAUDE.md 5·8절). 근거(함께 n경기·승률·시너지)는
 * 붙이는 화면이 옆 글이나 설명 말풍선(title prop → data-tip, src/web/markTips.ts)으로 보여 준다. short는 팀 짜기 줄처럼 좁은 곳용 "콤비"(낭독기에는 전체 이름).
 * 숨은 글자에 짝의 이름을 넣지 않는다: 팀 짜기 줄의 글(이름 찾기·복사)에 남의 이름이 섞인다. 누구와의 콤비인지는 설명 말풍선에 둔다.
 * hue(1~4)는 팀 짜기 편성판에 콤비가 둘 이상일 때 같은 쌍끼리 같은 색으로 묶는 번호다(.combo-hue-n, 글자·테두리만).
 */
export const COMBO_LABEL = "최고의 콤비";
export function ComboBadge(props: { short?: boolean; title?: string; hue?: number | null }) {
  return (
    <span className={props.hue ? `tag marked combo-tag combo-hue-${props.hue}` : "tag marked combo-tag"} data-tip={props.title}>
      <BadgeMark>{DUO_SHAPE}</BadgeMark>
      {props.short ? (
        <>
          <span className="badge-label" aria-hidden="true">
            콤비
          </span>
          <span className="sr-only">{COMBO_LABEL}</span>
        </>
      ) : (
        <span className="badge-label">{COMBO_LABEL}</span>
      )}
    </span>
  );
}

/**
 * 팀 짜기 편성판의 "어려운 상대"(prep/rivalMarks.ts): 맞은편에게 상대하기 어려운 사람. 근거는 마우스를 올리면 뜨는 설명(data-tip)에 둔다.
 * 승패 색(파랑·빨강)은 진영 표시와 헷갈려 쓰지 않고 회색 배지로 둔다(CLAUDE.md 5절).
 */
export function laneRivalTitle(position: Position, weakName: string, rival: LaneRival): string {
  return `${weakName} 상대로 ${POSITION_LABEL[position]} 맞라인 ${rival.losses}승 ${rival.wins}패 · ${weakName}에게 이 라인에서 가장 어려운 상대`;
}

/** 배지 테두리 없이 글 앞에만 붙이는 엇갈린 칼 마크(경기 카드의 "맞라이너가 어려워하는 상대" 줄). */
export function RivalMark() {
  return <BadgeMark>{RIVAL_SHAPE}</BadgeMark>;
}

export function RivalBadge(props: { title: string }) {
  return (
    <span className="tag marked rival-tag" data-tip={props.title}>
      <BadgeMark>{RIVAL_SHAPE}</BadgeMark>
      <span className="badge-label">어려운 상대</span>
    </span>
  );
}

/**
 * MMR 티어 이름표(rating.ts RATING_TIERS, 브론즈~다이아몬드). 배치 중이면 그리지 않는다.
 * 순위표 칸이 좁아 짧은 이름(short, "다이아")에 단계(IV~I)를 붙여 "다이아 II"처럼 쓴다.
 * 칭호(TitleBadge)는 테두리형이라 이것은 채움형 네모로 두어 나란히 서도 구분되게 한다.
 */
export function RatingTierBadge(props: { rating: number; placed: boolean }) {
  const tier = ratingTierOf(props.rating, props.placed);
  if (!tier) return null;
  return (
    <span className={`mmr-tier mmr-tier-${tier.key}`}>
      <span className="sr-only">MMR 티어 </span>
      {tier.short} {ratingDivisionOf(props.rating, props.placed)}
    </span>
  );
}

/*
 * MMR 티어 휘장의 부품(48 격자, 채운 도형). 직접 그린 것이다. 어느 게임의 랭크 휘장도 본뜨지 않는다:
 * 티어 이름을 일반 낱말(브론즈~다이아몬드)로 쓰는 대신 그림까지 닮으면 공식 랭크를 흉내 낸 것으로 읽히기 쉬워서다
 * (docs/라이엇-정책-웹사이트-조사-2026-11-16.md "2026-12-13 결정"). 높은 티어일수록 날개가 커지고 부품이 붙는다.
 * 배열 순서가 그리는 순서라 날개를 방패보다 앞에 적어야 방패가 위에 온다. 조립되는 순서와 방향은 이름(EmblemLayer)마다
 * 17-motion.css가 정한다: 방패 → 양 날개 → 왕관·꼬리 → 가운데 무늬. 왼쪽·오른쪽 날개는 반대쪽에서 들어와 따로 둔다.
 */
type EmblemLayer = "wing-left" | "wing-right" | "shield" | "crown" | "tail" | "inner" | "core";
type EmblemPart = [layer: EmblemLayer, d: string];

const EMBLEM_SHIELD: EmblemPart = ["shield", "M24 12L34 17V27C34 33 30 37.5 24 40C18 37.5 14 33 14 27V17Z"];
const EMBLEM_HOLLOW: EmblemPart = ["inner", "M24 17L30 20V27C30 30.5 27.6 33.3 24 35C20.4 33.3 18 30.5 18 27V20Z"];
const EMBLEM_DOT: EmblemPart = ["core", "M24 22L27.5 26L24 30L20.5 26Z"];
const EMBLEM_CHEVRON: EmblemPart = ["core", "M20 22L24 25L28 22V27L24 30L20 27Z"];
const EMBLEM_GEM: EmblemPart = ["core", "M24 20L29 26L24 33L19 26Z"];
const EMBLEM_WINGS: EmblemPart[] = [
  ["wing-left", "M16 19L4 15L8 22L5 25L16 30Z"],
  ["wing-right", "M32 19L44 15L40 22L43 25L32 30Z"],
];
const EMBLEM_GREAT_WINGS: EmblemPart[] = [
  ["wing-left", "M16 17L2 9L6 18L2 20L8 25L5 28L16 33Z"],
  ["wing-right", "M32 17L46 9L42 18L46 20L40 25L43 28L32 33Z"],
];
const EMBLEM_CROWN: EmblemPart = ["crown", "M18 13L17 5L21 8L24 3L27 8L31 5L30 13L24 10Z"];
const EMBLEM_TAIL: EmblemPart = ["tail", "M20 40L24 47L28 40L24 42Z"];

/** 티어별 부품: 브론즈 방패 → 실버 +갈매기 무늬 → 골드 +날개 → 플래티넘 큰 날개·왕관 → 다이아몬드 보석·꼬리. 편성 이미지(shareImage.tsx)도 쓴다. */
export const TIER_EMBLEM_PARTS: Record<RatingTierKey, EmblemPart[]> = {
  d: [EMBLEM_SHIELD, EMBLEM_HOLLOW, EMBLEM_DOT],
  c: [EMBLEM_SHIELD, EMBLEM_HOLLOW, EMBLEM_CHEVRON],
  b: [...EMBLEM_WINGS, EMBLEM_SHIELD, EMBLEM_HOLLOW, EMBLEM_CHEVRON],
  a: [...EMBLEM_GREAT_WINGS, EMBLEM_CROWN, EMBLEM_SHIELD, EMBLEM_HOLLOW, EMBLEM_CHEVRON],
  s: [...EMBLEM_GREAT_WINGS, EMBLEM_CROWN, EMBLEM_TAIL, EMBLEM_SHIELD, EMBLEM_HOLLOW, EMBLEM_GEM],
};

/**
 * MMR 티어 휘장(개인 기록 맨 위 프로필, 팀 짜기의 두 팀 칸). 꾸밈이라 화면 읽기에서 숨기고, 뜻은 옆의 티어 이름 글자가 전한다.
 * 색은 티어 색(.mmr-tier-tone-*), 크기는 styles/16-mmr-tier.css(.tier-emblem)이며 그 CSS는 쓰는 화면이 불러온다.
 */
export function TierEmblem(props: { rating: number; placed: boolean; className?: string }) {
  const tier = ratingTierOf(props.rating, props.placed);
  if (!tier) return null;
  return (
    <svg className={`tier-emblem mmr-tier-tone-${tier.key}${props.className ? ` ${props.className}` : ""}`} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {TIER_EMBLEM_PARTS[tier.key].map(([layer, d]) => (
        <path key={d} className={`emblem-${layer}`} d={d} />
      ))}
    </svg>
  );
}

/**
 * 배치·칭호 표시. 누적 기준이며 범위 필터와 무관하다(docs/P2 P2-11).
 * 배치 중은 "배치 진행 중 7/10"(10은 모임 설정의 배치 경기 수)으로만 쓰고 낮은 실력처럼 보이게 하지 않는다.
 * 칭호는 구간 순서로 정한 등급 색·엠블럼으로 보여준다(TitleBadge). compact는 목록 줄용(TitleBadge 참고).
 */
export function StandingNote(props: {
  standing: ShownStanding | undefined;
  placementGames: number;
  compact?: boolean;
  /** 목록 머리에 "누적 기준"을 이미 한 번 적었으면 줄마다 되풀이하지 않는다(요약 화면 승률 상위). */
  basisInHeading?: boolean;
}) {
  const s = props.standing ?? { games: 0, wins: 0, losses: 0, done: false, title: null, grade: null };
  const basis = props.basisInHeading ? null : "누적 기준";
  if (!s.done) {
    return (
      <span className="standing">
        배치 진행 중 {s.games}/{props.placementGames}
        {basis && ` (${basis})`}
      </span>
    );
  }
  if (!s.title) return <span className="standing">배치 완료{basis && ` (${basis})`}</span>;
  return (
    <span className="standing">
      <TitleBadge name={s.title} grade={s.grade} compact={props.compact} />
      {basis && ` ${basis}`}
    </span>
  );
}
