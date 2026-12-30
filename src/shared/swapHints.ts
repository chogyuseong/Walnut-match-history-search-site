import { avoidViolations } from "./avoid";
import { swapPeople, violatedConstraints, type AvoidMap, type Draft } from "./draft";
import { EVEN_MARGIN, FULL_PERCENT, forecastBluePercent, isEvenForecast, teamExpectation } from "./forecast";
import { swapWithBench } from "./prepTools";
import type { RatingOptions, RatingTable } from "./rating";
import { repeatSupporterIds, type RotationContext } from "./rotation";
import type { ExpectationCalibration } from "./upset";

/**
 * 준비 화면의 "바꾸면 몇 %"(TeamBoards·BenchSection)와 "이 둘을 바꾸면 비슷해져요"(Prep.tsx BalanceLine)의 계산.
 * 예상 승률 판과 같은 식(teamExpectation)·같은 보정값을 쓴다. 다른 식을 쓰면 눌러 본 뒤의 %가 미리 본 %와 달라진다.
 * 초안은 바꾸지 않는다. 실제로 바꾸는 것은 화면이 swapPeople·swapWithBench로 한다.
 */

/** 권하는 맞바꿈이 줄여야 하는 최소 쏠림(%p). 1~2%p는 바꾼 보람이 없는데 사람만 옮기게 된다. */
const MIN_GAIN = 3;
const HALF = FULL_PERCENT / 2;
/** 팽팽하다고 말하는 폭(%p). 문장의 "팽팽해요"와 같은 값이어야 한다. */
const EVEN_POINTS = EVEN_MARGIN * FULL_PERCENT;

export interface ForecastBasis {
  ratings: RatingTable;
  calibration: ExpectationCalibration;
  ratingOptions: Partial<RatingOptions>;
}

export interface EvenSwap {
  blueKey: string;
  redKey: string;
  /** 바꾼 뒤의 블루 예상 승률(정수 %). */
  bluePercent: number;
}

/**
 * key를 고른 상태에서 바꿀 수 있는 사람마다 바꾼 뒤의 블루 예상 승률(정수 %).
 * 상대 팀과 쉬는 사람만 담는다. 같은 팀끼리는 라인만 바뀌어 팀 평균이 그대로라 적을 숫자가 없다.
 * 배치를 마친 사람이 없어 예상을 믿기 어려우면 빈 맵이다.
 */
export function swapForecasts(draft: Draft, key: string, basis: ForecastBasis): Map<string, number> {
  const forecasts = new Map<string, number>();
  const picked = draft.slots.find((s) => s.key === key);
  if (!picked) return forecasts;
  const preview = (other: string, swapped: Draft) => {
    const after = expectationOf(swapped, basis);
    if (after.reliable) forecasts.set(other, forecastBluePercent(after));
  };
  for (const slot of draft.slots) {
    if (slot.team !== picked.team) preview(slot.key, swapPeople(draft, key, slot.key));
  }
  for (const person of draft.bench ?? []) preview(person.key, swapWithBench(draft, key, person.key));
  return forecasts;
}

/**
 * 블루 한 사람과 레드 한 사람을 바꿔 가장 비슷해지는 짝. 이미 팽팽하거나 MIN_GAIN만큼 나아지는 짝이 없으면 null.
 * 팽팽한 범위에 드는 짝끼리는 라인이 그대로인 쪽을 먼저 고른다. 51%와 53%의 차이보다 두 사람의 라인이 안 바뀌는 편이 낫다.
 * 고정한 사람은 건드리지 않고, 팀 조건·기피 라인·서포터 순환을 지금보다 더 어기는 짝은 권하지 않는다.
 */
export function evenSwap(
  draft: Draft,
  basis: ForecastBasis,
  limits: { avoid: AvoidMap; ctx: RotationContext },
): EvenSwap | null {
  const now = expectationOf(draft, basis);
  if (!now.reliable || isEvenForecast(now)) return null;
  const nowGap = Math.abs(forecastBluePercent(now) - HALF);
  const broken = (d: Draft) => [
    violatedConstraints(d).length,
    avoidViolations(d, limits.avoid).length,
    repeatSupporterIds(d, limits.ctx).length,
  ];
  const brokenNow = broken(draft);

  let best: { swap: EvenSwap; rank: number[] } | null = null;
  const movable = draft.slots.filter((s) => !s.locked);
  for (const blue of movable.filter((s) => s.team === "A")) {
    for (const red of movable.filter((s) => s.team === "B")) {
      const swapped = swapPeople(draft, blue.key, red.key);
      const bluePercent = forecastBluePercent(expectationOf(swapped, basis));
      const gap = Math.abs(bluePercent - HALF);
      if (nowGap - gap < MIN_GAIN) continue;
      if (broken(swapped).some((count, i) => count > brokenNow[i]!)) continue;
      const rank = [Math.max(gap, EVEN_POINTS), blue.position === red.position ? 0 : 1, gap];
      if (!best || comesBefore(rank, best.rank)) {
        best = { swap: { blueKey: blue.key, redKey: red.key, bluePercent }, rank };
      }
    }
  }
  return best?.swap ?? null;
}

function expectationOf(draft: Draft, basis: ForecastBasis) {
  return teamExpectation(draft, basis.ratings, basis.calibration, basis.ratingOptions);
}

/** 앞 칸부터 견줘 작은 쪽이 먼저. 모두 같으면 먼저 찾은 짝(탑 쪽)을 남긴다. */
function comesBefore(a: readonly number[], b: readonly number[]): boolean {
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && a[at]! < b[at]!;
}
