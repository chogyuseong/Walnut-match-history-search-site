// 선수 문양: 이름 첫 글자를 넣은 둥근 네모. 요약·랭킹·기록·검색·개인 기록·팀 짜기에서 이름 앞에 붙어 같은 사람을 빨리 찾게 한다.
import "./styles/22-player-mark.css";

/** 문양 색의 수. 22-player-mark.css의 .player-mark[data-hue]와 개수가 같아야 한다. */
const HUES = 6;

/**
 * 이름으로 색을 정한다. 저장하는 값이 없어 화면·모임·기기가 달라도 같은 이름은 늘 같은 색이다.
 * 이름을 바꾸면 색도 바뀐다. 계산을 고치면 모든 사람의 색이 한꺼번에 바뀌니 건드리지 않는다.
 */
function hueOf(name: string): number {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973;
  return sum % HUES;
}

/**
 * 글자는 CSS(::before)가 그린다. 요소 안에 넣으면 "밤밤송이"처럼 이름 앞에 붙어 복사·검색·화면 읽기에 섞인다.
 * 색은 뜻이 없는 장식이고 이름이 늘 옆에 있어야 한다.
 */
export function PlayerMark(props: { name: string; size?: "small" | "large" }) {
  const letter = [...props.name.trim()][0] ?? "?";
  return (
    <span
      className={props.size ? `player-mark ${props.size}` : "player-mark"}
      data-hue={hueOf(props.name)}
      data-letter={letter.toUpperCase()}
      aria-hidden="true"
    />
  );
}
