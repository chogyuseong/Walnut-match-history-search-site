import { useState } from "react";
import { ErrorNote } from "./ui";
import { go, useAppValue } from "./useApp";

/**
 * 모임이 아직 없는 계정에게 모임을 먼저 만들고 그 화면으로 가게 하는 버튼.
 * 나중에 받는 화면들(가져오기·지난 경기 입력·모임)만 쓰므로 첫 화면이 받는 account.tsx에 두지 않는다.
 * 경기를 한 번도 하지 않고 지난 기록부터 넣고 싶은 사람을 위한 길이다. 모임 만들기는 app.ensureGroup을 쓴다.
 */
export function CreateGroupButton(props: { label: string; to: string; primary?: boolean }) {
  const app = useAppValue();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <>
      <button
        type="button"
        className={props.primary ? "primary" : "secondary"}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          void app
            .ensureGroup()
            .then(() => {
              app.setNotice("모임을 만들었어요. 모임 이름은 모임 탭에서 바꿀 수 있어요.");
              go(props.to);
            })
            .catch(setError)
            .finally(() => setBusy(false));
        }}
      >
        {busy ? "모임 만드는 중…" : props.label}
      </button>
      <ErrorNote error={error} />
    </>
  );
}
