import { describe, expect, it } from "vitest";
import { recommendTeams } from "../src/shared/recommend";
import { candidateChips } from "../src/web/screens/prep/candidateChips";

// 팀 추천 창의 요약 칩(candidateChips.ts). 최하위 티어 이름은 모임의 티어 수를 따른다.

/** 1티어 한 명, 최하위 한 명, 미지정 한 명, 나머지는 2티어인 열 명의 첫 추천 후보. */
function firstChips(tierCount: number): string[] {
  const people = Array.from({ length: 10 }, (_, i) => ({
    key: `p${i}`,
    skillGroup: i === 0 ? 1 : i === 1 ? tierCount : i === 2 ? null : 2,
  }));
  const weights = Array.from({ length: tierCount }, (_, i) => tierCount - i);
  return candidateChips(recommendTeams(people, weights, 1)[0]!, tierCount).map((chip) => chip.label);
}

describe("candidateChips", () => {
  it.each([2, 5, 6, 8])("티어 %i단계: 최하위 칩은 마지막 티어 이름이다", (tierCount) => {
    expect(firstChips(tierCount)).toEqual(["티어 차", "1티어", `${tierCount}티어`, "미지정"]);
  });
});
