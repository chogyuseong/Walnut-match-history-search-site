/*
 * 개인 기록 화면(Person.tsx) 맨 위 프로필의 왼쪽 칸: 큰 휘장 + 티어 이름 + MMR + 칭호. 오른쪽 칸(승률 고리)은 고른 범위의 값이고
 * 이 칸은 범위와 무관한 누적이라, 칸 머리에 "누적 N경기"를 적어 둘을 구분한다. 예전에는 "내전 티어" 카드가 따로 있어 승패와
 * 승률이 바로 아래 요약 카드와 똑같이 두 번 나왔다(2026-12-24에 합침).
 * 지금이 가장 높은 기록이면 이름 옆에 "최고 기록" 배지를, 아니면 배치를 마친 뒤 가장 높았던 티어를 한 줄로 적는다.
 * 배치 중에는 휘장 대신 진행 판수를 쓴다(낮은 티어처럼 보이지 않게).
 */
import type { ReactNode } from "react";
import { placedPeakOf, ratingDivisionOf, ratingTierOf, RATING_RECENT_GAMES, shownRating, signedDelta, type PersonRating } from "../shared/rating";
import { TierEmblem } from "./rankBadges";
import "./styles/16-mmr-tier.css";

export function ProfileTier(props: {
  /** 확정 경기가 없으면 비운다. */
  rating: PersonRating | null;
  standing: { games: number; done: boolean };
  placementGames: number;
  /** 칭호 표식(TitleBadge). 칭호도 누적 기준이라 이 칸에 둔다. */
  title: ReactNode;
}) {
  const { rating, standing } = props;
  const tier = rating && ratingTierOf(rating.rating, standing.done);
  const peak = rating && placedPeakOf(rating, props.placementGames);
  const peakIsNow = rating !== null && peak !== null && shownRating(peak) === shownRating(rating.rating);
  const peakTier = peak === null || peakIsNow ? null : ratingTierOf(peak, standing.done);

  return (
    <div className="profile-tier" role="group" aria-label="내전 티어">
      <p className="tile-label">내전 티어 · 누적 {standing.games}경기</p>
      <div className="ps-hero">
        {tier && (
          <div className="tier-frame">
            <TierEmblem rating={rating.rating} placed={standing.done} />
          </div>
        )}
        <div className="ps-main">
          {tier ? (
            <p className={`tier-name mmr-tier-tone-${tier.key}`}>
              {tier.name} {ratingDivisionOf(rating.rating, standing.done)}
              {peakIsNow && <span className="tier-badge">최고 기록</span>}
            </p>
          ) : (
            <p className="tier-name">
              배치 진행 중 {standing.games}/{props.placementGames}
            </p>
          )}
          {rating && (
            <p className="tier-sub">
              <span className="nowrap">MMR {shownRating(rating.rating)}</span> ·{" "}
              <span className="nowrap">
                최근 {Math.min(RATING_RECENT_GAMES, rating.games)}경기 {signedDelta(rating.delta10)}
              </span>
            </p>
          )}
          {peakTier && (
            <p className="tier-sub">
              최고 기록{" "}
              <span className={`mmr-tier-tone-${peakTier.key}`}>
                {peakTier.name} {ratingDivisionOf(peak!, standing.done)}
              </span>{" "}
              · <span className="nowrap">MMR {shownRating(peak!)}</span>
            </p>
          )}
          {props.title && <p>{props.title}</p>}
        </div>
      </div>
    </div>
  );
}
