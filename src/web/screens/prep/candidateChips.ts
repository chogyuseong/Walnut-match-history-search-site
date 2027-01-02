// 팀 추천 창(EditDialogs.tsx RecommendDialog)의 후보마다 붙는 균형 요약 칩.
import { priorityLabel } from "../../../shared/priority";
import type { TeamCandidate } from "../../../shared/recommend";

export interface Chip {
  label: string;
  value: string;
  tone?: "good";
}

/**
 * 양 팀 모두 0인 칸(0:0)은 칩을 만들지 않는다.
 * tierCount는 추천을 계산한 가중치의 길이(모임의 티어 수, 2~8)여야 한다. bottomCount가 그 길이로 센 최하위 티어 인원이다.
 */
export function candidateChips(candidate: TeamCandidate, tierCount: number): Chip[] {
  const { sumDiff, topCount, bottomCount, unassignedCount, repeatPairs } = candidate;
  const versus = ([a, b]: readonly [number, number]) => `${a}:${b}`;
  const chips: Chip[] = [{ label: "티어 차", value: sumDiff === 0 ? "균형" : String(sumDiff), tone: sumDiff === 0 ? "good" : undefined }];
  if (topCount[0] + topCount[1] > 0) chips.push({ label: priorityLabel(1), value: versus(topCount) });
  if (bottomCount[0] + bottomCount[1] > 0) chips.push({ label: priorityLabel(tierCount), value: versus(bottomCount) });
  if (unassignedCount[0] + unassignedCount[1] > 0) chips.push({ label: priorityLabel(null), value: versus(unassignedCount) });
  if (repeatPairs !== undefined)
    chips.push({ label: "최근 같은 팀 반복", value: `${repeatPairs}번`, tone: repeatPairs === 0 ? "good" : undefined });
  return chips;
}
