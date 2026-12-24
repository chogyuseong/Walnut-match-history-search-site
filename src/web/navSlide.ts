// 메뉴의 고른 표시(04-surfaces.css, 지금 칸의 ::before)를 앞에 있던 칸에서 새 칸으로 미끄러뜨린다.
// 운영 메뉴(App.tsx Tabs)와 조회·예시 메뉴(Viewer·Demo)가 aria-current="page"를 옮기는 것을 지켜보므로 메뉴 코드는 이 파일을
// 모른다. 없어도 표시는 제자리에 보인다. 첫 화면 예산에 넣지 않으려고 main.tsx가 첫 그림 뒤에 따로 받는다.

export {};

const MENU = ".tabs, .viewer-nav";
/** 01-tokens.css의 --motion-move·--ease-out과 같은 값(Web Animations는 CSS 변수를 읽지 못한다). */
const SLIDE = { duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)", pseudoElement: "::before" };

function slide(from: Element, to: Element) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const before = from.getBoundingClientRect();
  const after = to.getBoundingClientRect();
  // 폭에 따라 숨는 칸(.nav-wide-only)에서 왔거나 그리로 갔으면 옮길 자리가 없다.
  if (before.width === 0 || after.width === 0) return;
  const start = `translate(${before.left - after.left}px, ${before.top - after.top}px) scaleX(${before.width / after.width})`;
  to.animate([{ transform: start }, { transform: "none" }], SLIDE);
}

new MutationObserver((changes) => {
  // 한 번의 이동은 "앞 칸에서 빠짐"과 "새 칸에 붙음" 둘로 온다. 같은 메뉴 안의 짝만 잇는다.
  const left = changes.find((c) => c.oldValue === "page" && !(c.target as Element).hasAttribute("aria-current"))?.target as Element | undefined;
  const menu = left?.closest(MENU);
  const arrived = menu?.querySelector('[aria-current="page"]');
  if (left && arrived) slide(left, arrived);
}).observe(document.body, { subtree: true, attributeFilter: ["aria-current"], attributeOldValue: true });
