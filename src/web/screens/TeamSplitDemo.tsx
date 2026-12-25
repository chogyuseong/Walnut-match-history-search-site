import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { POSITIONS } from "../../shared/types";
import { prefersStill } from "../motionParts";
import { PlayerMark } from "../playerMark";
import { PosLabel } from "../roleIcon";
import "../styles/18-team-split.css";

// 첫 방문 소개(Intro.tsx)의 "팀 짜기" 시연. 가운데 모여 있던 열 명이 두 팀 자리로 흩어지고, [다시 섞기]를 누르면 서로 자리를
// 바꾼다. 실제 추천 계산이 아니라 미리 정한 편성 셋을 돌려 보여 주는 그림이라 티어나 점수는 적지 않는다.

/** 실제 참가자와 겹치지 않게 지은 예시 이름. */
const PEOPLE = ["밤송이", "솔방울", "보름달", "바람개비", "구름빵", "주전자", "새벽별", "징검다리", "도토리", "모래성"];
/**
 * 자리(블루 탑~서폿, 이어서 레드 탑~서폿)에 앉을 사람 번호. 어느 편성에서 다음 편성으로 넘어가도 제자리에 남는 사람이 없게
 * 골랐다. 고칠 때도 이 조건을 지키지 않으면 몇 명만 움직여 고장처럼 보인다.
 */
const LINEUPS = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [7, 5, 8, 0, 6, 3, 9, 4, 2, 1],
  [2, 9, 5, 6, 1, 8, 0, 3, 7, 4],
];
const TEAMS = [
  { side: "blue", title: "● 블루팀" },
  { side: "red", title: "■ 레드팀" },
] as const;

/** 한 사람이 움직이는 시간과 다음 사람이 출발하는 간격(ms). 마지막 사람까지 600ms 안에 앉는다(CLAUDE.md 6절). */
const MOVE_MS = 420;
const NEXT_MS = 20;

/** 이름표를 저마다의 출발점에서 지금 자리로 옮긴다. startOf가 null이면 그 이름표는 그대로 둔다. */
function moveToSeats(names: NodeListOf<HTMLElement>, startOf: (name: HTMLElement) => DOMRect | null, fadeIn: boolean) {
  names.forEach((name, order) => {
    const start = startOf(name);
    if (!start) return;
    const seat = name.getBoundingClientRect();
    const from = {
      transform: `translate(${start.left - seat.left}px, ${start.top - seat.top}px)`,
      opacity: fadeIn ? 0 : 1,
    };
    name.animate([from, { transform: "none", opacity: 1 }], {
      duration: MOVE_MS,
      delay: order * NEXT_MS,
      easing: "cubic-bezier(0.2, 0, 0, 1)",
      fill: "backwards",
    });
  });
}

export function TeamSplitDemo() {
  const boards = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  /** 섞기를 누른 순간 각자 있던 자리(움직이는 중이면 그 위치). 새 자리로 그린 직후 여기서 출발시킨다. */
  const leaving = useRef<Map<string, DOMRect> | null>(null);
  const names = () => boards.current!.querySelectorAll<HTMLElement>("[data-person]");

  // 화면에 들어왔을 때 처음 한 번. 휴대폰에서는 시연이 접힌 아래에 있어, 바로 돌리면 내려왔을 때 이미 끝나 있다.
  useEffect(() => {
    if (prefersStill()) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watcher.disconnect();
        const box = boards.current!.getBoundingClientRect();
        moveToSeats(
          names(),
          (name) => {
            const { width, height } = name.getBoundingClientRect();
            return new DOMRect(box.left + (box.width - width) / 2, box.top + (box.height - height) / 2, width, height);
          },
          true,
        );
      },
      { threshold: 0.3 },
    );
    watcher.observe(boards.current!);
    return () => watcher.disconnect();
  }, []);

  useLayoutEffect(() => {
    const from = leaving.current;
    leaving.current = null;
    if (!from) return;
    // 앞 움직임이 남아 있으면 새 자리를 잘못 재므로 먼저 멈춘다. 출발점은 멈추기 전에 재 두어 이어서 움직인다.
    for (const name of names()) for (const running of name.getAnimations()) running.cancel();
    moveToSeats(names(), (name) => from.get(name.dataset.person!) ?? null, false);
  }, [round]);

  const shuffle = () => {
    if (!prefersStill()) {
      leaving.current = new Map([...names()].map((name) => [name.dataset.person!, name.getBoundingClientRect()]));
    }
    setRound((r) => r + 1);
  };

  const lineup = LINEUPS[round % LINEUPS.length]!;
  return (
    <div className="team-split">
      <div
        ref={boards}
        className="ts-boards"
        role="img"
        aria-label="예시: 열 명이 블루팀과 레드팀으로 나뉘어 탑부터 서폿까지 한 자리씩 맡은 모습"
      >
        {TEAMS.map(({ side, title }, team) => (
          <div key={side} className={`ts-team ts-${side}`}>
            <span className="ts-title">{title}</span>
            {POSITIONS.map((position, lane) => {
              const person = lineup[team * POSITIONS.length + lane]!;
              return (
                <span key={position} className="ts-seat">
                  <PosLabel position={position} />
                  <span className="ts-name" data-person={person}>
                    <PlayerMark name={PEOPLE[person]!} size="small" />
                    {PEOPLE[person]}
                  </span>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <div className="ts-foot">
        <button type="button" className="secondary" onClick={shuffle}>
          다시 섞기
        </button>
        <span>가짜 이름으로 만든 예시예요</span>
      </div>
    </div>
  );
}
