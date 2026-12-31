// 이름을 쳐서 찾는 사람 고르기 칸. 기록 화면의 경기 거르기(recordsView.tsx "사람")가 쓴다.
// 참가자가 많은 모임은 고르기 상자(select)를 끝까지 훑어야 해서, 칸을 누르면 전체 목록이 열리고 치는 대로 줄어들게 했다.
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { searchByName } from "../shared/stats";
import { SeatTier, type PlayerTiers } from "./seatTier";
import "./styles/30-person-combobox.css";

/**
 * WAI-ARIA combobox(목록형). 초점은 입력 칸에 두고 위/아래로 줄을 가리키며 Enter로 고르고 Esc로 목록만 닫는다.
 * 고르면 onPick만 부르고 칸을 비운다. 고른 사람을 보여 주는 것은 부르는 쪽(칩)이 맡는다.
 * 주의: 전체를 <label>로 감싸지 않는다. 목록을 누를 때 라벨이 입력 칸에 다시 초점을 줘 고르자마자 목록이 또 열린다.
 */
export function PersonCombobox(props: {
  label: string;
  /** 화면 읽기에서 쓰는 이름. 보이는 라벨("사람")보다 자세히 적는다. */
  name: string;
  placeholder: string;
  /** 고를 수 있는 사람. 검색어가 없을 때는 이 순서 그대로 보인다. */
  people: readonly { id: string; name: string }[];
  tiers: PlayerTiers;
  onPick: (id: string) => void;
}) {
  const id = useId();
  const optionId = (i: number) => `${id}-opt-${i}`;
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const options = !open ? [] : query.trim() === "" ? props.people : searchByName(props.people, query);

  function show() {
    if (open) return;
    setActive(0);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setQuery("");
  }

  function pick(index: number) {
    const person = options[index];
    if (!person) return;
    close();
    props.onPick(person.id);
    // 폰은 화면 키보드가 거른 결과를 가리므로 내린다. 키보드로 쓰는 PC는 이어서 고를 수 있게 초점을 남긴다.
    if (window.matchMedia("(pointer: coarse)").matches) input.current?.blur();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      if (options.length === 0) return;
      const next = (active + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      // 한글 조합을 확정하는 Enter는 고르기로 치지 않는다(championPicker.tsx와 같은 까닭).
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      pick(active);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="person-combo">
      <label htmlFor={id}>{props.label}</label>
      <div className="person-combo-field">
        <input
          ref={input}
          id={id}
          type="text"
          role="combobox"
          aria-label={props.name}
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={options[active] ? optionId(active) : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          placeholder={props.placeholder}
          value={query}
          onFocus={show}
          onClick={show}
          onBlur={close}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
            if (list.current) list.current.scrollTop = 0;
          }}
          onKeyDown={onKeyDown}
        />
        {open && (
          <ul ref={list} id={`${id}-list`} role="listbox" aria-label="찾은 사람" className="person-options">
            {options.length === 0 && <li className="hint person-none">맞는 이름이 없어요. 초성(ㄱㅅ)으로도 찾아요.</li>}
            {options.map((person, i) => (
              <li
                key={person.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                className="person-option"
                // 누르는 동안 입력 칸의 초점이 빠지면(blur) 목록이 먼저 닫혀 고르지 못한다.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
              >
                <span className="name">{person.name}</span> <SeatTier seat={props.tiers?.get(person.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
