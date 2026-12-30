import { expect, test, type Page } from "@playwright/test";
import { groupWithHistory } from "./historyGroup";
import { teamShuffleButton } from "./shuffleButtons";

// 팀 짜기에서 이름 옆에 붙는 내전 티어: 랭킹 화면과 같은 티어인지, 섞을 때 휘장이 다시 조립되지 않는지, 폰에서 칸이 커지지 않는지.

const RESTING = "쉼표하나";
const TIER = /(브론즈|실버|골드|플래티넘|다이아) (IV|III|II|I)$/;
const seats = (page: Page) => page.locator(".prep-teams .team li");
const seatOf = (page: Page, name: string) => seats(page).filter({ hasText: name });

async function openPrep(page: Page) {
  await groupWithHistory(page, { resting: [RESTING] });
  await page.goto("/#/pick");
  const all = page.getByRole("region", { name: "전체 참가자" });
  for (let i = 1; i <= 10; i++) await all.getByRole("button", { name: new RegExp(`움직${String(i).padStart(2, "0")}`) }).click();
  await all.getByRole("button", { name: new RegExp(RESTING) }).click();
  await page.getByRole("button", { name: "팀 짜기 (10명 + 대기 1명)" }).click();
  await expect(page.getByRole("heading", { name: "다음 경기 준비" })).toBeVisible();
}

/** 휘장 부품 가운데 지금 움직이는 것의 수. */
const assembling = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll(".prep-teams .tier-emblem path")].filter((part) => part.getAnimations().length > 0).length);

test("PC: 휘장과 티어 글자가 랭킹 화면과 같고, 처음 한 번만 조립된다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPrep(page);
  await expect(page.locator(".prep-teams .tier-emblem")).toHaveCount(10);
  await expect(page.locator(".prep-teams .tier-emblem").first()).toHaveAttribute("data-seen", "done");
  await expect(page.locator(".prep-teams .player-mark")).toHaveCount(0);

  const shown = new Map<string, string>();
  for (const seat of await seats(page).all()) {
    const tier = await seat.locator(".seat-tier").innerText();
    expect(tier).toMatch(TIER);
    shown.set(await seat.locator(".name").innerText(), tier);
  }

  // 섞으면 휘장은 사람과 함께 옮겨 갈 뿐이다. 티어도 그 사람을 따라간다.
  for (let i = 0; i < 4; i++) {
    await teamShuffleButton(page).click();
    expect(await assembling(page), `섞기 ${i + 1}번째에 움직이는 휘장 부품`).toBe(0);
  }
  for (const [name, tier] of shown) await expect(seatOf(page, name).locator(".seat-tier")).toHaveText(tier);

  // 경기를 뛰지 않은 사람이 들어오면 휘장 대신 "배치" 네모다. 이름 첫 글자만 있던 자리다.
  const rest = page.getByRole("region", { name: "쉬는 사람" });
  await expect(rest.locator(".seat-tier")).toHaveText("배치 중");
  await seats(page).first().getByRole("button").click();
  await rest.getByRole("button", { name: new RegExp(RESTING) }).first().click();
  await expect(seatOf(page, RESTING).locator(".seat-tier")).toHaveText("배치 중");
  await expect(seatOf(page, RESTING).locator(".player-mark.placing")).toHaveAttribute("data-letter", "배치");
  await expect(rest.locator(".seat-tier")).toHaveText(TIER);

  await page.goto("/#/ranking");
  for (const name of ["움직01", "움직10"]) {
    await expect(page.locator(".mmr-list [data-slide]").filter({ hasText: name }).locator(".mmr-tier")).toContainText(shown.get(name)!);
  }
});

for (const width of [360, 390]) {
  test(`${width}px: 휘장 없이 티어 글자만 아랫줄에 있고 칸은 48px 그대로다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openPrep(page);
    await expect(page.locator(".prep-teams .tier-emblem").first()).toBeHidden();
    for (const seat of await seats(page).all()) {
      await expect(seat.locator(".seat-tier")).toBeVisible();
      expect((await seat.boundingBox())!.height).toBe(48);
      const clipped = await seat.locator(".name").evaluate((name) => name.scrollWidth - name.clientWidth);
      expect(clipped, "이름이 잘린 폭").toBeLessThanOrEqual(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

test("동작 줄이기: 휘장이 바로 다 그려져 있다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPrep(page);
  await expect(page.locator(".prep-teams .tier-emblem")).toHaveCount(10);
  expect(await assembling(page)).toBe(0);
});
