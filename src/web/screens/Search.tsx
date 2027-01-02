import { useEffect, useMemo, useRef, useState } from "react";
import { newestFirst } from "../../shared/insights";
import { parseDateQuery, textContains } from "../../shared/search";
import { localDate, matchesInScope, personRecords, searchByName, placementGamesOf } from "../../shared/stats";
import type { Snapshot } from "../../shared/types";
import { NameWithTier, playerTiersOf, SeatMark, SeatTier } from "../seatTier";
import { nameMap, rateHueText, rateText, standingsOf } from "../format";
import { MatchCard, useExpectations, useLaneRivals } from "../matchCard";
import { arrivedByBack } from "../nav";
import { addRecentSearch, loadRecentSearches, saveRecentSearches } from "../recentSearch";
import { pushHashQuery, readHashQuery, readHashShown, replaceHashQuery } from "../searchHash";
import { SEARCH_FOCUS_EVENT, takeSearchFocus } from "../searchRoute";
import { ALL_TIME_SCOPE, ScopeBasis } from "../routeScope";
import { RateBar } from "../rateMeters";
import { ScreenHead, useMediaQuery } from "../screenKit";
import { StandingNote } from "../rankBadges";
import { useScrollMemory } from "../scrollMemory";
import { LineIcon, useSearchJump } from "../ui";
import "../styles/27-search-wide.css";

/** 경기 결과를 처음에 보여주는 수와 "더 보기"로 더 여는 수. */
const MATCH_PAGE = 20;

/**
 * 검색 주소별로 마지막에 연 경기. 경기 상세에서 뒤로 오면 그 카드에 초점을 돌려줘 키보드로 이어서 훑게 한다.
 * 스크롤 위치(scrollMemory.ts)처럼 이 창 메모리에만 둔다. 열쇠가 주소 전체라 질의·펼친 수가 다르면 따로 기억한다.
 */
const openedMatchByHash = new Map<string, string>();

/** 주소에 적힌 펼친 수. 기본 쪽보다 작거나 없으면 기본 쪽. */
function initialMatchShown(): number {
  return Math.max(MATCH_PAGE, readHashShown());
}

/**
 * "참가 경기 보기": 같은 모임 주소 아래의 기록 화면을 이 사람 조건·전체 기간으로 연다(조건 이름은 recordsView.tsx "보기 조건 ↔ 주소").
 * 지금 주소의 ".../search"를 ".../records"로 바꾸므로 운영자(#/search)·모임 링크(#/v/토큰/search)·참가 중인 모임·예시가
 * 따로 길을 넘겨주지 않아도 된다. App.tsx에서 넘기지 않는 것은 첫 화면 묶음 예산(check:bundle 17KB) 때문이기도 하다.
 */
function personMatchesHash(personId: string): string {
  const path = location.hash.replace(/\?.*$/, "").replace(/\/search$/, "/records");
  return `${path}?scope=all&who=${encodeURIComponent(personId)}`;
}

/** 사람 결과가 이 수 이하일 때만 줄마다 "참가 경기 보기"를 단다. 초성 한 글자처럼 여러 명이 걸리면 줄만 길어진다. */
const MATCH_LINK_MAX_PEOPLE = 3;

/** 검색 전 PC 화면에 까는 사람 수. 1200px에서 다섯 칸씩 여섯 줄이라, 더 많은 모임도 판이 한 화면 안에서 끝난다. */
const BOARD_PEOPLE = 30;

/** "2026-11-07" → "11월 7일"(올해가 아니면 "2025년 11월 7일"). */
function dateTitle(date: string, today: string): string {
  const md = `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
  return date.slice(0, 4) === today.slice(0, 4) ? md : `${date.slice(0, 4)}년 ${md}`;
}

/**
 * 전적 검색. 운영자와 모임 링크가 같은 화면을 쓴다.
 * 범위 없이 모임 전체 누적 기록에서 찾고, 이름 일치도 순으로 보여준다(배치 여부로 순서를 바꾸지 않는다).
 * 이름은 공백·대소문자를 무시하고 초성("ㄱㅅ")으로도 찾는다(shared/search.ts).
 * 승률·경기 수·배치·칭호는 기록·개인 통계·그래프와 같은 누적 값이다.
 * "두 사람 비교"를 켜면 결과를 눌러 두 사람을 고르고 비교 화면으로 간다.
 *
 * 경기 검색: 질의가 날짜 꼴(11/7, 11월 7일, 2026-11-07 …)이면 그날(모임 시간대) 경기를, 아니면 메모에 질의가 든 경기를
 * 사람 결과 아래에 경기 카드로 보여준다. 미진행 취소 경기는 기록 화면처럼 빼고, 결과 미입력·제외 경기는 상태를 적어 보여준다.
 *
 * 질의는 주소(#/search?q=…)에 들어가 뒤로 가기·링크 공유가 된다(searchRoute.ts). 최근 검색어는 이 기기에 모임별로 남긴다.
 */
export function Search(props: {
  snapshot: Snapshot;
  openPerson: (id: string) => void;
  openCompare?: (a: string, b: string) => void;
  /** 경기 결과를 눌렀을 때 경기 상세로 간다. 없으면 경기 검색을 하지 않는다. */
  openMatch?: (id: string) => void;
}) {
  const { snapshot } = props;
  const groupId = snapshot.group.id;
  const tz = snapshot.group.timezone;
  const [query, setQuery] = useState(readHashQuery);
  const [comparing, setComparing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>(() => loadRecentSearches(groupId));
  // 펼친 수는 주소(&n=)에도 적어, 경기 상세에 다녀오면 같은 길이로 다시 그린다. 그래야 되돌린 스크롤 위치가 같은 경기를 가리킨다.
  const [matchShown, setMatchShown] = useState(initialMatchShown);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultJump = useSearchJump<HTMLDivElement>();
  const records = useMemo(() => personRecords(snapshot.matches), [snapshot]);
  const standing = useMemo(() => standingsOf(snapshot), [snapshot]);
  const placementGames = placementGamesOf(snapshot.group.settings);
  const tiers = playerTiersOf(snapshot);
  const nameOfId = useMemo(() => nameMap(snapshot), [snapshot]);
  const expectation = useExpectations(snapshot);
  const laneRivals = useLaneRivals(snapshot);
  // 확정된 경기가 있는 사람과, 아직 경기가 없는 활성 참가자를 모두 찾을 수 있다.
  const people = useMemo(
    () =>
      snapshot.participants
        .filter((p) => p.status === "active" || records.has(p.id))
        .map((p) => {
          const r = records.get(p.id);
          return { id: p.id, name: p.name, games: r?.games ?? 0, wins: r?.wins ?? 0, losses: r?.losses ?? 0 };
        }),
    [snapshot, records],
  );
  const blank = query.trim() === "";
  // 폰에서는 판이 검색 칸 아래로 길게 이어지고 키보드에 가리므로 PC에서만 그린다.
  const wide = useMediaQuery("(min-width: 1200px)");
  const board = useMemo(
    () =>
      people
        .filter((p) => p.games > 0)
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, "ko"))
        .slice(0, BOARD_PEOPLE),
    [people],
  );
  const found = blank ? [] : searchByName(people, query);
  // onSubmit → choose가 화면을 바꾸는 경우: 한 명만 맞고, 비교 중이 아니거나 그 사람이 비교의 두 번째 사람일 때.
  const leavesOnSubmit =
    found.length === 1 &&
    (!comparing || (picked.length === 1 && picked[0] !== found[0]!.id && props.openCompare !== undefined));
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "";
  // 최근 검색 칩. 한 사람만 뜻하는 검색어("방")는 그 사람의 이름과 티어로 보이고, 같은 사람이 되면 하나로 합친다. 날짜·메모는 친 글자 그대로다.
  const recentChips = new Map(
    recent.map((q) => {
      const hits = searchByName(people, q);
      const person = hits.length === 1 ? hits[0] : hits.find((p) => p.name === q);
      return [person?.name ?? q, person?.id] as const;
    }),
  );

  // 경기 검색: 날짜 꼴이면 그날 경기, 아니면 메모. 미진행 취소는 기록 화면처럼 뺀다.
  const today = localDate(new Date().toISOString(), tz);
  const date = blank ? null : parseDateQuery(query, today);
  const matchHits = useMemo(() => {
    if (blank || !props.openMatch || comparing) return [];
    const visible = newestFirst(matchesInScope(snapshot, { kind: "all" }));
    if (date) return visible.filter((m) => localDate(m.playedAt, tz) === date);
    return visible.filter((m) => textContains(m.memo, query));
  }, [blank, props.openMatch, comparing, snapshot, date, tz, query]);

  // 입력하는 동안 주소의 질의와 펼친 수를 고친다(기록은 쌓지 않는다).
  useEffect(() => {
    replaceHashQuery(query, matchShown > MATCH_PAGE ? matchShown : 0);
  }, [query, matchShown]);

  useScrollMemory();
  // 뒤로 와서 처음 그릴 때만: 마지막에 연 경기 카드에 초점. 스크롤은 위 useScrollMemory가 맞추므로 초점은 화면을 움직이지 않게 준다.
  useEffect(() => {
    if (!arrivedByBack()) return;
    const openedId = openedMatchByHash.get(location.hash);
    if (!openedId) return;
    document
      .querySelector<HTMLElement>(`[data-match-id="${CSS.escape(openedId)}"] .mc-main`)
      ?.focus({ preventScroll: true });
  }, []);

  // 뒤로 가기·최근 검색어로 주소가 바뀌면 입력 칸을 맞춘다.
  useEffect(() => {
    const onHash = () => {
      setQuery(readHashQuery());
      setMatchShown(initialMatchShown());
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // 단축키 "/"로 들어왔으면 입력 칸에 초점(모바일에서 키보드가 튀지 않게 autoFocus는 쓰지 않는다).
  useEffect(() => {
    const focus = () => {
      if (takeSearchFocus()) inputRef.current?.focus();
    };
    focus();
    window.addEventListener(SEARCH_FOCUS_EVENT, focus);
    return () => window.removeEventListener(SEARCH_FOCUS_EVENT, focus);
  }, []);

  function remember(q: string) {
    const next = addRecentSearch(recent, q);
    if (next.length === recent.length && next.every((item, i) => item === recent[i])) return;
    setRecent(next);
    saveRecentSearches(groupId, next);
  }

  function choose(id: string) {
    if (!comparing) {
      // 친 글자("방")가 아니라 고른 사람을 남긴다. 나중에 봐도 누구를 찾았는지 알 수 있다.
      remember(nameOf(id));
      props.openPerson(id);
      return;
    }
    if (picked.includes(id)) {
      setPicked(picked.filter((p) => p !== id));
      return;
    }
    const next = [...picked, id];
    if (next.length === 2 && props.openCompare) {
      props.openCompare(next[0]!, next[1]!);
      return;
    }
    setPicked(next);
    setQuery("");
  }

  function searchAgain(q: string) {
    remember(q);
    setMatchShown(MATCH_PAGE);
    // 새 검색은 기록을 하나 쌓아 뒤로 가기로 앞 화면에 돌아올 수 있게 한다.
    pushHashQuery(q);
    setQuery(q);
  }

  const visibleMatches = matchHits.slice(0, matchShown);

  return (
    <div className="screen page-wide search-screen">
      <ScreenHead
        title="전적 검색"
        desc="모임의 전체 기록에서 사람과 경기를 찾아요"
        actions={
          props.openCompare && (
          <button
            type="button"
            className="secondary"
            aria-pressed={comparing}
            onClick={() => {
              setComparing(!comparing);
              setPicked([]);
            }}
          >
            {comparing ? "비교 그만두기" : "두 사람 비교"}
          </button>
          )
        }
      />
      <ScopeBasis snapshot={snapshot} scope={ALL_TIME_SCOPE} />
      {comparing && (
        <p className="note" role="status">
          {picked.length === 0
            ? "비교할 첫 번째 사람을 찾아 누르세요."
            : `${nameOf(picked[0]!)} 님과 비교할 두 번째 사람을 찾아 누르세요.`}
        </p>
      )}
      <form
        className="record-search"
        role="search"
        aria-label="전적 검색"
        onSubmit={(event) => {
          event.preventDefault();
          if (!blank && (comparing || found.length !== 1)) remember(query);
          // 이름이 하나만 맞으면 바로 개인 통계로(비교 중이면 그 사람을 고른다).
          if (found.length === 1) choose(found[0]!.id);
        }}
      >
        <label>
          {/* 경기도 찾는 검색이면 라벨에 그대로 적는다. "플레이어 이름"이면 날짜 검색이 되는 줄 모르고 지나친다. */}
          {props.openMatch ? "이름·날짜·메모 검색" : "플레이어 이름"}
          <span className="record-search-field">
            <LineIcon name="search" />
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder={props.openMatch ? "예: 호두, ㅎㄷ, 11/17" : "이름 일부만 넣어도 찾아요"}
              onKeyDown={(event) => {
                // 제출이 개인 통계(또는 두 사람 비교)로 바로 넘어가는 경우에는 옮기지 않는다.
                // 옛 화면이 스크롤을 시작한 채 화면이 바뀌면 새 화면이 중간부터 열린다.
                // 조합 중 Enter는 제출되지 않으니 그대로 옮긴다.
                if (event.key === "Enter" && !event.nativeEvent.isComposing && leavesOnSubmit) return;
                resultJump.onSearchKey(event);
              }}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMatchShown(MATCH_PAGE);
              }}
            />
          </span>
        </label>
        {props.openMatch && !comparing && (
          <p className="hint">초성(ㄱㅅ)으로도 찾고, 날짜(11/7)나 메모 글자를 넣으면 경기도 찾아요.<span className="shortcut-note"> 단축키: <kbd>/</kbd></span></p>
        )}
      </form>

      {blank && recentChips.size > 0 && !comparing && (
        <div className="recent-searches">
          <ul className="chips" aria-label="최근 검색어">
            {[...recentChips].map(([label, personId]) => (
              <li key={label}>
                <button type="button" className="chip secondary" onClick={() => searchAgain(label)}>
                  {label} {personId && <SeatTier seat={tiers?.get(personId)} />}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="link"
            aria-label="최근 검색어 지우기"
            onClick={() => {
              setRecent([]);
              saveRecentSearches(groupId, []);
            }}
          >
            지우기
          </button>
        </div>
      )}

      <div ref={resultJump.results} tabIndex={-1} className="search-results">
        {people.length === 0 ? (
          <p className="hint">아직 참가자가 없어요. 경기를 저장하면 이름으로 전적을 찾을 수 있어요.</p>
        ) : blank ? (
          <>
            <p className="hint">참가자 {people.length}명 중에서 찾아요.</p>
            {wide && board.length > 0 && (
              <section aria-label="많이 나온 사람">
                <h2>많이 나온 사람</h2>
                <ul className="list list-card pick-grid">
                  {board.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className={picked.includes(p.id) ? "list-row selected" : "list-row"}
                        aria-pressed={comparing ? picked.includes(p.id) : undefined}
                        onClick={() => choose(p.id)}
                      >
                        <SeatMark name={p.name} seat={tiers?.get(p.id)} />
                        <NameWithTier name={p.name} seat={tiers?.get(p.id)} marked />
                        <span className="hint">{p.games}경기</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : found.length === 0 ? (
          // 날짜로 경기를 찾을 때는 이름이 없다는 안내가 군더더기라 뺀다.
          date ? null : (
            <p className="hint">
              일치하는 이름이 없어요. 초성(ㄱㅅ)으로도 찾을 수 있어요.
              {props.openMatch &&
                !comparing &&
                matchHits.length === 0 &&
                " 경기는 날짜(11/7)나 메모 글자로 찾아요. 경기 번호와 챔피언으로는 찾지 않아요."}
            </p>
          )
        ) : (
          <section aria-label="검색 결과">
            <h2>검색 결과 {found.length}명</h2>
            <ul className="list list-card found-people">
              {found.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className={picked.includes(r.id) ? "list-row has-bar selected" : "list-row has-bar"}
                    aria-pressed={comparing ? picked.includes(r.id) : undefined}
                    onClick={() => choose(r.id)}
                  >
                    <SeatMark name={r.name} seat={tiers?.get(r.id)} />
                    <NameWithTier name={r.name} seat={tiers?.get(r.id)} placedOnly />
                    <span className="stat">
                      {r.games === 0 ? (
                        "확정된 경기 없음"
                      ) : (
                        <>
                          <span className={rateHueText(r.wins, r.games)}>
                            {rateText(r.wins, r.games)}
                          </span>{" "}
                          · {r.wins}승 {r.losses}패 ({r.games}경기)
                        </>
                      )}
                      <br />
                      <span className="hint">
                        <StandingNote standing={standing.get(r.id)} placementGames={placementGames} compact basisInHeading />
                      </span>
                    </span>
                    {r.games > 0 && <RateBar wins={r.wins} games={r.games} small hued />}
                  </button>
                  {/* 경기 검색이 되는 검색(openMatch가 있음)에서만 둔다. 기록 화면이 없는 곳에서 쓰는 검색에는 갈 곳이 없다. */}
                  {props.openMatch && !comparing && r.games > 0 && found.length <= MATCH_LINK_MAX_PEOPLE && (
                    <button
                      type="button"
                      className="link person-matches"
                      onClick={() => {
                        remember(query);
                        location.hash = personMatchesHash(r.id);
                      }}
                    >
                      {r.name} 참가 경기 보기 →
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {props.openMatch && !blank && !comparing && (date || matchHits.length > 0) && (
          // 영역 이름은 사람 결과("검색 결과")와 부분 일치로 겹치지 않게 따로 짓는다.
          <section aria-label="찾은 경기">
            <h2>
              {date ? `${dateTitle(date, today)} 경기` : "메모로 찾은 경기"} · {matchHits.length}경기
            </h2>
            {matchHits.length === 0 ? (
              <p className="hint">그날은 기록된 경기가 없어요.</p>
            ) : (
              <ul className="list match-cards">
                {visibleMatches.map((m) => (
                  <MatchCard
                    key={m.id}
                    match={m}
                    nameOf={nameOfId}
                    tiers={tiers}
                    timeZone={tz}
                    showDate
                    upset={expectation.get(m.id)?.upset}
                    laneRivals={laneRivals}
                    onOpen={() => {
                      remember(query);
                      openedMatchByHash.set(location.hash, m.id);
                      props.openMatch!(m.id);
                    }}
                    onPerson={(id) => {
                      remember(query);
                      props.openPerson(id);
                    }}
                  />
                ))}
              </ul>
            )}
            {matchHits.length > visibleMatches.length && (
              <button type="button" className="link more" onClick={() => setMatchShown(matchShown + MATCH_PAGE)}>
                나머지 {matchHits.length - visibleMatches.length}경기 중{" "}
                {Math.min(MATCH_PAGE, matchHits.length - visibleMatches.length)}경기 더 보기
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
