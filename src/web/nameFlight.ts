// 목록에서 사람 이름을 누르면 그 이름이 개인 기록의 제목(h1) 자리로 옮겨 간다. 어느 화면에서 눌렀든 되도록 목록 코드를 고치지
// 않고, 누른 순간 버튼 안 글자들의 자리를 적어 두었다가 새 화면의 제목과 같은 글자를 찾아 잇는다. 없어도 화면은 그대로 열린다.
// 첫 화면 예산에 넣지 않으려고 main.tsx가 첫 그림 뒤에 따로 받는다.

export {};

/** 01-tokens.css의 --motion-move·--ease-out과 같은 값(Web Animations는 CSS 변수를 읽지 못한다). */
const FLIGHT: KeyframeAnimationOptions = { id: "name-flight", duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)" };
/** 이보다 늦게 제목이 나오면(화면 코드를 처음 받는 중) 잇지 않는다. 눌렀다는 것을 잊은 뒤에 이름이 날아오면 뜬금없다. */
const GIVE_UP_MS = 400;
/** 개인 기록 주소: 운영(#/p/…), 모임 링크·참가 중인 모임·예시(#/v/토큰/p/… 등). */
const PERSON_ROUTE = /\/p\/[^/?]+/;

interface Seat {
  left: number;
  top: number;
  size: number;
}
const fontSize = (el: Element) => parseFloat(getComputedStyle(el).fontSize);

/** 버튼 안에서 글자만 든 요소마다 글자가 실제로 놓인 자리. 칸이 아니라 글자를 재야 오른쪽 정렬한 이름도 제자리에서 출발한다. */
function seatsIn(button: Element): Map<string, Seat> {
  const seats = new Map<string, Seat>();
  const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode()) {
    const text = texts.currentNode;
    range.selectNodeContents(text);
    const { left, top, width } = range.getBoundingClientRect();
    if (width > 0) seats.set(text.textContent!.trim(), { left, top, size: fontSize(text.parentElement!) });
  }
  return seats;
}

document.addEventListener(
  "click",
  (event) => {
    // 키보드로 누르면(detail 0) 잇지 않는다. 연달아 빠르게 옮겨 다니는 조작이라 움직임이 기다림이 된다.
    if (event.detail === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const button = (event.target as Element).closest("button, a");
    if (!button) return;
    const from = location.hash;
    const seats = seatsIn(button);
    const pressedAt = performance.now();
    const land = () => {
      if (performance.now() - pressedAt > GIVE_UP_MS) return;
      const title = document.querySelector("main h1");
      const seat = location.hash !== from && PERSON_ROUTE.test(location.hash) && title ? seats.get(title.textContent!.trim()) : undefined;
      if (!title || !seat) {
        requestAnimationFrame(land);
        return;
      }
      const to = title.getBoundingClientRect();
      const start = `translate(${seat.left - to.left}px, ${seat.top - to.top}px) scale(${seat.size / fontSize(title)})`;
      title.animate([{ transform: start, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }], FLIGHT);
    };
    requestAnimationFrame(land);
  },
  // 이동 처리(React)보다 먼저 자리를 잰다.
  true,
);
