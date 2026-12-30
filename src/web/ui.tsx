// 첫 화면 껍데기(App·상단 바·로그인 상태·모임 바꾸기·오류 화면)가 쓰는 화면 부품만 둔다.
// 이 파일은 index.html의 진입 묶음에 그대로 실리므로, 통계·칭호·날짜 형식처럼 화면에서만 쓰는 계산을 부르지 않는다.
// 화면 전용 부품(머리·표·막대·배지 등)은 screenKit.tsx에 있다. 껍데기에 들어가도 되는 파일 목록은 scripts/shell-modules.mjs.
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ApiFailure } from "./api";
import { SessionExpiredNote } from "./sessionExpiredNote";

/** 화면이나 기록을 받는 동안의 표시. 글자 아래에 제목과 줄이 올 자리를 옅은 면으로 잡는다(02-base.css .loading-shape). */
export function Loading() {
  return (
    <>
      <p>불러오는 중…</p>
      <div className="loading-shape" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </>
  );
}

/** 지금 열려 있는 확인 창 수. 창 위에 창을 열면 2 이상이 된다. */
let openDialogCount = 0;
const dialogCountListeners = new Set<() => void>();

function changeOpenDialogCount(step: 1 | -1) {
  openDialogCount += step;
  for (const listener of dialogCountListeners) listener();
}

function subscribeDialogCount(listener: () => void) {
  dialogCountListeners.add(listener);
  return () => dialogCountListeners.delete(listener);
}

/**
 * 확인 창이 하나라도 열려 있는지. 모달이 열린 동안 창 밖은 inert라 화면 읽기 프로그램이 알림을 읽지 못하므로,
 * 하단 알림(App.tsx)은 창이 닫힐 때까지 미뤘다가 보여 준다.
 */
export function useDialogOpen(): boolean {
  return useSyncExternalStore(subscribeDialogCount, () => openDialogCount > 0);
}

/**
 * 확인 창. 브라우저 기본 모달(<dialog> + showModal)이라 뒤 화면은 누르거나 읽을 수 없고(inert), 초점은 창 안에서만 돈다.
 * Esc·안드로이드 뒤로가기는 cancel 이벤트로 받아 onClose를 부른다. 창을 실제로 없애는 일은 부르는 쪽(상태)이 한다.
 * 닫히면 열기 전에 초점이 있던 요소로 돌려준다. 창 이름은 제목(h2)을 aria-labelledby로 가리킨다.
 * 창 위에 창을 열어도 된다(브라우저가 맨 위 창만 Esc를 받게 한다).
 */
export function Dialog(props: {
  title: string;
  /** 모양이 다른 창(예: 화면을 다 쓰는 팀 발표)에 더하는 클래스. */
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onClose = useRef(props.onClose);
  onClose.current = props.onClose;
  // 그리기 전에 모달로 띄운다(닫힌 <dialog>는 보이지 않으므로 화면이 한 번 비어 보이지 않게).
  // 창이 열릴 때 한 번만 초점을 옮긴다. 다시 그릴 때마다 옮기면 입력 중인 칸에서 초점이 빠진다.
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    changeOpenDialogCount(1);
    // 브라우저는 첫 버튼(닫기)에 초점을 줄 수 있다. 화면 읽기 프로그램이 제목부터 읽도록 창 자체에 준다(전과 같은 동작).
    dialog.focus();
    // Esc를 눌러도 브라우저가 바로 닫지 않게 막고, 닫을지는 부르는 쪽에 맡긴다(복구 코드 창은 닫기 전에 한 번 묻는다).
    const onCancel = (event: Event) => {
      event.preventDefault();
      onClose.current();
    };
    // 사용자 동작 없이 Esc를 거듭 누르면 브라우저가 preventDefault를 무시하고 닫아 버린다. 그때도 onClose를 부르고,
    // 부르는 쪽이 창을 남겨 두면 다시 띄운다(React는 창이 있다고 아는데 화면에서만 사라지는 일이 없게).
    const onForcedClose = () => {
      onClose.current();
      requestAnimationFrame(() => {
        if (dialog.isConnected && !dialog.open) dialog.showModal();
      });
    };
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onForcedClose);
    return () => {
      // 리스너를 먼저 떼야 아래 close()가 onClose를 다시 부르지 않는다.
      dialog.removeEventListener("cancel", onCancel);
      dialog.removeEventListener("close", onForcedClose);
      if (dialog.open) dialog.close();
      changeOpenDialogCount(-1);
      // 화면이 그 자리로 튀지 않게 스크롤은 하지 않는다(창은 화면 위에 떠 있었으므로 보통 연 요소가 보인다).
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog className={props.className ? `dialog ${props.className}` : "dialog"} aria-labelledby={titleId} tabIndex={-1} ref={ref}>
      <div className="dialog-head">
        <h2 id={titleId}>{props.title}</h2>
        <button type="button" className="link" onClick={props.onClose}>
          닫기
        </button>
      </div>
      {props.children}
    </dialog>
  );
}

/**
 * 저장 상태 문구. 서버가 확인하기 전에는 "저장됨"을 쓰지 않는다.
 * resends: onCheck가 서버 상태를 읽는 게 아니라 같은 요청 ID로 같은 요청을 다시 보내는 화면이면 그 버튼 이름("다시 저장해 보기").
 * 서버가 요청 ID로 처음 결과를 돌려주므로(server/mutation.ts) 두 번 들어가지 않지만, 버튼 이름은 실제로 하는 일을 적는다.
 * 넘기기 전에 그 화면이 재시도에 정말 같은 요청 ID를 쓰는지 확인한다. 새 ID를 만들면 두 번 들어간다.
 * 경기 시작(usePrepStart.retryLast)은 오류가 바뀌면 다시 읽기만 해서 "확인하기" 그대로 둔다.
 */
export function ErrorNote(props: { error: unknown; onCheck?: () => void; resends?: string }) {
  const { error } = props;
  if (!error) return null;
  if (error instanceof ApiFailure) {
    if (error.kind === "offline") {
      return (
        <p className="note error" role="alert">
          인터넷에 연결돼 있지 않아 저장하지 못했어요. 입력은 그대로 있어요.
        </p>
      );
    }
    if (error.kind === "unknown") {
      return (
        <p className="note error" role="alert">
          저장됐는지 확인하지 못했어요. 입력은 그대로 있어요.
          {props.resends && " 이미 됐으면 다시 눌러도 두 번 들어가지 않아요."}{" "}
          {props.onCheck && (
            <button type="button" className="link" onClick={props.onCheck}>
              {props.resends ?? "확인하기"}
            </button>
          )}
        </p>
      );
    }
    if (error.status === 401) return <SessionExpiredNote />;
    if (error.code === "VERSION_CONFLICT") {
      return (
        <p className="note error" role="alert">
          그 사이 내용이 바뀌었어요. 입력은 그대로 있어요. 최신 상태를 확인한 뒤 다시 저장해 주세요.
        </p>
      );
    }
    return (
      <p className="note error" role="alert">
        {error.message}
      </p>
    );
  }
  return (
    <p className="note error" role="alert">
      알 수 없는 문제가 생겼어요. 다시 시도해 주세요.
    </p>
  );
}

/** 복사 버튼. 클립보드가 거부되면 선택할 수 있는 글 상자를 그 자리에 보여준다. */
export function CopyButton(props: { label: string; text: () => string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const [manualText, setManualText] = useState("");
  return (
    <span className="copy">
      <button
        type="button"
        className="secondary"
        onClick={async () => {
          const text = props.text();
          if (await copyText(text)) {
            setState("copied");
            setTimeout(() => setState("idle"), 2500);
          } else {
            setManualText(text);
            setState("manual");
          }
        }}
      >
        {state === "copied" ? "복사했어요" : props.label}
      </button>
      {/* 버튼 글자가 바뀌는 것만으로는 낭독기가 알리지 않는 경우가 많다. 알림 영역은 늘 그려 두고 글만 바꾼다
          (영역이 글과 함께 새로 생기면 읽지 않는 낭독기가 있다). role="status"가 아니라 aria-live만 둔다: 복사 버튼이 화면마다
          여럿이라, 빈 status가 늘면 화면의 진짜 상태 문구(저장됨·지웠어요 등)를 찾는 쪽과 겹친다. */}
      <span className="sr-only" aria-live="polite">
        {state === "copied" ? "복사했어요" : ""}
      </span>
      {state === "manual" && (
        <label className="manual-copy">
          복사하지 못했어요. 아래 글을 길게 눌러 직접 복사해 주세요.
          <textarea readOnly value={manualText} rows={8} onFocus={(e) => e.currentTarget.select()} />
        </label>
      )}
    </span>
  );
}

/** 글자를 입력하는 칸인지(화면 키보드가 열리는 칸). 체크 상자·라디오·버튼은 아니다. */
function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  if (el instanceof HTMLInputElement) {
    return !el.readOnly && !["checkbox", "radio", "button", "submit", "file", "range", "color"].includes(el.type);
  }
  return (el as HTMLElement).isContentEditable === true;
}

/** 키보드가 차지했다고 보는 최소 높이(px). 주소창이 접히고 펴지는 정도는 넘는다. */
const KEYBOARD_GAP = 150;

/**
 * 화면 키보드가 열려 있는지. 기기마다 키보드가 화면을 줄이는 방식이 둘이라 둘 다 본다.
 * - 보이는 영역(visualViewport)만 줄어드는 방식: 창 높이와 보이는 영역 높이의 차.
 * - 창(innerHeight) 자체가 줄어드는 방식: 입력 칸에 초점이 있는 동안 창이 평소보다 낮아진 정도.
 * 열려 있으면 하단 고정 버튼을 본문 안으로 옮기고 하단 탭을 숨긴다(입력 칸을 가리지 않게).
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let baseHeight = window.innerHeight;
    let baseWidth = window.innerWidth;
    const viewport = window.visualViewport;
    const update = () => {
      // 가로·세로를 돌리면 기준을 새로 잡는다.
      if (window.innerWidth !== baseWidth) {
        baseWidth = window.innerWidth;
        baseHeight = window.innerHeight;
      }
      const focused = isTextField(document.activeElement);
      if (!focused) baseHeight = window.innerHeight;
      else baseHeight = Math.max(baseHeight, window.innerHeight);
      const visualGap = viewport ? window.innerHeight - viewport.height : 0;
      const layoutGap = baseHeight - window.innerHeight;
      setOpen(visualGap > KEYBOARD_GAP || (focused && layoutGap > KEYBOARD_GAP));
    };
    // 초점이 빠질 때는 다음 칸으로 옮겨 가는 중일 수 있어 한 박자 뒤에 본다.
    const later = () => setTimeout(update, 0);
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return open;
}

/** 키보드가 열려 있으면 <html data-keyboard="open">을 단다. CSS가 좁은 화면의 하단 탭을 숨긴다. */
export function useKeyboardFlag(): void {
  const open = useKeyboardOpen();
  useEffect(() => {
    if (open) document.documentElement.dataset.keyboard = "open";
    else delete document.documentElement.dataset.keyboard;
  }, [open]);
}

/** 키보드가 내려가며 화면 높이가 바뀌는 동안 resize가 여러 번 온다. 마지막 resize 뒤 이만큼 조용하면 다 내려갔다고 본다(ms). */
const KEYBOARD_SETTLE_MS = 100;
/** 키보드를 내렸는데 화면 크기 변화 신호(resize)가 오지 않는 기기에서 더 기다리지 않고 움직이는 한도(ms). */
const KEYBOARD_CLOSE_LIMIT_MS = 600;
/**
 * 고정 머리·하단 탭을 뺀 쓸 수 있는 높이 가운데 결과가 이만큼(또는 결과 전체가) 보이면 "이미 보인다"고 치고 움직이지 않는다.
 * 390×844에서 약 300px(랭킹 줄 5개쯤). PC에서는 결과가 화면 위쪽 절반쯤에서 시작하면 그대로 둔다.
 * 낮추면 결과가 화면 아래에 한두 줄만 걸쳐도 멈춰서, 검색한 뒤 손으로 다시 내려야 하는 일이 돌아온다.
 */
const RESULT_SEEN_SHARE = 0.5;

/**
 * 키보드가 열려 있었으면 다 내려간 뒤(보이는 화면 높이가 자리 잡은 뒤)에 run을 부른다.
 * 돌려주는 함수는 기다림을 그만둔다(검색을 다시 하거나 화면을 떠날 때).
 */
function afterKeyboardCloses(keyboardWasOpen: boolean, run: () => void): () => void {
  if (!keyboardWasOpen) {
    run();
    return () => {};
  }
  const viewport = window.visualViewport;
  let settle = 0;
  const stop = () => {
    clearTimeout(settle);
    clearTimeout(limit);
    viewport?.removeEventListener("resize", onResize);
    window.removeEventListener("resize", onResize);
  };
  const finish = () => {
    stop();
    run();
  };
  const onResize = () => {
    clearTimeout(settle);
    settle = window.setTimeout(finish, KEYBOARD_SETTLE_MS);
  };
  const limit = window.setTimeout(finish, KEYBOARD_CLOSE_LIMIT_MS);
  viewport?.addEventListener("resize", onResize);
  window.addEventListener("resize", onResize);
  return stop;
}

/** 화면을 스크롤해 옮길 때의 움직임. 움직임 줄이기를 켠 사용자에게는 부드럽게 미끄러지지 않고 바로 옮긴다(6절). */
export function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/**
 * results가 이미 보이면 그대로 두고, 아니면 첫머리가 화면 위쪽에 오게 올린다.
 * 위아래 가림 여백은 html의 scroll-padding(상단 고정 머리·하단 탭·고정 버튼 몫)을 그대로 쓴다.
 * 대화 상자 안에서는 창 안 스크롤 상자 기준으로 최소한만 움직인다(뒤 화면을 끌고 가지 않게).
 */
function revealResults(results: HTMLElement) {
  const behavior = scrollBehavior();
  if (results.closest("dialog")) {
    results.scrollIntoView({ block: "nearest", behavior });
    return;
  }
  const root = getComputedStyle(document.documentElement);
  const padTop = parseFloat(root.scrollPaddingTop) || 0;
  const padBottom = parseFloat(root.scrollPaddingBottom) || 0;
  const viewHeight = window.visualViewport?.height ?? window.innerHeight;
  const usable = viewHeight - padTop - padBottom;
  const box = results.getBoundingClientRect();
  const seen = box.top >= padTop && box.top + Math.min(box.height, usable * RESULT_SEEN_SHARE) <= viewHeight - padBottom;
  if (!seen) results.scrollIntoView({ block: "start", behavior });
}

/**
 * 검색 칸에서 검색 키(Enter)를 누르면 키보드를 내리고 결과 첫머리로 옮긴다. 휴대폰에서 검색 뒤 손으로 내려야 결과가
 * 보이던 것을 없애려는 것이다. 글자를 치는 동안에는 아무것도 하지 않는다(입력할 때마다 화면이 튀지 않게).
 * 쓰는 법: 결과 목록과 "일치하는 이름이 없어요" 안내를 함께 감싼 요소에 ref={results}, tabIndex={-1}을 달고
 * 검색 칸에 onKeyDown={onSearchKey}, enterKeyHint="search"를 단다.
 * 화면 키보드를 내려야 하는 기기(키보드가 열려 있거나 주 입력이 터치)에서만 초점을 결과 감싼 요소로 옮긴다.
 * 그래야 키보드가 내려가고 화면 읽기 사용자가 결과 첫머리부터 듣는다. tabIndex -1이라 Tab 순서에는 끼지 않는다.
 * PC(마우스·실물 키보드)에서는 초점을 검색 칸에 그대로 둔다. 옮기면 검색어를 고치려고 다시 눌러야 하고, 초점 위치도 안 보인다.
 * 터치 조건까지 보는 까닭: 키보드 열림 감지(useKeyboardOpen)가 안 되는 휴대폰 브라우저에서 초점을 안 옮기면 키보드가 떠서 결과를 가린다.
 * Enter가 이미 다른 일을 하는 칸(새 이름 넣기·챔피언 고르기)에는 쓰지 않는다.
 */
export function useSearchJump<T extends HTMLElement>() {
  const results = useRef<T>(null);
  const frame = useRef(0);
  const stopWaiting = useRef<() => void>(() => {});
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      stopWaiting.current();
    },
    [],
  );

  // 한 프레임 미룬다: 폼 제출(전적 검색)과 React 다시 그리기가 먼저 끝나야 결과 요소가 제자리에 있다.
  // 같은 Enter가 두 번 와도(조합 확정 Enter를 두 번 내보내는 브라우저) 앞의 예약을 지우므로 한 번만 움직인다.
  function scheduleJump(input: HTMLInputElement, keyboardWasOpen: boolean, dismissKeyboard: boolean) {
    cancelAnimationFrame(frame.current);
    stopWaiting.current();
    frame.current = requestAnimationFrame(() => {
      const target = results.current;
      if (input.value.trim() === "" || !target?.isConnected) {
        if (dismissKeyboard) input.blur();
        return;
      }
      if (dismissKeyboard) target.focus({ preventScroll: true });
      stopWaiting.current = afterKeyboardCloses(keyboardWasOpen, () => {
        if (target.isConnected) revealResults(target);
      });
    });
  }

  function onSearchKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    const input = event.currentTarget;
    // 키를 누른 순간에 잰다. 초점이 옮겨 간 뒤에는 키보드 열림 표시가 곧 꺼져 판단이 흔들린다.
    const keyboardWasOpen = document.documentElement.dataset.keyboard === "open";
    const dismissKeyboard = keyboardWasOpen || window.matchMedia("(pointer: coarse)").matches;
    // 한글 조합 중 Enter: 이 순간에는 마지막 글자가 아직 입력값에 없다. 조합이 끝난 뒤에 옮겨야 글자가 빠지지 않는다.
    // 자판에 따라 검색 키 한 번이 곧 이 Enter라서, 무시하면 검색 키를 두 번 눌러야 하는 기기가 생긴다.
    if (event.nativeEvent.isComposing) {
      input.addEventListener("compositionend", () => scheduleJump(input, keyboardWasOpen, dismissKeyboard), { once: true });
      return;
    }
    // Safari는 조합이 끝난 직후의 Enter를 keyCode 229로 보낸다. 이미 입력값에 들어간 뒤라 그대로 옮긴다.
    scheduleJump(input, keyboardWasOpen, dismissKeyboard);
  }

  return { results, onSearchKey };
}

/** 클립보드에 복사한다. 실패하면 false를 돌려주고 호출한 쪽이 글 상자를 보여준다. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * 메뉴·첫 화면 소개의 선 아이콘. 20×20 칸, 선 1.5px(CLAUDE.md 7절), 색은 글자색을 따른다(styles.css .line-icon).
 * today·search·records·ranking·graphs·group·link는 확정 시안(docs/design-mockup/home-gold.html)의 symbol을 그대로 옮겼고,
 * champions·now·summary·me·feedback은 시안에 없어 같은 칸·같은 굵기·둥근 끝으로 새로 그렸다. 외부 아이콘 세트를 섞지 않는다.
 * 아이콘만으로 뜻을 전하지 않는다. 늘 옆에 글자가 있으므로 보조 기기에는 숨긴다.
 */
const LINE_ICON_PATHS = {
  today: (
    <>
      <rect x="3" y="4" width="14" height="13" rx="2" />
      <path d="M3 8h14M7 2.5v3M13 2.5v3" />
    </>
  ),
  search: (
    <>
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13 13l4 4" />
    </>
  ),
  records: <path d="M7 5h10M7 10h10M7 15h10M3 5h.5M3 10h.5M3 15h.5" />,
  ranking: <path d="M4 17V11M10 17V4M16 17v-8" />,
  graphs: <path d="M3 17h14M4 13l4-4 3 3 5-6" />,
  group: (
    <>
      <circle cx="7" cy="7" r="2.5" />
      <circle cx="14" cy="8" r="2" />
      <path d="M2.5 16c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M12.5 16c0-1.8 1-3 2.5-3s2.5 1.2 2.5 3" />
    </>
  ),
  link: (
    <path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-1 1M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l1-1" />
  ),
  champions: <path d="M10 2.5l6 2.5v4.5c0 3.8-2.6 6.4-6 8-3.4-1.6-6-4.2-6-8V5z" />,
  now: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M8.5 7.5l4 2.5-4 2.5z" />
    </>
  ),
  summary: (
    <>
      <rect x="3" y="3" width="6" height="6" rx="1.5" />
      <rect x="11" y="3" width="6" height="6" rx="1.5" />
      <rect x="3" y="11" width="6" height="6" rx="1.5" />
      <rect x="11" y="11" width="6" height="6" rx="1.5" />
    </>
  ),
  me: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 17c0-3.3 2.7-5 6-5s6 1.7 6 5" />
    </>
  ),
  // 말풍선(피드백 탭·상단 바 링크). 시안에 없어 같은 칸·굵기로 그렸다.
  feedback: <path d="M4 4.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3H4A1.5 1.5 0 0 1 2.5 13V6A1.5 1.5 0 0 1 4 4.5z" />,
  // 해·달(상단 바 테마 버튼). 지금 테마가 아니라 누르면 바뀔 테마를 그린다.
  sun: (
    <>
      <circle cx="10" cy="10" r="3.5" />
      <path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.06 1.06M14.24 14.24l1.06 1.06M4.7 15.3l1.06-1.06M14.24 5.76l1.06-1.06" />
    </>
  ),
  moon: <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7z" />,
  // check·alert는 styles.css의 --icon-check·--icon-alert(안내 상자·배지 아이콘)와 같은 그림이다. 바꾸면 둘 다 바꾼다.
  check: (
    <>
      <circle cx="10" cy="10" r="7.25" />
      <path d="M6.75 10.25l2.25 2.25 4.25-4.5" />
    </>
  ),
  alert: (
    <>
      <path d="M10 3.25l7.25 12.5H2.75z" />
      <path d="M10 8.25v3.25M10 13.75v.01" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type LineIconName = keyof typeof LINE_ICON_PATHS;

/** small: 16px(글줄·칩 안). 선 굵기는 CSS가 1.5px로 맞춘다(.line-icon.small). */
export function LineIcon(props: { name: LineIconName; small?: boolean }) {
  return (
    <svg className={props.small ? "line-icon small" : "line-icon"} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {LINE_ICON_PATHS[props.name]}
    </svg>
  );
}

/** 주소를 바꿔 다른 화면으로 넘긴다. replace라서 뒤로 가기가 넘기기 전 주소로 돌아와 다시 넘기는 일이 없다. */
export function Redirect(props: { to: string }) {
  useEffect(() => {
    location.replace(props.to);
  }, [props.to]);
  return null;
}
