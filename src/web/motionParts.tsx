// 움직임을 붙이는 작은 부품(운영자·조회자 화면이 함께 쓴다). 모양과 시간은 styles/17-motion.css가 정하고 여기서는
// 값만 넘긴다. 자리를 재야 하는 줄 미끄러짐(useRowSlide, 팀 짜기의 TeamBoards)만 JS로 직접 움직인다.
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";

/** 사용자가 기기에서 "동작 줄이기"를 켰는지. JS로 자리를 옮기기 전에 늘 확인한다(CSS 쪽은 미디어 쿼리가 거른다). */
export function prefersStill(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 차례로 올라오는 줄의 순번. className="rise"와 함께 쓴다: <li className="rise" style={rise(i)}>. */
export function rise(order: number): CSSProperties {
  return { "--i": order } as CSSProperties;
}

/**
 * 처음 나타날 때 0에서 끝값까지 세어 올라가는 정수. DOM 글자는 처음부터 끝값이라 화면 읽기 프로그램과 테스트는 중간 값을
 * 보지 않는다. 값이 바뀌어도 다시 세지 않는다(새 결과가 들어올 때마다 화면이 흔들리지 않게).
 */
export function CountUp(props: { value: number; suffix?: string }) {
  const suffix = props.suffix ?? "";
  return (
    <span className="count-up" data-suffix={suffix} style={{ "--to": props.value } as CSSProperties}>
      {props.value}
      {suffix}
    </span>
  );
}

/** 줄이 새 자리로 가는 시간. 17-motion.css의 --motion-move·--ease-out과 같은 값이다(6절 "자리 옮김"). */
export const ROW_SLIDE: KeyframeAnimationOptions = { id: "row-slide", duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" };

/**
 * 정렬을 바꾸면 줄이 앞자리에서 새 자리로 미끄러진다. 움직일 줄에는 data-slide={사람·챔피언 키}를 단다.
 * 돌려주는 함수를 순서를 바꾸는 상태 변경 바로 앞에서 부른다. 부르지 않은 갱신(검색, 새 경기 결과)에는 움직이지 않는다.
 * 순서가 바뀔 때 React가 줄을 떼었다 붙이면 CSS 등장 효과가 다시 돈다. 그래서 정렬할 수 있는 줄의 .rise는 첫 정렬 때 떼야 한다.
 */
export function useRowSlide<T extends HTMLElement>(): [RefObject<T | null>, () => void] {
  const list = useRef<T>(null);
  const seats = useRef<Map<string, number> | null>(null);
  const rows = () => [...(list.current?.querySelectorAll<HTMLElement>("[data-slide]") ?? [])];

  useLayoutEffect(() => {
    const before = seats.current;
    if (!before) return;
    seats.current = null;
    const now = rows();
    // 미끄러지던 줄을 또 정렬하면 멈추고 나서 잰다. 출발점(before)은 누른 순간 눈에 보이던 자리라 튀지 않는다.
    for (const row of now) for (const slide of row.getAnimations()) if (slide.id === ROW_SLIDE.id) slide.cancel();
    const tops = now.map((row) => row.getBoundingClientRect().top);
    now.forEach((row, i) => {
      const from = before.get(row.dataset.slide!);
      if (from === undefined || Math.abs(from - tops[i]!) < 1) return;
      // 앞뒤 자리가 모두 창 밖이면 보이지 않으니 움직이지 않는다(사람이 많은 모임).
      if (Math.max(from, tops[i]!) < 0 || Math.min(from, tops[i]!) > innerHeight) return;
      row.animate([{ transform: `translateY(${from - tops[i]!}px)` }, { transform: "none" }], ROW_SLIDE);
    });
  });

  const remember = () => {
    if (prefersStill()) return;
    seats.current = new Map(rows().map((row) => [row.dataset.slide!, row.getBoundingClientRect().top]));
    // 이미 고른 열을 다시 누르면 화면이 갱신되지 않는다. 남은 자리가 나중의 다른 갱신을 움직이지 않게 비운다.
    requestAnimationFrame(() => (seats.current = null));
  };
  return [list, remember];
}

/** data-seen을 "done"으로 바꾸기까지의 시간. 6절의 상한 600ms에 첫 프레임이 늦게 시작하는 몫을 더해, 덜 찬 채로 끊기지 않게 한다. */
const DRAWN_MS = 700;
/** 폰의 하단 메뉴 높이만큼은 보이는 것으로 치지 않는다. 메뉴 뒤에서 그려지고 끝나면 아무도 못 본다. */
const BEHIND_MENU = "0px 0px -72px 0px";
/** 카드와 따로 지켜보는 그림: 승률 고리와 티어 휘장. 이만큼 보여야 움직이기 시작한다(카드는 끝만 보여도 시작). */
const FIGURES = ".ring, .tier-emblem";
const FIGURE_IN_VIEW = 0.6;

/**
 * 긴 화면에서 카드가 처음 창에 들어올 때 data-seen=""을 달아 그 안의 막대·선이 그때 그려지게 한다(17-motion.css [data-seen=""]).
 * 다 그려지면 "done"으로 바꾼다. ""로 남겨 두면 목록 순서를 바꿀 때 React가 줄을 떼었다 붙이면서 막대가 또 차오른다.
 * 처음에 모두 움직이면 아래쪽 그래프는 아무도 못 본다. 카드는 늘 다 그려진 모습이 기본이라 이 코드가 돌지 않아도 내용은 보인다.
 * 승률 고리와 티어 휘장(FIGURES)은 카드와 따로 지켜본다. 카드 끝만 보여도 시작하면 폰에서 그림이 보이기 전에 끝난다. 기다리는
 * 동안은 "wait"로 비워 두고(다 그려진 그림이 갑자기 비지 않게), 옆의 승률 숫자와 티어 이름은 늘 보인다.
 * 보기 탭을 바꾸면 카드가 새로 생기므로 그릴 때마다 아직 못 본 카드만 다시 지켜본다.
 */
export function useSeenCards<T extends HTMLElement>(cards: string): RefObject<T | null> {
  const screen = useRef<T>(null);
  useEffect(() => {
    if (!screen.current || prefersStill()) return;
    const watch = new IntersectionObserver((entries) => {
      for (const { isIntersecting, intersectionRatio, target } of entries) {
        if (!isIntersecting || (target.matches(FIGURES) && intersectionRatio < FIGURE_IN_VIEW)) continue;
        target.setAttribute("data-seen", "");
        watch.unobserve(target);
        setTimeout(() => target.setAttribute("data-seen", "done"), DRAWN_MS);
      }
    }, { rootMargin: BEHIND_MENU, threshold: [0, FIGURE_IN_VIEW] });
    for (const figure of screen.current.querySelectorAll(`:is(${FIGURES}):not([data-seen])`)) figure.setAttribute("data-seen", "wait");
    for (const card of screen.current.querySelectorAll(`:is(${cards}):not([data-seen]), :is(${FIGURES})[data-seen="wait"]`)) watch.observe(card);
    return () => watch.disconnect();
  });
  return screen;
}
