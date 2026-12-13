import "./styles/14-mark-tips.css";

/**
 * 마크 설명 말풍선: data-tip 속성이 있는 요소(콤비·어려운 상대·기피 같은 작은 배지)에 마우스를 올리면 그 글을 작게 띄운다.
 * 문서 전체에 한 번만 건다(main.tsx가 첫 화면을 그린 뒤 불러옴). 새 마크는 title 대신 data-tip만 달면 같은 효과를 받는다.
 *
 * - title을 쓰지 않는 까닭: 브라우저 기본 풍선은 1초쯤 늦게 뜨고 글자 크기·색을 정할 수 없다. 둘을 함께 달면 두 번 뜬다.
 * - 말풍선은 화면 고정(position: fixed) 한 개다. 편성판 칸처럼 넘침을 자르는 상자 안에서도 잘리지 않고,
 *   화면 가장자리에서는 안쪽으로 밀어 넣어 모바일에서 가로 넘침을 만들지 않는다.
 * - 마우스만 다룬다. 배지는 대개 버튼(편성판 자리) 안에 있어 따로 초점을 받을 수 없고, 터치에서는 누르면 자리 선택이 먼저다.
 *   배지 글자 자체가 뜻을 말하고 말풍선은 근거(승패·이름)를 더하는 보조라 낭독기에는 따로 읽히지 않아도 된다.
 */

/** 말풍선과 요소 사이, 화면 가장자리와의 최소 거리(px, 4px 척도의 space-2). */
const GAP = 8;
/** 마우스가 스쳐 지나갈 때 깜빡이지 않게 기다리는 시간(ms). */
const SHOW_DELAY = 120;

let bubble: HTMLDivElement | null = null;
let current: HTMLElement | null = null;
let timer = 0;

function hide() {
  window.clearTimeout(timer);
  current = null;
  if (bubble) bubble.hidden = true;
}

function show(target: HTMLElement) {
  const text = target.dataset.tip;
  if (!text || !target.isConnected) return;
  if (!bubble) {
    bubble = document.createElement("div");
    bubble.className = "mark-tip";
    bubble.setAttribute("role", "tooltip");
    document.body.append(bubble);
  }
  bubble.textContent = text;
  bubble.hidden = false;
  const anchor = target.getBoundingClientRect();
  const { width, height } = bubble.getBoundingClientRect();
  // 위에 자리가 없으면 아래로. 가로는 요소 가운데에 맞추되 화면 안에 머문다.
  const top = anchor.top - height - GAP >= GAP ? anchor.top - height - GAP : anchor.bottom + GAP;
  const left = Math.min(Math.max(anchor.left + anchor.width / 2 - width / 2, GAP), window.innerWidth - width - GAP);
  bubble.style.top = `${top}px`;
  bubble.style.left = `${Math.max(left, GAP)}px`;
}

function tipTarget(event: Event): HTMLElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tip]") : null;
}

document.addEventListener("pointerover", (event) => {
  if (event.pointerType !== "mouse") return;
  const target = tipTarget(event);
  if (target === current) return;
  hide();
  if (!target) return;
  current = target;
  timer = window.setTimeout(() => show(target), SHOW_DELAY);
});
document.addEventListener("pointerout", (event) => {
  if (current && !current.contains(event.relatedTarget as Node | null)) hide();
});
// 누르거나 내리면 자리가 바뀌므로 닫는다(누른 뒤 편성판이 다시 그려져 요소가 사라지기도 한다).
document.addEventListener("pointerdown", hide);
window.addEventListener("scroll", hide, { capture: true, passive: true });
