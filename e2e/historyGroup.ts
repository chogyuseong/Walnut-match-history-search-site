import { expect, type APIRequestContext, type Page } from "@playwright/test";

// 기록이 쌓인 모임을 만드는 도구. 예상 승률·MMR이 있어야 보이는 화면의 테스트가 함께 쓴다(motion·prep-structure).

export async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data });
  expect(response.ok(), `${path} → ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
}

/**
 * 앞 다섯 명이 늘 이긴 12경기를 넣은 모임. 배치가 끝나 예상 승률 막대가 나오고, 나누기를 바꾸면 승률도 바뀐다.
 * 같은 명단을 되풀이해 넣으려고 경기를 넣는 동안 서포터 순환을 끈다. supportTurns면 다 넣은 뒤 다시 켠다. resting은 경기를 뛰지 않은 참가자(쉬는 사람으로 쓴다).
 */
export async function groupWithHistory(page: Page, options: { resting?: readonly string[]; supportTurns?: boolean } = {}): Promise<string> {
  await post(page.request, "/api/auth/fake-login", { subject: `e2e-motion-${crypto.randomUUID()}` });
  const { id } = await post(page.request, "/api/groups", { requestId: crypto.randomUUID(), name: "움직임 모임" });
  const names = Array.from({ length: 10 }, (_, i) => `움직${String(i + 1).padStart(2, "0")}`);
  const { participants } = await post(page.request, `/api/groups/${id}/participants`, { requestId: crypto.randomUUID(), names: [...names, ...(options.resting ?? [])] });
  const setSupportTurns = async (rotationEnabled: boolean) => {
    const { group } = await (await page.request.get(`/api/groups/${id}/snapshot`)).json();
    const saved = await page.request.put(`/api/groups/${id}/settings`, {
      data: { requestId: crypto.randomUUID(), baseSettingsVersionId: group.settingsVersionId, settings: { ...group.settings, rotationEnabled } },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
  };
  await setSupportTurns(false);
  const lanes = ["top", "jungle", "mid", "adc", "support"];
  for (let game = 0; game < 12; game++) {
    const snapshot = await (await page.request.get(`/api/groups/${id}/snapshot`)).json();
    const { match } = await post(page.request, `/api/groups/${id}/matches/start`, {
      requestId: crypto.randomUUID(),
      baseLiveVersion: snapshot.group.liveVersion,
      roster: participants.slice(0, 10).map((p: { id: string }, i: number) => ({ participantId: p.id, team: i < 5 ? "A" : "B", position: lanes[i % 5] })),
      teamASide: "blue",
    });
    await post(page.request, `/api/groups/${id}/matches/${match.id}/result`, { requestId: crypto.randomUUID(), baseMatchVersion: match.version, winnerTeam: "A", winnerSide: "blue" });
  }
  if (options.supportTurns) await setSupportTurns(true);
  return id;
}
