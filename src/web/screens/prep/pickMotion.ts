// 참가자 고르기(screens/Pick.tsx)에서 사람을 고르고 뺄 때의 움직임. 누른 자리에서 물결이 퍼지고, 휘장이 다시 조립되고, 조각이 튀고,
// "출전 3"이 찍힌다. 사이트에서 가장 화려한 곳이라(2026-12-30 사용자 요청, CLAUDE.md 6절) 다른 화면으로 가져가지 않는다.
// 고른 결과는 React가 먼저 그려 놓고 그 위에서 움직이기만 한다. 움직이는 동안에도 계속 고를 수 있고, 실패해도 화면은 맞다.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { GLIDE, prefersStill } from "../../springs";

/** 살짝 지나쳤다 돌아온다(01-tokens.css --ease-spring과 같은 값). */
const SPRING = "cubic-bezier(0.3, 1.5, 0.5, 1)";
const POP = { duration: 420, easing: SPRING, fill: "backwards" } as const;
/** 한꺼번에 고를 때 한 사람씩 늦게 출발하는 시간과 그 상한. 가장 늦은 사람도 상한 + 420ms = 600ms 안에 끝난다. */
const STAGGER_MS = 30;
const STAGGER_MAX_MS = 180;
/** 휘장 조립(17-motion.css)이 끝나고 되돌려 둘 때까지. */
const ASSEMBLED_MS = 700;

/** 한 사람을 고를 때와 여럿을 한꺼번에 부를 때 튀는 조각 수. 열 명이 함께 터질 때는 줄여 저사양 폰에서도 끊기지 않게 한다. */
const SPARKS_ONE = 16;
const SPARKS_EACH = 5;
const SPARKS_FULL = 36;
/** 두 팀이 다 차는 인원. */
const FULL_ROSTER = 10;

const delayOf = (order: number) => Math.min(order * STAGGER_MS, STAGGER_MAX_MS);
const centerOf = (el: Element) => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
};
const inWindow = (el: Element) => {
  const { top, bottom } = el.getBoundingClientRect();
  return bottom > 0 && top < innerHeight;
};

/**
 * source의 한 점(가로 along: 0 왼쪽~1 오른쪽)에서 사방으로 튀었다 사라지는 작은 네모들. 모양은 28-pick-roster.css .pick-spark.
 * 창에 붙여(fixed) 문서 폭을 늘리지 않는다. 대신 튀는 동안 source를 따라다닌다: 위의 "선택됨" 이름표가 다음 줄로 넘어가면
 * 목록이 밀렸다가 브라우저가 스크롤로 되돌려, 처음 잰 자리는 한 줄만큼 어긋난다.
 */
function burst(source: Element, count: number, reach: number, delay = 0, color?: string, along = 0.5) {
  const spot = () => {
    const { left, top, width, height } = source.getBoundingClientRect();
    return { x: left + width * along, y: top + height / 2 };
  };
  const at = spot();
  const layer = document.createElement("div");
  layer.className = "pick-sparks";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const flights = Array.from({ length: count }, (_, i) => {
    const spark = document.createElement("i");
    spark.className = "pick-spark";
    spark.style.left = `${at.x}px`;
    spark.style.top = `${at.y}px`;
    // 하나 걸러 하나는 그 사람의 티어 색, 나머지는 CSS의 강조색이다.
    if (color && i % 2 === 0) spark.style.background = color;
    layer.append(spark);
    const angle = (i / count) * 2 * Math.PI + Math.random() * 0.5;
    const far = reach * (0.6 + Math.random() * 0.4);
    const x = Math.cos(angle) * far;
    const y = Math.sin(angle) * far;
    return spark.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.4) rotate(45deg)", opacity: 1 },
        { transform: `translate(calc(-50% + ${x * 0.9}px), calc(-50% + ${y * 0.9}px)) scale(1) rotate(180deg)`, opacity: 1, offset: 0.6 },
        { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y + 6}px)) scale(0) rotate(270deg)`, opacity: 0 },
      ],
      { duration: 420, delay, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "both" },
    ).finished;
  });
  const follow = () => {
    if (!layer.isConnected) return;
    const now = spot();
    layer.style.transform = `translate(${now.x - at.x}px, ${now.y - at.y}px)`;
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  void Promise.allSettled(flights).then(() => layer.remove());
}

const reassembling = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** 휘장을 처음부터 다시 조립한다. 조립 중에 뺐다 다시 고르면 처음으로 돌아간다. */
function reassemble(emblem: Element) {
  clearTimeout(reassembling.get(emblem));
  emblem.setAttribute("data-seen", "done");
  // 스타일을 한 번 계산하게 해야 같은 CSS 애니메이션이 다시 시작된다.
  emblem.getBoundingClientRect();
  emblem.setAttribute("data-seen", "");
  reassembling.set(emblem, setTimeout(() => emblem.setAttribute("data-seen", "done"), ASSEMBLED_MS));
}

function celebrate(row: HTMLElement, tap: { x: number; y: number } | null, delay: number, alone: boolean) {
  const mark = row.querySelector(".tier-emblem, .player-mark")!;
  const seat = row.getBoundingClientRect();
  const from = tap ?? centerOf(mark);
  row.style.setProperty("--tap-x", `${from.x - seat.left}px`);
  row.style.setProperty("--tap-y", `${from.y - seat.top}px`);
  row.animate(
    [
      { transform: "translate(-50%, -50%) scale(0)", opacity: 0.45 },
      { transform: "translate(-50%, -50%) scale(1)", opacity: 0 },
    ],
    { duration: 420, delay, easing: "cubic-bezier(0.2, 0, 0, 1)", pseudoElement: "::before" },
  );
  // 휘장은 부품이 조립되므로 커지기만 하고, 글자 네모는 반 바퀴 돌며 들어온다. 여럿을 한꺼번에 부르면 조립은 하지 않는다:
  // 마지막 사람까지 600ms를 넘긴다.
  const assembled = mark.matches(".tier-emblem");
  if (assembled && alone) reassemble(mark);
  mark.animate([{ transform: assembled ? "scale(0.5)" : "scale(0.4) rotate(-180deg)" }, { transform: "scale(1.2)", offset: 0.6 }, { transform: "none" }], { ...POP, delay });
  row.querySelector(".name .line-icon")?.animate([{ transform: "scale(0) rotate(-90deg)" }, { transform: "none" }], { ...POP, delay });
  row.querySelector(".pick-turn")?.animate([{ transform: "scale(1.8)", opacity: 0 }, { transform: "none", opacity: 1 }], { ...POP, delay });
  burst(mark, alone ? SPARKS_ONE : SPARKS_EACH, 56, delay, getComputedStyle(mark).color);
}

/**
 * 고른 순서(keys)가 바뀔 때마다 새로 고른 사람은 터뜨리고, 뺀 사람은 문양이 가라앉고, 순번이 당겨진 사람은 순번만 올라온다.
 * 화면을 열 때 이미 골라져 있던 사람(기기에 남은 목록)은 움직이지 않는다. 줄에는 data-pick={키}를 단다.
 */
export function usePickMotion(keys: readonly string[]): RefObject<HTMLDivElement | null> {
  const screen = useRef<HTMLDivElement>(null);
  const before = useRef<readonly string[] | null>(null);
  const tap = useRef<{ x: number; y: number; key: string } | null>(null);

  useLayoutEffect(() => {
    const root = screen.current!;
    // 누른 자리를 적어 둔다. 키보드로 누르면(detail 0) 자리가 없어 문양에서 물결이 시작한다.
    const remember = (event: MouseEvent) => {
      const row = (event.target as Element).closest<HTMLElement>("[data-pick]");
      tap.current = row && event.detail > 0 ? { x: event.clientX, y: event.clientY, key: row.dataset.pick! } : null;
    };
    root.addEventListener("click", remember, true);
    return () => root.removeEventListener("click", remember, true);
  }, []);

  const order = keys.join("|");
  useLayoutEffect(() => {
    const was = before.current;
    before.current = keys;
    const pressed = tap.current;
    tap.current = null;
    if (!was || prefersStill()) return;
    const rows = new Map([...screen.current!.querySelectorAll<HTMLElement>("[data-pick]")].map((row) => [row.dataset.pick!, row]));
    const added = keys.filter((key) => !was.includes(key));
    const seen = added.flatMap((key) => rows.get(key) ?? []).filter(inWindow);
    seen.forEach((row, i) => {
      const at = pressed?.key === row.dataset.pick ? pressed : null;
      celebrate(row, at, delayOf(i), seen.length === 1);
    });
    for (const key of added) {
      // "선택됨"의 이름표와, 내려와 있을 때 머리 아래에 붙는 이름(pickedStrip.tsx) 둘 다다.
      for (const chip of screen.current!.querySelectorAll(`[data-chip="${CSS.escape(key)}"]`)) {
        chip.animate([{ transform: "scale(0.5)", opacity: 0 }, { transform: "none", opacity: 1 }], POP);
      }
    }
    for (const key of was) {
      const row = rows.get(key);
      if (!row) continue;
      if (!keys.includes(key)) row.querySelector(".tier-emblem, .player-mark")?.animate([{ transform: "scale(1.15)" }, { transform: "scale(0.85)", offset: 0.5 }, { transform: "none" }], { duration: 240, easing: "ease-out" });
      else if (keys.indexOf(key) !== was.indexOf(key)) row.querySelector(".pick-turn")?.animate([{ transform: "translateY(12px)", opacity: 0 }, { transform: "none", opacity: 1 }], GLIDE);
    }

    const button = screen.current!.querySelector<HTMLElement>(".primary.wide");
    if (!button || added.length === 0) return;
    if (was.length >= FULL_ROSTER || keys.length < FULL_ROSTER) {
      button.animate([{ transform: "scale(1.02)" }, { transform: "none" }], POP);
      return;
    }
    // 열 명이 다 찼다: 고른 사람들이 차례로 뛰고 "팀 짜기"가 터진다. 다음에 누를 것이 이 버튼이라 눈을 그쪽으로 보낸다.
    button.animate([{ transform: "scale(0.94)" }, { transform: "scale(1.04)", offset: 0.5 }, { transform: "none" }], POP);
    for (const along of [0.1, 0.5, 0.9]) burst(button, SPARKS_FULL / 3, 72, 0, undefined, along);
    keys.slice(0, FULL_ROSTER).forEach((key, i) => {
      if (added.includes(key)) return;
      rows.get(key)?.querySelector(".tier-emblem, .player-mark")?.animate([{ transform: "none" }, { transform: "translateY(-8px) scale(1.15)", offset: 0.4 }, { transform: "none" }], { ...POP, delay: delayOf(i) });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 배열은 그릴 때마다 새로 생겨, 고른 순서가 같으면 다시 움직이지 않게 글자로 비교한다
  }, [order]);
  return screen;
}
