// 팀 짜기에서 이름 옆에 붙는 내전 티어(두 팀 칸은 TeamBoards, 쉬는 사람은 BenchSection). 랭킹 화면과 같은 MMR 티어다.
// 운영자가 정하는 1~5티어는 기본이 비공개이고 이 화면은 공유해서 함께 보기도 하므로 여기에 쓰지 않는다.
import { useLayoutEffect, useRef, type RefObject } from "react";
import type { DraftPerson } from "../../../shared/draft";
import { ratingDivisionOf, ratingTierOf, type RatingOptions, type RatingTable } from "../../../shared/rating";
import { PlayerMark } from "../../playerMark";
import { TierEmblem } from "../../rankBadges";
import "../../styles/16-mmr-tier.css";

export interface SeatRating {
  rating: number;
  placed: boolean;
}

/**
 * 사람별 점수와 배치 완료 여부. 쉬는 사람은 초안(draft.people)에 없으므로 부르는 쪽이 함께 넘긴다. 배치를 마친 사람이 한 명도 없으면 null이다:
 * 새 모임에서 열 칸이 모두 "배치 중"이면 알려 주는 것 없이 줄만 늘어난다.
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

/** 이름 앞 그림: 티어 휘장. 배치 중이거나 기록이 없으면 이름 첫 글자 문양을 그대로 둔다. */
export function SeatMark(props: { name: string; seat: SeatRating | undefined }) {
  return props.seat?.placed ? <TierEmblem rating={props.seat.rating} placed /> : <PlayerMark name={props.name} size="small" />;
}

/** 티어 글자("골드 III"). 휘장은 꾸밈이라 화면 읽기에서 숨기므로 뜻은 이 글자가 전한다. */
export function SeatTier(props: { seat: SeatRating | undefined }) {
  if (!props.seat) return null;
  const { rating, placed } = props.seat;
  const tier = ratingTierOf(rating, placed);
  if (!tier) return <span className="seat-tier">배치 중</span>;
  return (
    <span className={`seat-tier mmr-tier-tone-${tier.key}`}>
      {tier.short} {ratingDivisionOf(rating, placed)}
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
