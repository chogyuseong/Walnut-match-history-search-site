import { Fragment, useLayoutEffect, useRef, type RefObject } from "react";
import "../../styles/13-prep-board.css";
import type { Draft } from "../../../shared/draft";
import { avoids } from "../../../shared/avoid";
import type { Combo } from "../../../shared/bestCombos";
import { ComboBadge, laneRivalTitle, RivalBadge } from "../../rankBadges";
import { drawStatus, supportCountOf, type RotationContext } from "../../../shared/rotation";
import { POSITIONS, TEAMS } from "../../../shared/types";
import { POSITION_LABEL, TEAM_MARK, teamBoxClass } from "../../format";
import { prefersStill, ROW_SLIDE } from "../../motionParts";
import { PosLabel, RoleIcon } from "../../roleIcon";
import { useMediaQuery } from "../../screenKit";
import { shownRating } from "../../../shared/rating";
import { FULL_PERCENT, type LaneForecast } from "../../../shared/forecast";
import { comboMarks } from "./comboMarks";
import type { HardestLaneRivals } from "../../../shared/headToHead";
import { rivalMarks } from "./rivalMarks";
import { prepTeamName } from "./common";
import { SeatMark, SeatTier, useEmblemsOnce, type SeatRating } from "../../seatTier";
import type { PrepEditing } from "./usePrepEditing";

/**
 * 두 팀 명단(왼쪽 블루팀·오른쪽 레드팀). 사람을 누르면 고르기·자리 바꾸기·조건 걸기(usePrepEditing.onTapPerson).
 * 화면에서는 같은 라인끼리 마주 보고, 가운데 칸에 라인 이름과 그 라인 두 사람의 MMR 차가 있다(2026-12-13,
 * docs/design-mockup/prep-walnut.html). DOM은 예전처럼 팀마다 section > ul이고, 줄 맞춤은 CSS subgrid(.prep-teams)가 한다.
 * 팀 구역·목록 구조를 유지해야 화면 읽기(팀 단위로 읽힘)와 E2E의 "블루팀/레드팀" 구역 찾기가 그대로 돈다.
 * 손으로 배치를 고치는 두 가지 길(2026-11-08):
 * - 끌어다 놓기: 사람을 끌어 다른 사람 자리에 놓으면 둘이 바뀐다(대기자와도). PC 마우스용. 터치에서는 누르기 방식을 쓴다.
 * - 두 사람 차례로 누르기: 첫 사람을 고르면 나머지 자리 테두리가 강조색이 된다. 예전 "바꾸기" 꼬리표는 칸 높이를
 *   바꿔 편성판이 출렁여서 뺐다. 무엇을 누르면 되는지는 아래 SelectionBar 안내 줄과 각 자리의 title이 말한다.
 */
/**
 * "바뀜" 표시를 붙이는 최대 인원(10명의 절반). 다 섞기·라인 섞기·진영 바꾸기처럼 대부분이 움직이면 모든 줄에 붙어
 * 아무것도 알려 주지 않으므로 표시하지 않는다. 자리 바꾸기(2명)·서포터만 바꾸기(4명)·쉬는 사람과 바꾸기에서 쓸모가 있다.
 */
const MOVED_MARK_MAX = 5;

/**
 * 직전 편성(previousSlots)과 견줘 팀이나 라인이 달라진 사람. 쉬는 사람에서 새로 들어온 사람도 든다.
 * 되돌린 직후(redoSlots 있음)에는 previousSlots가 두 단계 전 자리라 "방금 바뀐 것"이 아니어서 비운다(DeltaNote와 같은 규칙).
 */
function movedKeys(draft: Draft): ReadonlySet<string> {
  if (!draft.previousSlots || draft.redoSlots) return new Set();
  const before = new Map(draft.previousSlots.map((s) => [s.key, `${s.team}:${s.position}`]));
  const moved = draft.slots.filter((s) => before.get(s.key) !== `${s.team}:${s.position}`).map((s) => s.key);
  return moved.length <= MOVED_MARK_MAX ? new Set(moved) : new Set();
}

export function TeamBoards(props: {
  draft: Draft;
  ctx: RotationContext;
  edit: PrepEditing;
  /** bestCombos(누적). 스냅숏이 없으면 null. */
  combos: ReadonlyMap<string, Combo> | null;
  /** hardestLaneRivals(누적). 스냅숏이 없으면 null. */
  laneRivals: HardestLaneRivals | null;
  /** 고른 사람과 바꿨을 때의 블루 예상 승률(swapHints.ts swapForecasts). 고른 사람이 없으면 undefined. */
  swapOdds?: ReadonlyMap<string, number>;
  /** 라인별 두 사람 MMR 차(forecast.lanes). 스냅숏이 없으면(로그인 전) undefined라 가운데 칸에 라인 이름만 둔다. */
  lanes?: readonly LaneForecast[];
  /** 사람별 내전 티어(seatTier.tsx seatRatings). 로그인 전이거나 배치를 마친 사람이 없으면 null이고 이름만 보인다. */
  tiers: ReadonlyMap<string, SeatRating> | null;
}) {
  const { draft, ctx, edit } = props;
  const { selectedKey, nameOf, dragKey, setDragKey, dropPerson } = edit;
  const moved = movedKeys(draft);
  const paired = comboMarks(draft, props.combos, nameOf);
  const outmatched = rivalMarks(draft, props.laneRivals);
  const boards = useSlideOnReorder(draft.slots.map((s) => `${s.team}:${s.position}:${s.key}`).join("|"));
  useEmblemsOnce(boards);
  // 넓은 칸은 티어를 이름 아래에, 폰은 칸 높이가 48px뿐이라 꼬리표와 같은 아랫줄에 둔다.
  const roomy = useMediaQuery("(min-width: 768px)");
  // 바뀐 자리는 점선 테두리(styles.css .row.moved)로만 보인다. 처음에는 "바뀜" 글자 꼬리표였는데, 좁은 팀 상자에서
  // 꼬리표가 아랫줄로 내려가 누를 때마다 줄 높이가 바뀌고 팀 상자 전체가 출렁였다. 테두리는 높이를 바꾸지 않는다.
  // 옅은 골드 바탕·실선은 "고른 사람" 표시라 쓰지 않는다. 낭독기에는 aria-description("방금 자리가 바뀜")으로 알린다.
  // 줄 안에 숨은 글자로 넣으면 줄의 글(이름·서폿 횟수)을 읽는 복사·테스트에 "바뀜"이 섞여 들어갔다.
  const rowClass = (key: string) =>
    [
      "row",
      moved.has(key) && selectedKey !== key ? "moved" : "",
      selectedKey === key ? "picked" : "",
      dragKey === key ? "dragging" : "",
      dragKey && dragKey !== key ? "drop-target" : "",
      selectedKey && selectedKey !== key && !dragKey ? "swap-target" : "",
    ]
      .filter(Boolean)
      .join(" ");
  return (
    <div className="teams prep-teams" ref={boards}>
      {TEAMS.map((team, teamIndex) => {
        const status = drawStatus(draft, team, ctx);
        return (
          <Fragment key={team}>
          {teamIndex === 1 && <LaneColumn lanes={props.lanes} />}
          <section
            className={`${teamBoxClass(team, "blue")} ${team === "A" ? "from-left" : "from-right"}`}
            aria-label={prepTeamName(team)}
          >
            <h3>
              <span aria-hidden="true">{TEAM_MARK[team]}</span> {prepTeamName(team)}
            </h3>
            <ul>
              {POSITIONS.map((position) => {
                const slot = draft.slots.find((s) => s.team === team && s.position === position);
                if (!slot) {
                  return (
                    <li key={position} className="row empty">
                      <PosLabel position={position} />
                      <span className="name">(비어 있음)</span>
                    </li>
                  );
                }
                const supportCount = ctx.enabled ? supportCountOf(draft, slot.key, ctx) : 0;
                const rivalMark = outmatched.get(slot.key);
                // key는 사람이 아니라 자리(팀·라인)다. 사람 key면 다른 팀으로 옮겨 간 사람의 버튼이 지워졌다 새로 생겨
                // 키보드 초점이 페이지 맨 앞으로 사라졌다. 미끄러짐 애니메이션은 data-flip-key(사람)로 찾으니 그대로 돈다.
                return (
                  <li key={`${team}:${position}`} data-flip-key={slot.key}>
                    <button
                      type="button"
                      className={rowClass(slot.key)}
                      aria-pressed={selectedKey === slot.key}
                      aria-description={moved.has(slot.key) ? "방금 자리가 바뀜" : undefined}
                      title={
                        selectedKey && selectedKey !== slot.key
                          ? `${nameOf(selectedKey)} 님과 자리 바꾸기`
                          : "끌어서 다른 자리에 놓거나, 누른 뒤 바꿀 사람을 누르세요"
                      }
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", slot.key);
                        e.dataTransfer.effectAllowed = "move";
                        setDragKey(slot.key);
                      }}
                      onDragEnd={() => setDragKey(null)}
                      onDragOver={(e) => {
                        if (dragKey && dragKey !== slot.key) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const source = e.dataTransfer.getData("text/plain") || dragKey;
                        if (source) dropPerson(source, slot.key);
                      }}
                      onClick={() => edit.onTapPerson(slot.key)}
                    >
                      <svg className="grip" viewBox="0 0 10 16" aria-hidden="true" focusable="false">
                        <circle cx="3" cy="3" r="1.4" />
                        <circle cx="7" cy="3" r="1.4" />
                        <circle cx="3" cy="8" r="1.4" />
                        <circle cx="7" cy="8" r="1.4" />
                        <circle cx="3" cy="13" r="1.4" />
                        <circle cx="7" cy="13" r="1.4" />
                      </svg>
                      <PosLabel position={position} />
                      {/* 마크가 있는 배지(콤비·어려운 상대)는 이름 바로 옆에 둔다. 480px 미만에서는 글자를 숨기고 마크만(CSS .seat-head). */}
                      <span className="seat-head">
                        <SeatMark name={nameOf(slot.key)} seat={props.tiers?.get(slot.key)} size="small" />
                        <span className="seat-who">
                          <span className="name" title={nameOf(slot.key)}>
                            {nameOf(slot.key)}
                          </span>
                          {roomy && <SeatTier seat={props.tiers?.get(slot.key)} marked />}
                        </span>
                        {paired.has(slot.key) && (
                          <ComboBadge short title={paired.get(slot.key)!.title} hue={paired.get(slot.key)!.hue} />
                        )}
                        {rivalMark && (
                          <RivalBadge title={laneRivalTitle(position, nameOf(rivalMark.weakerKey), rivalMark.rival)} />
                        )}
                        <SwapOdds odds={props.swapOdds} personKey={slot.key} />
                      </span>
                      <span className="seat-tags">
                      {slot.locked && <span className="tag">고정</span>}
                      {avoids(edit.avoidMap, slot.key, position) && (
                        <span className="tag avoid-tag" data-tip="기피 라인에 서 있어요">
                          기피
                        </span>
                      )}
                      {supportCount > 0 && <span className="tag">서폿 {supportCount}회</span>}
                      {!roomy && <SeatTier seat={props.tiers?.get(slot.key)} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {status === "stale" && <p className="hint warn-text">서포터 바꾸기 다시 확인 필요</p>}
            {status === "applied" && <p className="hint">서포터 바꾸기 적용됨</p>}
          </section>
          </Fragment>
        );
      })}
    </div>
  );
}

/**
 * 한 사람을 고른 동안 다른 사람 칸에 뜨는 "바꾸면 블루 55%". 이름과 같은 줄에 둬서 떴다 사라져도 칸 높이가 그대로다.
 * 반반에 가장 가까운 칸만 진하게 한다. 폰에서는 칸이 좁아 "블루"를 숨기고, 무엇의 %인지는 맨 위 줄이 말한다(Prep.tsx SwapRow).
 */
export function SwapOdds(props: { odds?: ReadonlyMap<string, number>; personKey: string }) {
  const percent = props.odds?.get(props.personKey);
  if (percent === undefined) return null;
  const gapOf = (value: number) => Math.abs(value - FULL_PERCENT / 2);
  const closest = Math.min(...[...props.odds!.values()].map(gapOf));
  return (
    <span className={gapOf(percent) === closest ? "swap-odds closest" : "swap-odds"}>
      <span className="swap-odds-side">블루 </span>
      {percent}%
    </span>
  );
}

/**
 * 두 팀 사이 가운데 칸: 라인 아이콘·이름과 두 사람 MMR 차. 차는 높은 쪽으로 화살표를 둔다("◀ 80"이면 블루가 80 높다).
 * LANE_EDGE_MIN(25) 미만(예상 승률 판의 "비슷")이면 숫자를 두지 않는다. 기록이 없는 모임은 다섯 줄 모두 "0"이라 잡음이었다.
 * 화면 읽기에는 숨긴다: 같은 라인·차가 예상 승률 판의 "라인별 우위" 목록에 글로 있고, 여기까지 읽으면 팀 구역 사이에
 * 라인 다섯 개가 끼어 두 팀 명단이 끊긴다.
 */
function LaneColumn(props: { lanes?: readonly LaneForecast[] }) {
  return (
    <div className="lane-col" aria-hidden="true">
      {POSITIONS.map((position) => {
        const lane = props.lanes?.find((l) => l.position === position);
        const edge = lane?.edge ?? null;
        return (
          <div key={position} className="lane-cell">
            {/* PosLabel과 같은 모양이되 이름을 span으로 감싸 작은 폰에서 이름만 숨길 수 있게 한다. */}
            <span className="pos" data-pos={position}>
              <RoleIcon position={position} />
              <span className="lane-name">{POSITION_LABEL[position]}</span>
            </span>
            {edge !== null && lane!.edgeTeam && (
              <span className={`lane-diff to-${lane!.edgeTeam}`}>
                {lane!.edgeTeam === "A" && "◀ "}
                {shownRating(Math.abs(edge))}
                {lane!.edgeTeam === "B" && " ▶"}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * 섞기·자리 바꾸기·끌어다 놓기 뒤 각 사람이 앞자리에서 새 자리로 미끄러져 "누가 어디로 갔는지" 보인다.
 * 줄(li)은 자리마다 하나로 고정이고 안의 사람만 바뀐다. 그래서 자리마다 직전에 앉은 사람만 기억해 두고, 바뀐 순간 그 자리가
 * 어디 보이는지를 그 사람의 출발점으로 쓴다. 창 좌표를 저장해 두면 그 사이 스크롤한 만큼 엉뚱한 곳에서 출발한다.
 * 미끄러지는 중에 또 섞으면 멈추기 전 자리에서 이어 간다.
 */
function useSlideOnReorder(signature: string): RefObject<HTMLDivElement | null> {
  const boards = useRef<HTMLDivElement>(null);
  const seated = useRef<Map<HTMLElement, string>>(new Map());
  useLayoutEffect(() => {
    const seats = [...boards.current!.querySelectorAll<HTMLElement>("[data-flip-key]")];
    const from = new Map<string, DOMRect>();
    for (const seat of seats) {
      const person = seated.current.get(seat);
      if (person) from.set(person, seat.getBoundingClientRect());
    }
    seated.current = new Map(seats.map((seat) => [seat, seat.dataset.flipKey!]));
    if (prefersStill()) return;
    for (const seat of seats) for (const slide of seat.getAnimations()) if (slide.id === ROW_SLIDE.id) slide.cancel();
    const to = seats.map((seat) => seat.getBoundingClientRect());
    seats.forEach((seat, i) => {
      const before = from.get(seat.dataset.flipKey!);
      if (!before) return;
      const dx = before.left - to[i]!.left;
      const dy = before.top - to[i]!.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      seat.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0px, 0px)" }], ROW_SLIDE);
    });
  }, [signature]);
  return boards;
}

/** 사람을 골랐을 때의 행동 줄(조건 걸기·고정·교체·취소). 고르지 않았으면 안내 한 줄. */
export function SelectionBar(props: { draft: Draft; edit: PrepEditing; canReplace: boolean }) {
  const { draft, edit } = props;
  const { selectedKey, pairMode, setPairMode, nameOf } = edit;
  if (!selectedKey) {
    return (
      <p className="hint">
        두 사람을 차례로 누르면 자리가 바뀌어요. PC에서는 사람을 끌어다 다른 자리나 쉬는 사람에 놓아도 돼요.
        {movedKeys(draft).size > 0 && " 점선 테두리는 방금 자리가 바뀐 사람이에요."}
      </p>
    );
  }
  return (
    <div className="button-row" role="group" aria-label={`${nameOf(selectedKey)} 선택됨`}>
      <span className="hint">
        {nameOf(selectedKey)} 선택됨.{" "}
        {pairMode === "same"
          ? "같은 팀으로 묶을 사람을 누르세요."
          : pairMode === "different"
            ? "다른 팀으로 나눌 사람을 누르세요."
            : edit.bench.length > 0
              ? "바꿀 사람이나 쉬는 사람을 누르세요."
              : "바꿀 사람을 누르세요."}
      </span>
      <button
        type="button"
        className="secondary"
        aria-pressed={pairMode === "same"}
        onClick={() => setPairMode(pairMode === "same" ? null : "same")}
      >
        같은 팀으로 묶기
      </button>
      <button
        type="button"
        className="secondary"
        aria-pressed={pairMode === "different"}
        onClick={() => setPairMode(pairMode === "different" ? null : "different")}
      >
        다른 팀으로 나누기
      </button>
      <button type="button" className="secondary" onClick={edit.toggleSelectedLock}>
        {draft.slots.find((s) => s.key === selectedKey)?.locked ? "고정 해제" : "포지션 고정"}
      </button>
      {props.canReplace && (
        <button type="button" className="secondary" onClick={() => edit.setReplacing(true)}>
          다른 사람으로 교체
        </button>
      )}
      <button type="button" className="link" onClick={edit.clearSelection}>
        선택 취소
      </button>
    </div>
  );
}
