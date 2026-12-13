import { expect, test, type Page } from "@playwright/test";
import { teamShuffleButton } from "./shuffleButtons";

// 티어 추가·제거(티어 배정 화면 "티어 수" 구역, 2~8개): 8개까지 늘려 8티어에 사람을 넣고, 맨 아래 티어를 지우면
// 그 사람이 7티어로 옮겨진다. 9칸 버튼 줄이 390px에서 두 줄로 꺾여 넘치지 않는지, 1440px에서 한 줄인지도 본다.

const names = Array.from({ length: 10 }, (_, i) => `계단${String(i + 1).padStart(2, "0")}`);

async function overflowOf(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function changeTiers(page: Page, open: string, confirm: string) {
  await page.getByRole("button", { name: open, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("티어를 8개로 늘려 8티어에 배정하고, 맨 아래 티어를 지우면 그 사람은 7티어로 옮겨진다", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  const login = await page.request.post("/api/auth/fake-login", {
    data: { subject: `e2e-tiercount-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}` },
  });
  expect(login.ok()).toBe(true);
  const group = (await (await page.request.post("/api/groups", { data: { requestId: crypto.randomUUID(), name: "티어 수 모임" } })).json()) as { id: string };
  expect((await page.request.post(`/api/groups/${group.id}/participants`, { data: { requestId: crypto.randomUUID(), names } })).ok()).toBe(true);

  await page.goto("/#/priority");
  await expect(page.getByRole("heading", { name: "티어 배정" })).toBeVisible();
  const counts = page.getByRole("region", { name: "티어 수", exact: true });
  await expect(counts.getByRole("heading")).toHaveText("티어 수 5개");

  for (let next = 6; next <= 8; next++) await changeTiers(page, "티어 추가", `${next}티어 추가`);
  await expect(counts.getByRole("heading")).toHaveText("티어 수 8개");
  await expect(page.getByRole("button", { name: "티어 추가", exact: true })).toBeDisabled();
  await expect(counts.getByText("티어는 8개까지예요.")).toBeVisible();

  const eighth = page.getByRole("button", { name: `${names[0]} 8티어`, exact: true });
  await eighth.click();
  await expect(eighth).toHaveAttribute("aria-pressed", "true");
  // 저장이 끝나기 전 바로 제거 창을 열어도 방금 넣은 사람이 인원에 든다(화면 값 기준, 저장 중엔 버튼이 막힘).
  await page.getByRole("button", { name: `${names[1]} 1티어`, exact: true }).click();
  await expect(page.getByRole("region", { name: "8티어", exact: true }).getByRole("listitem")).toHaveCount(1);

  // 390px: 버튼 9칸이 다섯 칸씩 두 줄, 칸마다 44px 이상, 문서 가로 넘침 없음.
  const buttons = await page.getByRole("group", { name: `${names[2]}의 티어` }).getByRole("button").all();
  expect(buttons).toHaveLength(9);
  const boxes = await Promise.all(buttons.map((b) => b.boundingBox()));
  for (const box of boxes) {
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
  expect(new Set(boxes.map((b) => Math.round(b!.y))).size).toBe(2);
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);

  // 1440px: 한 줄.
  await page.setViewportSize({ width: 1440, height: 900 });
  const wide = await Promise.all(buttons.map((b) => b.boundingBox()));
  expect(new Set(wide.map((b) => Math.round(b!.y))).size).toBe(1);
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });

  // 제거: 확인 창이 옮겨질 인원을 알리고, 적용하면 7티어로.
  await page.getByRole("button", { name: "맨 아래 티어 제거", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("8티어 1명은 7티어로 옮겨져요.");
  await dialog.getByRole("button", { name: "8티어 제거", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(counts.getByRole("heading")).toHaveText("티어 수 7개");
  await expect(page.getByRole("button", { name: `${names[0]} 7티어`, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("region", { name: "8티어", exact: true })).toHaveCount(0);

  // 7티어 모임으로 팀을 짜고 섞어도 준비 화면이 그대로 돈다.
  await page.goto("/#/pick");
  const all = page.getByRole("region", { name: "전체 참가자" });
  for (const name of names) await all.getByRole("button", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "팀 짜기 (10/10)" }).click();
  await expect(page.getByRole("heading", { name: "다음 경기 준비" })).toBeVisible();
  await teamShuffleButton(page).click();
  await expect(page.locator(".toast")).toBeVisible();
  expect(await overflowOf(page)).toBeLessThanOrEqual(0);
});
