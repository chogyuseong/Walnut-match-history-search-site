// 모임 링크의 두 화면(편성 ViewerLive.tsx, 조회 첫 화면 Viewer.tsx)이 같이 쓰는 부품: 메뉴, "내 이름" 저장과 고르기, 상위 3명.
// 편성 화면은 휴대폰에서 바로 뜨도록 따로 작은 묶음으로 받으므로, 여기서 기록·통계 화면(screens/)을 불러오지 않는다.
import { useMemo, useState, type ReactNode } from "react";
import { lineRanking, personForms, rankAndSearch, recentResults } from "../shared/insights";
import type { Snapshot } from "../shared/types";
import { nameMap, rankClass, rateHueText, rateText, standingsOf } from "./format";
import { PersonCombobox } from "./personCombobox";
import { FormDots } from "./rateMeters";
import { NameWithTier, playerTiersOf, SeatMark, SeatTier } from "./seatTier";
import { LineIcon, type LineIconName } from "./ui";
import { go } from "./useApp";

export type ViewerTab = "now" | "home" | "search" | "records" | "ranking" | "champions";

/** 조회·예시 메뉴 칸의 아이콘. 좁은 화면 하단 메뉴에서만 보인다(운영자 주 메뉴와 같은 모양). */
export const VIEWER_TAB_ICON: Record<ViewerTab | "me", LineIconName> = {
  me: "me",
  now: "now",
  home: "summary",
  search: "search",
  records: "records",
  ranking: "ranking",
  champions: "champions",
};

/**
 * 조회 메뉴. member면(참가자로 연결한 모임, src/web/screens/Member.tsx) 맨 앞에 "내 정보"를 둔다.
 * 좁은 화면 하단 고정 줄은 6칸이 한계라("현재 경기"가 넘친다) member일 때 "챔피언"은 넓은 화면에만 두고,
 * 좁은 화면에서는 랭킹 화면 머리의 "챔피언 티어" 링크로 간다(styles.css .nav-wide-only).
 */
export function ViewerNav(props: { base: string; group: string; current: ViewerTab | "me"; member?: boolean }) {
  const item = (tab: ViewerTab | "me", label: string, wideOnly = false) => (
    <button
      type="button"
      className={wideOnly ? "link nav-wide-only" : "link"}
      aria-current={props.current === tab ? "page" : undefined}
      onClick={() => go(`${props.base}/${tab}`)}
    >
      <LineIcon name={VIEWER_TAB_ICON[tab]} />
      {label}
    </button>
  );
  return (
    <nav className="viewer-nav" aria-label="조회 메뉴">
      <strong>{props.group}</strong>
      <span>
        {props.member && <>{item("me", "내 정보")} </>}
        {item("now", "현재 경기")} {item("home", "요약")} {item("search", "검색")} {item("records", "기록")}{" "}
        {item("ranking", "랭킹")} {item("champions", "챔피언", props.member)}
      </span>
    </nav>
  );
}

/**
 * 이 기기에 저장한 "내 이름"(참가자 ID). 로그인이 아니라 화면 표시일 뿐이라 어떤 요청에도 싣지 않는다.
 * 편성 화면과 조회 첫 화면이 같은 값을 본다.
 */
export function useMyName(token: string): [string | null, (id: string | null) => void] {
  const key = `naejeon.me.${token}`;
  const [myId, setMyId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  });
  const choose = (id: string | null) => {
    setMyId(id);
    try {
      if (id) localStorage.setItem(key, id);
      else localStorage.removeItem(key);
    } catch {
      // 보관하지 못하면 이번 방문에만 적용된다.
    }
  };
  return [myId, choose];
}

/**
 * 맨 위 "내 자리" 카드. 이름을 안 골랐으면 찾는 칸을, 골랐으면 children(그 화면이 아는 내 자리)과 내 전적 링크를 둔다.
 * 쉬는 사람도 고를 수 있게 경기 명단이 아니라 모임의 참가자 전부에서 찾는다(보관·합쳐진 사람 제외).
 * form: 티어와 최근 승패 한 줄. 경기 중 내 자리를 볼 때는 자리가 먼저라 끈다.
 */
export function MyCard(props: {
  snapshot: Snapshot;
  base: string;
  meId: string | null;
  choose: (id: string | null) => void;
  pickHint: string;
  form: boolean;
  children?: ReactNode;
}) {
  const { snapshot, meId, choose } = props;
  const tiers = playerTiersOf(snapshot);
  const people = useMemo(
    () => snapshot.participants.filter((p) => p.status === "active").sort((a, b) => a.name.localeCompare(b.name, "ko")),
    [snapshot],
  );
  const forms = useMemo(() => personForms(snapshot.matches), [snapshot]);
  if (!meId) {
    return (
      <section className="card live-me" aria-label="내 자리">
        <p className="hint">{props.pickHint} 이 기기에서만 쓰는 표시이고 로그인이 아니에요.</p>
        <PersonCombobox label="내 이름" name="내 이름 찾기" placeholder="이름으로 찾기" people={people} tiers={tiers} onPick={choose} />
      </section>
    );
  }
  const results = recentResults(forms.get(meId));
  return (
    <section className="card live-me" aria-label="내 자리">
      {props.children}
      {props.form && (
        <p>
          <SeatTier seat={tiers?.get(meId)} /> {results.length > 0 && <span className="live-me-label">최근 승패</span>}{" "}
          <FormDots results={results} />
        </p>
      )}
      <p>
        <a className="link" href={`#${props.base}/p/${meId}`}>
          내 전적 보기 →
        </a>{" "}
        <button type="button" className="link" onClick={() => choose(null)}>
          이름 바꾸기
        </button>
      </p>
    </section>
  );
}

const TOP_SHOWN = 3;

/** 경기가 없을 때 명단 아래에 두는 순위 맛보기. 순서는 요약 화면의 "승률 상위 5명"과 같다(누적 승률). */
export function TopPlayers(props: { snapshot: Snapshot; base: string }) {
  const { snapshot, base } = props;
  const top = useMemo(
    () => rankAndSearch(lineRanking(snapshot.matches, null), standingsOf(snapshot), nameMap(snapshot), "rate", "").ranked.slice(0, TOP_SHOWN),
    [snapshot],
  );
  if (top.length === 0) return null;
  const tiers = playerTiersOf(snapshot);
  return (
    <section aria-label="승률 상위">
      <div className="section-head">
        <h2>승률 상위 {top.length}명 (전체)</h2>
        <button type="button" className="link" onClick={() => go(`${base}/home`)}>
          요약 보기
        </button>
      </div>
      <ul className="list list-card">
        {top.map((r) => (
          <li key={r.participantId}>
            <button type="button" className="list-row" onClick={() => go(`${base}/p/${r.participantId}`)}>
              <SeatMark name={r.name} seat={tiers?.get(r.participantId)} size="small" />
              <NameWithTier
                before={
                  <>
                    <span className={rankClass(r.rank)}>{r.rank}</span>{" "}
                  </>
                }
                name={r.name}
                seat={tiers?.get(r.participantId)}
                marked
              />
              <span className="stat">
                <span className={rateHueText(r.wins, r.games)}>{rateText(r.wins, r.games)}</span> · {r.wins}승 {r.games - r.wins}패
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
