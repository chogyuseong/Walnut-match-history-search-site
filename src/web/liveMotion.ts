// 누른 결과를 이어 주는 움직임 셋. 화면 코드는 이 파일을 모른다. aria-current·aria-pressed·aria-selected와 목록이 바뀌는 것을 지켜본다.
//  1. 고른 표시: 메뉴와 붙은 탭의 표시가 앞 칸에서 늘어나며 새 칸으로 간다.
//  2. 화면 이동: 메뉴는 누른 쪽에서, 경기·사람 상세는 오른쪽에서, 뒤로 가기는 왼쪽에서 들어온다.
//  3. 거르기: 탭이나 고르기 상자를 바꾸면 남는 줄은 새 자리로 미끄러지고 새 줄은 떠오르며 막대는 앞 길이에서 이어진다.
// 정렬(useRowSlide)과 팀 짜기의 자리 바꿈(TeamBoards)은 화면이 직접 움직이므로 여기서 건드리지 않는다.
import { arrivedByBack, screenKey } from "./nav";
import { GLIDE, prefersStill, springAt } from "./springs";

/** 누른 뒤 이 시간이 지나 바뀐 화면·목록은 움직이지 않는다. 눌렀다는 것을 잊은 뒤라 뜬금없다. */
const GIVE_UP_MS = 400;

/* ---------- 1. 고른 표시 ---------- */

const MENU = ".tabs, .viewer-nav";
const PILL_GROUP = `${MENU}, .segmented`;
/** 앞 끝은 빨리, 뒤 끝은 늦게 따라간다. 둘의 차이만큼 표시가 늘어난다. 차이를 키우면 먼 칸으로 갈 때 모서리가 찌그러져 보인다. */
const LEADING_RESPONSE = 0.26;
const TRAILING_RESPONSE = 0.36;
const PILL_MS = 420;
const PILL_STEPS = 21;

interface Edges {
  left: number;
  right: number;
  top: number;
}
/** 지금 움직이는 표시. 다 가기 전에 또 누르면 보이던 자리에서 이어 간다(::before의 자리는 브라우저에 물을 수 없다). */
const pills = new WeakMap<Element, { startedAt: number; at: (seconds: number) => Edges }>();

const edgesOf = (el: Element): Edges => {
  const { left, right, top } = el.getBoundingClientRect();
  return { left, right, top };
};

function movePill(group: Element, from: Element, to: Element) {
  const target = edgesOf(to);
  const moving = pills.get(group);
  const elapsed = moving ? performance.now() - moving.startedAt : Infinity;
  const start = moving && elapsed < PILL_MS ? moving.at(elapsed / 1000) : edgesOf(from);
  const width = target.right - target.left;
  // 폭에 따라 숨는 칸(.nav-wide-only)에서 왔거나 그리로 갔으면 옮길 자리가 없다.
  if (width === 0 || start.right === start.left) return;
  const goingRight = target.left > start.left;
  const between = (a: number, b: number, share: number) => a + (b - a) * share;
  const at = (seconds: number): Edges => {
    const lead = springAt(LEADING_RESPONSE, seconds);
    const trail = springAt(TRAILING_RESPONSE, seconds);
    return {
      left: between(start.left, target.left, goingRight ? trail : lead),
      right: between(start.right, target.right, goingRight ? lead : trail),
      top: between(start.top, target.top, lead),
    };
  };
  pills.set(group, { startedAt: performance.now(), at });
  const frames = Array.from({ length: PILL_STEPS }, (_, step) => {
    const now = at((step / (PILL_STEPS - 1)) * (PILL_MS / 1000));
    return {
      transform: `translate(${now.left - target.left}px, ${now.top - target.top}px) scaleX(${(now.right - now.left) / width})`,
      transformOrigin: "0 0",
    };
  });
  frames[PILL_STEPS - 1]!.transform = "none";
  to.animate(frames, { duration: PILL_MS, pseudoElement: "::before" });
}

/* ---------- 2. 화면 이동 ---------- */

/** 새 화면이 출발하는 거리. 창 폭만큼 밀면 하루 수십 번 누르는 메뉴에서 기다림이 된다. */
const PUSH_PX = 48;
/** 1은 오른쪽에서, -1은 왼쪽에서 들어온다. */
type Side = 1 | -1;
let comingFrom: { side: Side; until: number } | null = null;
let screen = document.querySelector("main .screen");
let route = screenKey(location.hash);

function push(el: Element, side: Side) {
  // 옆으로 비켜난 만큼 문서가 넘치지 않게 움직이는 동안만 자른다. 늘 잘라 두면 진짜 넘침을 검사가 못 찾는다.
  const main = el.closest("main")!;
  main.style.overflowX = "clip";
  const slide = el.animate([{ transform: `translateX(${side * PUSH_PX}px)` }, { transform: "none" }], { ...GLIDE, id: "push" });
  slide.onfinish = slide.oncancel = () => {
    if (!main.getAnimations({ subtree: true }).some((other) => other.id === "push" && other !== slide)) main.style.overflowX = "";
  };
}

/** 목록에서 하나를 골라 여는 화면: 사람(p)·입력 중인 경기(m)·경기 상세(d). screenKey는 d 뒤의 경기 번호를 떼고 준다. */
const DETAIL = /(^|\/)([pm]\/|d$)/;

/**
 * 주소가 다른 화면을 가리키게 됐으면 들어올 쪽을 정한다. 뒤로 가기와 상세(경기·사람)는 메뉴보다 먼저 본다. 상세를 열면 메뉴 표시도
 * 함께 옮겨 가는데, 그쪽을 따르면 상세가 왼쪽에서 들어온다. hashchange를 듣지 않고 화면이 바뀐 순간에 주소를 읽는 까닭은,
 * React가 이 파일의 처리보다 먼저 화면을 바꿀 수 있어서다.
 */
function noticeRoute(menuSide: Side | null) {
  const now = screenKey(location.hash);
  if (now === route) return;
  route = now;
  const side = arrivedByBack() ? -1 : DETAIL.test(now) ? 1 : menuSide;
  comingFrom = side && { side, until: performance.now() + GIVE_UP_MS };
}

/* ---------- 3. 거르기 ---------- */

const ROWS = "[data-slide], .match-cards > li, .list-card > li, .bars > li, .data-table tbody > tr, .matrix tbody > tr";
/** 새 줄이 하나씩 늦게 떠오르는 간격과 상한. 가장 늦은 줄도 420 + 180 = 600ms 안에 멈춘다. */
const STAGGER_MS = 30;
const STAGGER_MAX_MS = 180;
/** 멀리서 오는 줄은 이 거리까지만 미끄러진다. 화면 몇 개를 가로지르면 무엇이 지나갔는지 읽을 수 없다. */
const FARTHEST_PX = 320;

let filtered: { tops: Map<Element, number>; bars: Map<Element, number>; until: number } | null = null;

function rememberRows() {
  if (prefersStill()) return;
  const all = (css: string) => [...document.querySelectorAll(`main :is(${css})`)];
  filtered = {
    tops: new Map(all(ROWS).map((row) => [row, row.getBoundingClientRect().top])),
    bars: new Map(all(".bar-fill").map((bar) => [bar, bar.getBoundingClientRect().width])),
    until: performance.now() + GIVE_UP_MS,
  };
}
// 화면(React)이 목록을 바꾸기 전에 자리를 재야 해서 capture로 듣는다. 검색 칸은 글자마다 바뀌어 넣지 않는다.
addEventListener("click", (event) => (event.target as Element).closest(".segmented button") && rememberRows(), true);
// PC의 확인 창은 누른 버튼 쪽에서 커지며 열린다(17-motion.css motion-from-press). 여는 코드보다 먼저 자리를 적어야 해서 capture다.
addEventListener("click", (event) => {
  const button = (event.target as Element).closest("button, a");
  if (!button) return;
  const { left, top, width, height } = button.getBoundingClientRect();
  document.documentElement.style.setProperty("--press-x", `${left + width / 2}px`);
  document.documentElement.style.setProperty("--press-y", `${top + height / 2}px`);
}, true);
addEventListener("change", (event) => (event.target as Element).matches("select") && rememberRows(), true);

function settleRows({ tops, bars }: NonNullable<typeof filtered>) {
  // 바뀐 뒤의 자리를 모두 잰 다음 움직인다. 재다가 움직이면 줄마다 배치를 다시 계산한다.
  const rows = [...document.querySelectorAll(`main :is(${ROWS})`)].map((row) => ({ row, top: row.getBoundingClientRect().top }));
  const grown = [...bars].filter(([bar]) => bar.isConnected).map(([bar, was]) => ({ bar, was, now: bar.getBoundingClientRect().width }));
  let arrived = 0;
  for (const { row, top } of rows) {
    const was = tops.get(row);
    const seen = top < innerHeight && top > -row.clientHeight;
    if (row.getAnimations().some((running) => running.id === "row-slide")) continue;
    if (was === undefined) {
      if (!seen) continue;
      row.animate([{ opacity: 0, transform: "translateY(16px) scale(0.97)" }, { opacity: 1, transform: "none" }], {
        ...GLIDE,
        fill: "backwards",
        delay: Math.min(arrived++ * STAGGER_MS, STAGGER_MAX_MS),
      });
    } else if (Math.abs(was - top) >= 1 && (seen || (was > 0 && was < innerHeight))) {
      const distance = Math.max(-FARTHEST_PX, Math.min(FARTHEST_PX, was - top));
      row.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], GLIDE);
    }
  }
  for (const { bar, was, now } of grown)
    if (now > 0 && Math.abs(was - now) >= 1)
      bar.animate([{ transform: `scaleX(${was / now})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], GLIDE);
}

/* ---------- 지켜보기 ---------- */

/** 고른 칸이 바뀌면 함께 갈리는 내용: 첫 화면의 기능 사진, 그래프 분석의 보기. 메뉴처럼 누른 쪽에서 들어온다. */
const panelsOf = (group: Element) =>
  group.matches(".intro-choices")
    ? document.querySelectorAll(".intro-preview > div")
    : group.matches(".graph-views")
      ? group.parentElement!.querySelectorAll(":scope > .graph-views ~ .chart-card")
      : [];

/** 고른 표시와 함께 갈리는 내용을 움직이고, 메뉴에서 옮겨 간 쪽을 돌려준다. */
function followChoice(changes: MutationRecord[]): Side | null {
  let menuSide: Side | null = null;
  for (const { type, attributeName, oldValue, target } of changes) {
    if (type !== "attributes" || (oldValue !== "page" && oldValue !== "true")) continue;
    // 한 번의 이동은 "앞 칸에서 빠짐"과 "새 칸에 붙음" 둘로 온다. 빠진 칸에서 시작해 같은 묶음의 새 칸을 찾는다.
    const from = target as Element;
    const chosen = `[${attributeName}="${oldValue}"]`;
    const group = from.closest(`${PILL_GROUP}, .intro-choices`);
    const to = group?.querySelector(chosen);
    if (!group || !to || to === from) continue;
    if (group.matches(PILL_GROUP)) movePill(group, from, to);
    const side: Side = from.compareDocumentPosition(to) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
    if (group.matches(MENU)) menuSide = side;
    for (const panel of panelsOf(group)) push(panel, side);
  }
  return menuSide;
}

new MutationObserver((changes) => {
  const still = prefersStill();
  noticeRoute(still ? null : followChoice(changes));
  if (!changes.some((change) => change.type === "childList")) return;

  const shown = document.querySelector("main .screen");
  if (shown !== screen) {
    screen = shown;
    // 다른 화면의 줄과 자리를 견주지 않는다.
    filtered = null;
    // 화면 코드를 받는 동안의 자리 표시는 밀지 않고 진짜 화면을 기다린다.
    if (!still && shown && comingFrom && !shown.querySelector(".loading-shape")) {
      if (performance.now() < comingFrom.until) push(shown, comingFrom.side);
      comingFrom = null;
    }
  }
  if (filtered) {
    if (performance.now() < filtered.until) settleRows(filtered);
    filtered = null;
  }
}).observe(document.body, { subtree: true, childList: true, attributeFilter: ["aria-current", "aria-pressed", "aria-selected"], attributeOldValue: true });
