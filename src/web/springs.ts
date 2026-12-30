// 움직임 코드가 함께 쓰는 스프링 값(motionParts.tsx, liveMotion.ts, sheetDrag.ts). CSS 쪽 같은 값은 styles/17-motion.css 맨 위에
// 있다. Web Animations는 CSS 변수를 읽지 못해 두 곳에 적으므로 한쪽을 바꾸면 다른 쪽도 바꾼다.

/** 자리를 옮기는 모든 것: 곧바로 출발해 길게 가라앉는다(iOS 시트의 곡선). 지나쳤다 돌아오지 않는다. */
export const GLIDE = { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };

/**
 * 멈춰 있던 것이 0에서 1로 가는 스프링의 t초 뒤 위치. 튕기지 않는다(감쇠비 1).
 * response는 "얼마나 빨리 따라붙나"(초)다. 끝나는 시간은 대략 response의 1.2배다.
 */
export function springAt(response: number, t: number): number {
  const pull = ((2 * Math.PI) / response) * t;
  return 1 - (1 + pull) * Math.exp(-pull);
}

export const prefersStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
