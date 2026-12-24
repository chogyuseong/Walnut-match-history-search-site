// 움직임을 붙이는 작은 부품(요약 화면·첫 화면). 모양과 시간은 styles/17-motion.css가 정하고 여기서는 값만 넘긴다.
import type { CSSProperties } from "react";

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
