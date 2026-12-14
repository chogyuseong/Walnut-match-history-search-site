/*
 * 개인 기록 화면(Person.tsx) 맨 위의 "내전 티어" 카드. 전적 사이트의 랭크 카드처럼 큰 휘장 + 티어 이름 + 점수를 한 덩어리로 보여 준다
 * (2026-12-14 사용자 요청, 캡처로 받은 배치만 참고했고 그림·색은 이 사이트 것이다).
 * 윗줄은 지금 티어와 누적 승패, 아랫줄은 배치를 마친 뒤 가장 높았던 MMR의 티어다(지금이 최고면 아랫줄 대신 윗줄 티어 이름 옆에 "최고 기록" 배지). MMR은 범위 필터와 무관한 누적 기준이라
 * 범위가 붙는 "요약" 카드와 나눠 두었다. 배치 중에는 휘장 대신 진행 판수를 쓴다(낮은 티어처럼 보이지 않게).
 */
import { placedPeakOf, ratingDivisionOf, ratingTierOf, RATING_RECENT_GAMES, RATING_TIER_HELP, shownRating, signedDelta, type PersonRating } from "../shared/rating";
import { rateHueText, rateText } from "./format";
import { TierEmblem } from "./rankBadges";
import { Help } from "./screenKit";
import "./styles/16-mmr-tier.css";

interface TierStanding {
  games: number;
  wins?: number;
  losses?: number;
  done: boolean;
}

export function TierCard(props: { rating: PersonRating; standing: TierStanding; placementGames: number }) {
  const { rating, standing } = props;
  const placed = standing.done;
  const tier = ratingTierOf(rating.rating, placed);
  const placedPeak = placedPeakOf(rating, props.placementGames);
  const peakIsNow = shownRating(placedPeak) === shownRating(rating.rating);
  const peakTier = peakIsNow ? null : ratingTierOf(placedPeak, placed);
  const wins = standing.wins ?? 0;
  const losses = standing.losses ?? 0;
  const games = wins + losses;
  const recent = `최근 ${Math.min(RATING_RECENT_GAMES, rating.games)}경기 ${signedDelta(rating.delta10)}`;

  return (
    <section className="card tier-card full" aria-label="내전 티어">
      <h2>내전 티어 (누적 기준)</h2>
      <div className="tier-card-row">
        <div className="tier-card-frame">
          <TierEmblem rating={rating.rating} placed={placed} />
        </div>
        <div>
          {tier ? (
            <p className={`tier-card-name mmr-tier-tone-${tier.key}`}>
              {tier.name} {ratingDivisionOf(rating.rating, placed)}
              {peakIsNow && <span className="tier-card-badge is-inline">최고 기록</span>}
            </p>
          ) : (
            <p className="tier-card-name">배치 진행 중</p>
          )}
          <p className="tier-card-sub">
            {!tier && <span className="nowrap">{standing.games}/{props.placementGames}경기 · </span>}
            <span className="nowrap">MMR {shownRating(rating.rating)}</span> · <span className="nowrap">{recent}</span>
          </p>
        </div>
        {games > 0 && (
          <div className="tier-card-record">
            <p className="tier-card-sub">
              {wins}승 {losses}패
            </p>
            <p className={`tier-card-sub ${rateHueText(wins, games)}`}>승률 {rateText(wins, games)}</p>
          </div>
        )}
      </div>
      {peakTier && (
        <div className="tier-card-row is-peak">
          <div className="tier-card-frame">
            <TierEmblem rating={placedPeak} placed={placed} />
          </div>
          <div>
            <p className={`tier-card-name mmr-tier-tone-${peakTier.key}`}>
              {peakTier.name} {ratingDivisionOf(placedPeak, placed)}
            </p>
            <p className="tier-card-sub">MMR {shownRating(placedPeak)}</p>
          </div>
          <span className="tier-card-badge">최고 기록</span>
        </div>
      )}
      <Help label="티어 나누는 법">{RATING_TIER_HELP} 배치 중에는 티어를 붙이지 않아요.</Help>
    </section>
  );
}
