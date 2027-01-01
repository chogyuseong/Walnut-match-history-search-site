// 긴 화면의 바로가기 줄(개인 기록). 화면 머리가 위로 지나가면 창 위에 붙어 나타나고, 누르면 그 구역으로 내려가며,
// 지금 보는 구역을 고른 칸으로 표시한다. 모양은 styles/21-section-jump.css.
import { useEffect, useState, type RefObject } from "react";
import { prefersStill } from "./motionParts";

export interface JumpTarget {
  /** 줄에 보이는 짧은 이름. 폰 360px에서 다섯 칸이 한 줄에 들어가야 한다. */
  label: string;
  /** 옮겨 갈 section의 aria-label. 화면에서 그 이름을 바꾸면 여기도 바꾼다. */
  section: string;
}

/** 구역 머리가 창 위에서 이만큼(창 높이 비율) 안으로 올라오면 그 구역을 보는 중으로 친다. */
const READING_LINE = 0.4;

function targetsIn(screen: HTMLElement, jumps: readonly JumpTarget[]) {
  return jumps.map((jump) => screen.querySelector<HTMLElement>(`section[aria-label="${jump.section}"]`));
}

/** 위 끝이 기준선을 지난 마지막 구역의 순번. 없으면 -1. findLastIndex는 오래된 브라우저에 없어 뒤에서부터 직접 센다. */
function lastIndexAbove(tops: readonly number[], line: number): number {
  let at = tops.length - 1;
  while (at >= 0 && tops[at]! > line) at--;
  return at;
}

export function SectionJump(props: { name: string; screen: RefObject<HTMLElement | null>; jumps: readonly JumpTarget[] }) {
  const { screen, jumps } = props;
  /** 지금 보는 구역의 순번. 화면 머리가 아직 보이면 null이고 줄을 그리지 않는다. */
  const [reading, setReading] = useState<number | null>(null);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const head = screen.current?.querySelector(".screen-head");
      if (!screen.current || !head || head.getBoundingClientRect().bottom > 0) {
        setReading(null);
        return;
      }
      const page = document.documentElement;
      const atEnd = page.scrollTop + innerHeight >= page.scrollHeight - 2;
      const line = atEnd ? innerHeight : innerHeight * READING_LINE;
      const tops = targetsIn(screen.current, jumps).map((section) => section?.getBoundingClientRect().top ?? Infinity);
      setReading(Math.max(0, lastIndexAbove(tops, line)));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [screen, jumps]);

  if (reading === null) return null;

  const jump = (order: number) => {
    const section = targetsIn(screen.current!, jumps)[order];
    if (!section) return;
    // 읽는 자리도 함께 옮긴다. 화면만 내리면 다음 Tab이 줄 옆 칸으로 가고 화면 읽기 프로그램은 구역이 바뀐 줄 모른다.
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start", behavior: prefersStill() ? "auto" : "smooth" });
  };

  return (
    <nav className="section-jump" aria-label="기록 안 바로가기">
      <span className="section-jump-name">{props.name}</span>
      {jumps.map((target, order) => (
        <button key={target.section} type="button" aria-current={order === reading ? "true" : undefined} onClick={() => jump(order)}>
          {target.label}
        </button>
      ))}
    </nav>
  );
}
