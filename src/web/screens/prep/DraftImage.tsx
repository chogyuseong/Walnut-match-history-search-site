import type { Draft } from "../../../shared/draft";
import type { Snapshot } from "../../../shared/types";
import { standingsOf } from "../../format";
import { drawDraftImage, fileDate, ShareImageDialog, type DraftMark } from "../../shareImage";
import type { SeatRating } from "../../seatTier";

/** 초안의 사람마다 내전 티어(두 팀 칸과 같은 값)와 누적 칭호를 묶는다. */
function marksOf(draft: Draft, snapshot: Snapshot, tiers: ReadonlyMap<string, SeatRating>): ReadonlyMap<string, DraftMark> {
  const standings = standingsOf(snapshot);
  return new Map(
    draft.people.flatMap((person) => {
      const seat = tiers.get(person.key);
      if (!seat) return [];
      const standing = person.participantId ? standings.get(person.participantId) : undefined;
      return [[person.key, { ...seat, title: standing?.title ?? null, grade: standing?.grade ?? null }]];
    }),
  );
}

/** 편성 이미지 창: 블루팀·레드팀 명단 PNG(공유·내려받기). 내전 티어와 칭호는 넣고, 운영자가 정한 티어·서포터 횟수 같은 비공개 정보는 넣지 않는다. */
export function DraftImageDialog(props: {
  draft: Draft;
  snapshot: Snapshot | null;
  tiers: ReadonlyMap<string, SeatRating> | null;
  onClose: () => void;
}) {
  const { draft, snapshot, tiers } = props;
  const timezone = snapshot?.group.timezone ?? "Asia/Seoul";
  return (
    <ShareImageDialog
      title="편성 이미지"
      fileName={`편성-${fileDate(new Date().toISOString(), timezone)}.png`}
      make={() => drawDraftImage(draft, snapshot?.group.name ?? "내전", timezone, snapshot && tiers && marksOf(draft, snapshot, tiers))}
      onClose={props.onClose}
    />
  );
}
