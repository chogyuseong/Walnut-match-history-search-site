import { describe, expect, it } from "vitest";
import { normalizePriority, priorityClasses, priorityCounts, shuffleTeamsByPriority } from "../src/shared/priority";
import { createDraft } from "../src/shared/draft";
import { defaultGroupWeights, type Snapshot } from "../src/shared/types";
import { api, requestId, setupGroup, snapshot, type TestGroup } from "./helpers";

// 티어 수를 모임이 정한다(2026-12-13): POST /api/groups/:gid/tiers(groupSettings.ts changeTierCount),
// 티어 저장 범위(participants.ts assertWithinTierCount), 티어 수에 따른 칸·섞기(shared/priority.ts).

async function changeTiers(g: TestGroup, change: unknown, base?: string) {
  const snap = await snapshot(g);
  return api(g.cookie, "POST", `/api/groups/${g.gid}/tiers`, {
    requestId: requestId(),
    baseSettingsVersionId: base ?? snap.group.settingsVersionId,
    change,
  });
}

async function setTier(g: TestGroup, index: number, skillGroup: number | null) {
  return api(g.cookie, "PATCH", `/api/groups/${g.gid}/participants/${g.people[index]!.id}`, { skillGroup });
}

const tierOf = (snap: Snapshot, g: TestGroup, index: number) =>
  snap.participants.find((p) => p.id === g.people[index]!.id)!.skillGroup;

describe("티어 추가·제거 API", () => {
  it("추가하면 맨 아래에 한 칸이 생기고 가중치가 N…1로 다시 매겨진다. 새 티어에 사람을 넣을 수 있다", async () => {
    const g = await setupGroup(3);
    expect((await changeTiers(g, "add")).status).toBe(200);
    const snap = await snapshot(g);
    expect(snap.group.settings.tierCount).toBe(6);
    expect(snap.group.settings.groupWeights).toEqual([6, 5, 4, 3, 2, 1]);
    expect((await setTier(g, 0, 6)).status).toBe(200);
    const over = await setTier(g, 1, 7);
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe("INVALID_FIELD");
  });

  it("제거하면 맨 아래 티어 사람만 바로 위 티어로 옮겨지고(버전 +1), 다른 티어·미지정은 그대로다", async () => {
    const g = await setupGroup(4);
    await changeTiers(g, "add");
    await setTier(g, 0, 6);
    await setTier(g, 1, 6);
    await setTier(g, 2, 2);
    const before = await snapshot(g);
    const versionOf = (snap: Snapshot, i: number) => snap.participants.find((p) => p.id === g.people[i]!.id)!.version;
    expect((await changeTiers(g, "remove")).status).toBe(200);
    const after = await snapshot(g);
    expect(after.group.settings.groupWeights).toEqual([5, 4, 3, 2, 1]);
    expect([0, 1, 2, 3].map((i) => tierOf(after, g, i))).toEqual([5, 5, 2, null]);
    expect(versionOf(after, 0)).toBe(versionOf(before, 0)! + 1);
    expect(versionOf(after, 2)).toBe(versionOf(before, 2));
  });

  it("2개 밑·8개 위로는 갈 수 없고, 거절된 요청은 아무것도 바꾸지 않는다", async () => {
    const g = await setupGroup(1);
    for (let n = 5; n > 2; n--) expect((await changeTiers(g, "remove")).status).toBe(200);
    expect((await snapshot(g)).group.settings.groupWeights).toEqual([2, 1]);
    const low = await changeTiers(g, "remove");
    expect(low.status).toBe(400);
    expect((await snapshot(g)).group.settings.tierCount).toBe(2);
    for (let n = 2; n < 8; n++) expect((await changeTiers(g, "add")).status).toBe(200);
    expect((await snapshot(g)).group.settings.groupWeights).toEqual(defaultGroupWeights(8));
    expect((await changeTiers(g, "add")).status).toBe(400);
  });

  it("그 사이 설정이 바뀌었으면 409, 이상한 change는 400", async () => {
    const g = await setupGroup(1);
    const old = (await snapshot(g)).group.settingsVersionId!;
    await changeTiers(g, "add");
    const stale = await changeTiers(g, "add", old);
    expect(stale.status).toBe(409);
    expect((await snapshot(g)).group.settings.tierCount).toBe(6);
    expect((await changeTiers(g, "double")).status).toBe(400);
  });

  it("일반 설정 저장으로는 티어 수를 바꿀 수 없다(가중치 개수가 다르면 400). 같은 개수의 가중치는 저장된다", async () => {
    const g = await setupGroup(1);
    await changeTiers(g, "add");
    const snap = await snapshot(g);
    const save = (settings: Record<string, unknown>) =>
      api(g.cookie, "PUT", `/api/groups/${g.gid}/settings`, {
        requestId: requestId(),
        baseSettingsVersionId: snap.group.settingsVersionId,
        settings: { ...snap.group.settings, ...settings },
      });
    expect((await save({ groupWeights: [5, 4, 3, 2, 1], tierCount: 5 })).status).toBe(400);
    expect((await save({ groupWeights: [9, 8, 7, 6, 5, 4], tierCount: 6 })).status).toBe(200);
    expect((await snapshot(g)).group.settings.groupWeights).toEqual([9, 8, 7, 6, 5, 4]);
  });

  it("비공개 모임의 조회 응답은 가중치를 0으로 가려도 티어 수만큼 칸을 둔다", async () => {
    const g = await setupGroup(1);
    await changeTiers(g, "remove");
    const snap = await snapshot(g);
    const view = await api<Snapshot>(null, "GET", `/api/view/${snap.group.viewToken}`);
    expect(view.body.group.settings.groupWeights).toEqual([0, 0, 0, 0]);
    expect(view.body.group.settings.tierCount).toBe(4);
  });
});

describe("티어 수에 따른 계산", () => {
  it("칸은 1~N과 미지정. 저장된 티어가 N보다 크면 맨 아래 티어로 읽는다", () => {
    expect(priorityClasses(3)).toEqual([1, 2, 3, null]);
    expect(priorityClasses(8)).toHaveLength(9);
    expect(normalizePriority(7, 5)).toBe(5);
    expect(normalizePriority(2, 5)).toBe(2);
    expect(normalizePriority(0, 5)).toBeNull();
    expect(normalizePriority(undefined, 5)).toBeNull();
  });

  it("3티어 모임의 팀 섞기도 티어마다 두 팀 인원 차가 1 이하이고, 칸은 3티어 + 미지정 넷이다", () => {
    const names = Array.from({ length: 10 }, (_, i) => `사람${i}`);
    let draft = createDraft(
      names.map((name) => ({ key: `n:${name}`, name, participantId: null })),
      { groupId: "g", baseLiveVersion: 0, seed: 7, now: "2026-12-13T00:00:00.000Z" },
    );
    const map = Object.fromEntries(draft.people.map((p, i) => [p.key, i < 3 ? 1 : i < 6 ? 2 : i < 9 ? 3 : null]));
    for (let round = 0; round < 20; round++) {
      const result = shuffleTeamsByPriority(draft, map, defaultGroupWeights(3));
      expect(result.counts.map((c) => c.priority)).toEqual([1, 2, 3, null]);
      for (const c of priorityCounts(result.draft, map, 3)) expect(Math.abs(c.a - c.b)).toBeLessThanOrEqual(1);
      draft = result.draft;
    }
  });
});
