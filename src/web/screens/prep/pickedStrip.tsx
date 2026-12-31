// 참가자 고르기(screens/Pick.tsx)에서 따라오는 머리 아래에 붙는 고른 사람 이름. 전체 목록이 길어 아래에서 고르는 동안
// 위의 "선택됨" 목록이 화면 밖에 있으면 누구를 골랐는지 볼 수 없었다. 모양은 styles/28-pick-roster.css.
import { useEffect, useState, type RefObject } from "react";
import { TEAM_SIZE_TOTAL } from "../../../shared/prepTools";
import type { DraftPerson } from "../../../shared/draft";

/**
 * list("선택됨" 구역)가 머리 뒤로 다 지나갔을 때만 그린다. 둘이 함께 보이면 같은 이름이 두 번 나온다.
 * 같은 이름을 "선택됨" 구역이 버튼으로 읽어 주므로 화면 읽기에서는 숨긴다.
 */
export function PickedStrip(props: { people: readonly DraftPerson[]; list: RefObject<HTMLElement | null> }) {
  const { people, list } = props;
  const [passed, setPassed] = useState(false);

  // IntersectionObserver는 한 번에 멀리 내리면(End 키) 구역을 건너뛰어 알려 주지 않으므로 스크롤마다 잰다.
  // useLayoutEffect로 바꾸면 안 된다: 이 줄이 구역보다 앞에 있어 그때는 list가 아직 비어 있다.
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const section = list.current!;
      const head = section.closest(".screen")!.querySelector(".sticky-head")!;
      setPassed(section.getBoundingClientRect().bottom <= head.getBoundingClientRect().bottom);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(measure);
    };
    measure();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [list, people]);

  if (!passed || people.length === 0) return null;
  return (
    <div className="picked-strip" aria-hidden="true">
      {people.map((person, i) => (
        <span key={person.key} data-chip={person.key} className={i < TEAM_SIZE_TOTAL ? "picked-name" : "picked-name waits"}>
          {i === TEAM_SIZE_TOTAL && "대기 "}
          {person.name}
        </span>
      ))}
    </div>
  );
}
