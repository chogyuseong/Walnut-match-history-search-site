// 이름 옆에 붙는 내전 티어. 랭킹 화면과 같은 MMR 티어다. 참가자 고르기(Pick)와 팀 짜기(두 팀 칸은 TeamBoards, 쉬는 사람은 BenchSection),
// 경기 명단이 보이는 곳(경기 카드·전광판 matchCard.tsx, 명단 screenKit.tsx MatchTeams, 요약의 이전 경기 표, 실시간 조회)이 쓴다.
// 운영자가 정하는 1~5티어는 기본이 비공개이고 이 화면은 공유해서 함께 보기도 하므로 여기에 쓰지 않는다.
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import type { DraftPerson } from "../shared/draft";
import { computeRatings, ratingDivisionOf, ratingOptionsOf, ratingTierOf, type RatingOptions, type RatingTable } from "../shared/rating";
import type { Snapshot } from "../shared/types";
import { PlayerMark } from "./playerMark";
import { TierEmblem } from "./rankBadges";
import "./styles/16-mmr-tier.css";

export interface SeatRating {
  rating: number;
  placed: boolean;
}

/**
 * 사람별 점수와 배치 완료 여부. 쉬는 사람은 초안(draft.people)에 없으므로 부르는 쪽이 함께 넘긴다.
 * 배치를 마친 사람이 한 명도 없으면 null이다:
 * 새 모임에서 모든 칸이 "배치"면 알려 주는 것 없이 줄만 늘어난다.
 */
export function seatRatings(people: readonly DraftPerson[], ratings: RatingTable, options: RatingOptions): ReadonlyMap<string, SeatRating> | null {
  const seats = new Map(
    people.map((person) => {
      const rated = person.participantId ? ratings.get(person.participantId) : undefined;
      return [person.key, { rating: rated?.rating ?? options.start, placed: (rated?.games ?? 0) >= options.placementGames }];
    }),
  );
  return [...seats.values()].some((seat) => seat.placed) ? seats : null;
}

/** 참가자 ID → 지금 티어. 배치를 마친 사람이 없는 모임은 null이고 티어를 그리지 않는다. */
export type PlayerTiers = ReadonlyMap<string, SeatRating> | null;

const tiersBySnapshot = new WeakMap<Snapshot, PlayerTiers>();

/**
 * 경기 명단에 붙이는 티어. 경기 당시가 아니라 지금까지의 누적이라 옛 경기에도 랭킹 화면과 같은 티어가 나온다.
 * 전체 경기를 훑는 계산이라 스냅숏마다 한 번만 한다. 훅이 아니어서 일찍 끝나는 화면(경기 없음)에서도 어디서나 부를 수 있다.
 */
export function playerTiersOf(snapshot: Snapshot | null): PlayerTiers {
  if (!snapshot) return null;
  let tiers = tiersBySnapshot.get(snapshot);
  if (tiers === undefined) {
    const options = ratingOptionsOf(snapshot.group.settings);
    const people = snapshot.participants.map((p) => ({ key: p.id, name: p.name, participantId: p.id }));
    tiers = seatRatings(people, computeRatings(snapshot.matches, options), options);
    tiersBySnapshot.set(snapshot, tiers);
  }
  return tiers;
}

/**
 * 이름 앞 그림: 배치를 마쳤으면 티어 휘장, 아니면 "배치"라고 적은 네모. 티어를 모르는 화면(로그인 전, 새 모임)은 이름 첫 글자다.
 * 크기는 선수 문양과 같다(보통 36·small 28·large 64px).
 * 글자는 선수 문양처럼 CSS가 그려 복사·화면 읽기에 섞이지 않는다. 뜻은 SeatTier의 글자가 전한다.
 */
export function SeatMark(props: { name: string; seat: SeatRating | undefined; size?: "small" | "large" }) {
  if (!props.seat) return <PlayerMark name={props.name} size={props.size} />;
  const size = props.size ? ` ${props.size}` : "";
  if (props.seat.placed) return <TierEmblem rating={props.seat.rating} placed className={`seat-emblem${size}`} />;
  return <span className={`player-mark placing${size}`} data-letter="배치" aria-hidden="true" />;
}

/**
 * 티어 글자("골드 III", 배치 중이면 "배치"). 휘장은 꾸밈이라 화면 읽기에서 숨기므로 뜻은 이 글자가 전한다.
 * marked면 바로 옆에 "배치" 네모가 보이는 자리라, 배치 중인 글자는 화면 읽기에만 남긴다.
 */
export function SeatTier(props: { seat: SeatRating | undefined; marked?: boolean }) {
  if (!props.seat) return null;
  const { rating, placed } = props.seat;
  const tier = ratingTierOf(rating, placed);
  if (!tier)
    return (
      <span className={props.marked ? "seat-tier sr-only" : "seat-tier"}>
        배치<span className="sr-only"> 중</span>
      </span>
    );
  return (
    <span className={`seat-tier mmr-tier-tone-${tier.key}`}>
      {tier.short} {ratingDivisionOf(rating, placed)}
    </span>
  );
}

/** 색 없이 글자만 쓰는 자리(두 사람 비교의 MMR 옆)의 티어. 배치 중이거나 배치를 마친 사람이 없는 모임이면 "배치 중"이다. */
export function seatTierText(seat: SeatRating | undefined): string {
  const tier = seat && ratingTierOf(seat.rating, seat.placed);
  return tier ? `${tier.short} ${ratingDivisionOf(seat.rating, seat.placed)}` : "배치 중";
}

/** 고르기 상자(option)의 글: "호두 · 골드 III". option 안에는 글자만 들어가 색을 줄 수 없다. 배치 중이면 이름만 쓴다. */
export function nameWithTierText(name: string, seat: SeatRating | undefined): string {
  const tier = seat && ratingTierOf(seat.rating, seat.placed);
  return tier ? `${name} · ${tier.short} ${ratingDivisionOf(seat.rating, seat.placed)}` : name;
}

/**
 * 이름과 티어 글자. 폰은 티어가 이름 아래, 768px부터는 옆이다(styles/23-lane-rows.css .name-line, screenKit.tsx가 불러온다).
 * before: 이름 앞에 붙는 것(라인 이름). placedOnly: 같은 줄에 "배치 진행 중 3/10"이 이미 있는 검색 결과에서 배치를 두 번 적지 않게 한다.
 * marked: 앞에 SeatMark의 "배치" 네모가 있는 줄(SeatTier와 같다).
 */
export function NameWithTier(props: { name: string; seat: SeatRating | undefined; placedOnly?: boolean; marked?: boolean; before?: ReactNode }) {
  const { seat } = props;
  return (
    <span className="name-line">
      <span className="name">
        {props.before}
        {props.name}
      </span>
      {(seat?.placed || !props.placedOnly) && <SeatTier seat={seat} marked={props.marked} />}
    </span>
  );
}

/** 휘장 조립이 끝나는 시간(17-motion.css에서 마지막 무늬까지 600ms)보다 조금 길게. */
const ASSEMBLED_MS = 700;

/**
 * 휘장은 편성판이 처음 보일 때 한 번만 조립된다. 섞기는 되풀이해 누르는 버튼이라 그때마다 열 개가 다시 조립되면
 * 누가 어디로 갔는지가 묻힌다. 그래서 휘장이 처음 생긴 순간에만 data-seen을 달고, 나중에 새로 생긴 휘장은 다 그려진 채로 둔다.
 */
export function useEmblemsOnce(boards: RefObject<HTMLElement | null>) {
  const assembled = useRef(false);
  useLayoutEffect(() => {
    if (assembled.current) return;
    const emblems = boards.current!.querySelectorAll(".tier-emblem");
    if (emblems.length === 0) return;
    assembled.current = true;
    const mark = (state: string) => emblems.forEach((emblem) => emblem.setAttribute("data-seen", state));
    mark("");
    setTimeout(() => mark("done"), ASSEMBLED_MS);
  });
}
