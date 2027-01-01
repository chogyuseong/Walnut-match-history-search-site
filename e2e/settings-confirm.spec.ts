import { expect, test, type Page } from "@playwright/test";

// 모임 탭에서 모두의 화면을 바꾸는 두 버튼(시즌 지우기, 칭호 쓰지 않기)은 확인받은 뒤에만 저장된다.

async function openGroup(page: Page, name: string): Promise<string> {
  const login = await page.request.post("/api/auth/fake-login", { data: { subject: `e2e-confirm-${crypto.randomUUID().slice(0, 8)}` } });
  expect(login.ok()).toBe(true);
  const group = await (await page.request.post("/api/groups", { data: { requestId: crypto.randomUUID(), name } })).json();
  return group.id;
}

const snapshotOf = async (page: Page, groupId: string) => (await page.request.get(`/api/groups/${groupId}/snapshot`)).json();

for (const width of [375, 1366]) {
  test(`${width}px 시즌 지우기와 칭호 쓰지 않기는 확인을 거친다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const groupId = await openGroup(page, "확인 창 모임");
    const made = await page.request.post(`/api/groups/${groupId}/seasons`, {
      data: { requestId: crypto.randomUUID(), name: "봄 시즌", startsOn: "2026-03-01", endsOn: "2026-05-31" },
    });
    expect(made.ok()).toBe(true);
    await page.goto("/#/group");

    const seasons = page.getByRole("region", { name: "시즌", exact: true });
    const seasonAsk = page.getByRole("dialog", { name: "시즌 지우기" });
    await seasons.getByRole("button", { name: "지우기", exact: true }).click();
    await expect(seasonAsk).toContainText("'봄 시즌' 시즌을 지워요. 경기 기록은 그대로지만");
    for (const button of await seasonAsk.locator(".button-row button").all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/season-ask-${width}.png` });
    await seasonAsk.getByRole("button", { name: "취소" }).click();
    expect((await snapshotOf(page, groupId)).seasons).toHaveLength(1);
    await seasons.getByRole("button", { name: "지우기", exact: true }).click();
    await seasonAsk.getByRole("button", { name: "시즌 지우기" }).click();
    await expect(seasonAsk).toHaveCount(0);
    await expect(seasons.getByText("봄 시즌")).toHaveCount(0);

    const titles = page.getByRole("region", { name: "칭호", exact: true });
    const titleAsk = page.getByRole("dialog", { name: "칭호 쓰지 않기" });
    await titles.getByRole("button", { name: "칭호 쓰지 않기" }).click();
    await expect(titleAsk).toContainText("모든 사람의 칭호가 모든 화면에서 사라져요. '칭호 바꾸기'에서 저장하면 다시 쓸 수 있어요.");
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/title-ask-${width}.png` });
    await titleAsk.getByRole("button", { name: "취소" }).click();
    expect((await snapshotOf(page, groupId)).group.settings.titleBands).toBeUndefined();

    // 직접 정한 칭호가 있으면 그것도 지워진다고 알린다.
    await titles.getByRole("button", { name: "칭호 바꾸기" }).click();
    await page.getByRole("dialog", { name: "칭호 바꾸기" }).getByRole("button", { name: "저장" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await titles.getByRole("button", { name: "칭호 쓰지 않기" }).click();
    await expect(titleAsk).toContainText("직접 정한 이름과 구간도 지워져서");
    await titleAsk.getByRole("button", { name: "칭호 쓰지 않기" }).click();
    await expect(titleAsk).toHaveCount(0);
    await expect(titles).toContainText("칭호를 쓰지 않아요.");
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
  });
}
