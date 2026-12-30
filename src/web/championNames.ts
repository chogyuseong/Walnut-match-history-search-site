import { useEffect, useState } from "react";
import type { MatchView } from "../shared/types";
import { importWithReload } from "./chunkReload";

/**
 * 오늘·요약 화면의 챔피언 이름 함수. 이 두 화면은 사이트에 들어오면 처음 뜨는 곳이라 챔피언 목록(shared/champions.ts)을
 * 정적으로 가져오지 않고, 챔피언이 기록된 경기가 보일 때만 따로 받는다. 기록·챔피언 티어처럼 목록을 이미 싣는 화면은
 * championName을 바로 쓰면 된다.
 *
 * 받기 전에는 빈 이름을 준다. 초상화는 이름 없이 키만으로 그리므로 처음부터 제자리에 있고, 나중에 이름이 와도
 * 카드 높이가 바뀌지 않는다(이름은 title과 화면 읽기 글에만 쓴다).
 */
type ChampionNameOf = (key: string) => string;

const notYet: ChampionNameOf = () => "";
let received: ChampionNameOf = notYet;

export function useChampionNames(matches: readonly MatchView[]): ChampionNameOf {
  const [nameOf, setNameOf] = useState<ChampionNameOf>(() => received);
  const recorded = matches.some((m) => m.roster.some((r) => r.champion));
  useEffect(() => {
    if (!recorded) return;
    // 못 받으면(오프라인) 이름 없이 초상화만 보인다.
    importWithReload(() => import("../shared/champions")).then(
      ({ championName }) => {
        received = championName;
        setNameOf(() => championName);
      },
      () => undefined,
    );
  }, [recorded]);
  return nameOf;
}
