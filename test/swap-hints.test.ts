import { describe, expect, it } from "vitest";
import { addConstraint, swapPeople, toggleLock, type Draft, type DraftSlot } from "../src/shared/draft";
import { forecastBluePercent, teamExpectation } from "../src/shared/forecast";
import { swapWithBench, withBench } from "../src/shared/prepTools";
import type { RatingTable } from "../src/shared/rating";
import type { RotationContext } from "../src/shared/rotation";
import { evenSwap, swapForecasts, type ForecastBasis } from "../src/shared/swapHints";
import { POSITIONS, type Team } from "../src/shared/types";
import { UNCALIBRATED } from "../src/shared/upset";

// 준비 화면의 "바꾸면 몇 %"와 "이 둘을 바꾸면 비슷해져요"(src/shared/swapHints.ts).

const people = Array.from({ length: 10 }, (_, i) => ({ key: `p:p${i}`, name: `사람${i}`, participantId: `p${i}` }));
const resting = { key: "p:p10", name: "사람10", participantId: "p10" };
const off: RotationContext = { enabled: false, cycleId: null, usedIds: new Set(), eventCount: 0 };
const free = { avoid: {}, ctx: off };

/** p0~p4가 블루 탑~서폿, p5~p9가 레드 탑~서폿. */
function lineup(): Draft {
  const slots: DraftSlot[] = people.map((p, i) => ({
    key: p.key,
    team: (i < 5 ? "A" : "B") as Team,
    position: POSITIONS[i % 5]!,
    locked: false,
  }));
  return {
    formatVersion: 1,
    groupId: "g",
    baseLiveVersion: 0,
    createdAt: "2026-12-30T00:00:00.000Z",
    people,
    slots,
    draws: {},
    previousSlots: null,
    origin: "new",
    seed: 1,
    teamASide: "blue",
  };
}

/** 사람 순서대로 MMR을 준다. games가 0이면 배치 전이라 예상을 믿지 않는다. */
function basisOf(mmr: readonly number[], games = 20): ForecastBasis {
  const ratings = new Map(mmr.map((rating, i) => [`p${i}`, { rating, games }])) as unknown as RatingTable;
  return { ratings, calibration: UNCALIBRATED, ratingOptions: {} };
}

const percentOf = (draft: Draft, basis: ForecastBasis) =>
  forecastBluePercent(teamExpectation(draft, basis.ratings, basis.calibration, basis.ratingOptions));

const lopsided = [1500, 1400, 1350, 1300, 1250, 1200, 1150, 1100, 1050, 1000, 1500];

describe("바꾸기 전에 미리 보는 예상 승률", () => {
  it("상대 팀 다섯 명과 쉬는 사람만 담고, 실제로 바꾼 뒤의 %와 같다", () => {
    const draft = withBench(lineup(), [resting]);
    const basis = basisOf(lopsided);
    const forecasts = swapForecasts(draft, "p:p0", basis);
    expect([...forecasts.keys()].sort()).toEqual(["p:p10", "p:p5", "p:p6", "p:p7", "p:p8", "p:p9"]);
    for (const key of ["p:p5", "p:p7", "p:p9"]) {
      expect(forecasts.get(key)).toBe(percentOf(swapPeople(draft, "p:p0", key), basis));
    }
    expect(forecasts.get("p:p10")).toBe(percentOf(swapWithBench(draft, "p:p0", "p:p10"), basis));
  });

  it("레드 사람을 골라도 숫자는 블루 기준이다", () => {
    const basis = basisOf(lopsided);
    expect(swapForecasts(lineup(), "p:p5", basis).get("p:p0")).toBe(swapForecasts(lineup(), "p:p0", basis).get("p:p5"));
  });

  it("배치를 마친 사람이 없으면 아무 숫자도 내지 않는다", () => {
    expect(swapForecasts(lineup(), "p:p0", basisOf(lopsided, 0)).size).toBe(0);
    expect(evenSwap(lineup(), basisOf(lopsided, 0), free)).toBeNull();
  });
});

describe("두 사람만 바꿔 비슷하게", () => {
  it("권한 짝을 바꾸면 적힌 %가 되고 지금보다 반반에 가깝다", () => {
    const basis = basisOf(lopsided);
    const swap = evenSwap(lineup(), basis, free)!;
    const after = percentOf(swapPeople(lineup(), swap.blueKey, swap.redKey), basis);
    expect(after).toBe(swap.bluePercent);
    expect(Math.abs(after - 50)).toBeLessThan(Math.abs(percentOf(lineup(), basis) - 50));
  });

  it("한 번으로 팽팽해지지 않으면 25가지 가운데 가장 가까운 짝을 고른다", () => {
    const basis = basisOf([2000, 2000, 2000, 2000, 2000, 1000, 1000, 1000, 1000, 1000]);
    const swap = evenSwap(lineup(), basis, free)!;
    const gaps = people
      .slice(0, 5)
      .flatMap((a) => people.slice(5).map((b) => Math.abs(percentOf(swapPeople(lineup(), a.key, b.key), basis) - 50)));
    expect(Math.abs(swap.bluePercent - 50)).toBe(Math.min(...gaps));
  });

  it("이미 팽팽하면 권하지 않는다", () => {
    expect(evenSwap(lineup(), basisOf(Array(10).fill(1200)), free)).toBeNull();
  });

  it("팽팽해지는 짝이 여럿이면 라인이 그대로인 쪽을 고른다", () => {
    // 블루 탑·미드가 강하다. 미드를 레드 누구와 바꿔도 팽팽해지므로 라인이 그대로인 미드끼리가 뽑혀야 한다.
    const basis = basisOf([1300, 1200, 1400, 1200, 1200, 1200, 1200, 1250, 1200, 1200]);
    const swap = evenSwap(lineup(), basis, free)!;
    const position = (key: string) => lineup().slots.find((s) => s.key === key)!.position;
    expect(position(swap.blueKey)).toBe(position(swap.redKey));
    expect(Math.abs(swap.bluePercent - 50)).toBeLessThanOrEqual(5);
  });

  it("고정한 사람은 옮기자고 하지 않는다", () => {
    const basis = basisOf(lopsided);
    const first = evenSwap(lineup(), basis, free)!;
    const next = evenSwap(toggleLock(lineup(), first.blueKey), basis, free);
    expect(next?.blueKey).not.toBe(first.blueKey);
  });

  it("팀 조건이나 기피 라인을 새로 어기는 짝은 뺀다", () => {
    const basis = basisOf(lopsided);
    const first = evenSwap(lineup(), basis, free)!;
    const mate = people.slice(0, 5).find((p) => p.key !== first.blueKey)!.key;
    const tied = addConstraint(lineup(), { kind: "same", a: first.blueKey, b: mate });
    expect(evenSwap(tied, basis, free)?.blueKey).not.toBe(first.blueKey);

    const bluePosition = lineup().slots.find((s) => s.key === first.blueKey)!.position;
    const avoiding = evenSwap(lineup(), basis, { ...free, avoid: { [first.redKey]: [bluePosition] } });
    expect(avoiding).not.toEqual(first);
  });
});
