// 폰의 확인 창(ui.tsx Dialog, 화면 아래에 붙은 시트)을 손가락으로 끌어내려 닫는다. 손잡이가 있는 창 머리에서만 시작한다.
// 본문에서도 받으면 창 안 스크롤·입력과 부딪힌다. 닫는 일은 [닫기] 버튼을 대신 누르는 것이라, 닫기 전에 한 번 묻는 창은
// 그대로 묻고 제자리로 돌아온다. 모양은 styles/17-motion.css에 있다.
import { GLIDE, prefersStill } from "./springs";

const PHONE = "(max-width: 767px)";
/** 이만큼 움직이기 전에는 누른 것인지 끄는 것인지 정하지 않는다. */
const DRAG_START_PX = 8;
/** 손을 뗀 속도로 더 갔을 거리를 더해(px/ms × 이 값) 창 높이의 절반을 넘으면 닫는다. 짧고 빠르게 튕겨도 닫힌다. */
const THROW_MS = 180;
/** 뗀 순간의 속도는 마지막 이 시간 동안의 움직임으로 잰다. 끌다가 멈춘 뒤 떼면 0에 가깝다. */
const SPEED_WINDOW_MS = 80;
/** 닫히는 시간. 나갈 때는 들어올 때(420ms)보다 빠르다. */
const LEAVE_MS = 220;

const offsetOf = (sheet: Element) => new DOMMatrix(getComputedStyle(sheet).transform).m42;

function place(sheet: HTMLElement, y: number) {
  sheet.style.transform = y > 0 ? `translateY(${y}px)` : "";
  // 뒤 덮개는 창이 내려간 만큼 옅어진다.
  sheet.style.setProperty("--pulled", String(Math.min(1, y / sheet.offsetHeight)));
}

/** 지금 자리에서 to까지 움직인다. 도는 중에 다시 잡으면 취소되고 done은 불리지 않는다. */
function glide(sheet: HTMLElement, to: number, duration: number, done?: () => void) {
  const from = offsetOf(sheet);
  place(sheet, to);
  if (prefersStill()) return done?.();
  const slide = sheet.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], { ...GLIDE, duration, id: "sheet" });
  slide.onfinish = () => done?.();
}

function drag(sheet: HTMLElement, press: PointerEvent) {
  let grabbedAt = 0;
  let dragging = false;
  let trail: { at: number; y: number }[] = [];

  const move = (event: PointerEvent) => {
    if (event.pointerId !== press.pointerId) return;
    if (!dragging) {
      if (Math.abs(event.clientY - press.clientY) < DRAG_START_PX) return;
      dragging = true;
      // 올라오던 중에 잡아도 보이던 자리에서 이어진다.
      grabbedAt = event.clientY - offsetOf(sheet);
      for (const running of sheet.getAnimations()) running.cancel();
      sheet.setPointerCapture(event.pointerId);
    }
    place(sheet, Math.max(0, event.clientY - grabbedAt));
    trail = [...trail.filter((point) => event.timeStamp - point.at < SPEED_WINDOW_MS), { at: event.timeStamp, y: event.clientY }];
  };
  const release = (event: PointerEvent) => {
    if (event.pointerId !== press.pointerId) return;
    stop.abort();
    if (!dragging) return;
    const first = trail.find((point) => event.timeStamp - point.at < SPEED_WINDOW_MS);
    const speed = first ? (event.clientY - first.y) / Math.max(1, event.timeStamp - first.at) : 0;
    const height = sheet.offsetHeight;
    if (event.type === "pointercancel" || offsetOf(sheet) + speed * THROW_MS < height / 2) return glide(sheet, 0, GLIDE.duration);
    glide(sheet, height, LEAVE_MS, () => {
      sheet.querySelector<HTMLButtonElement>(".dialog-head button")?.click();
      // 닫지 않기로 한 창(저장 중이거나 되묻는 창)은 다시 올라온다.
      requestAnimationFrame(() => sheet.isConnected && glide(sheet, 0, GLIDE.duration));
    });
  };
  const stop = new AbortController();
  const { signal } = stop;
  sheet.addEventListener("pointermove", move, { signal });
  sheet.addEventListener("pointerup", release, { signal });
  sheet.addEventListener("pointercancel", release, { signal });
}

document.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" || !event.isPrimary || !matchMedia(PHONE).matches) return;
  const sheet = (event.target as Element).closest(".dialog-head")?.closest<HTMLElement>(".dialog[open]");
  if (sheet) drag(sheet, event);
});
