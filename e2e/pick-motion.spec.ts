import { expect, test, type Page } from "@playwright/test";
import { groupWithHistory } from "./historyGroup";

// 참가자 고르기: 이름 옆 내전 티어와 "배치", 고를 때의 효과. 효과가 화면을 밀거나 다음 누름을 막지 않고, 끝나면 흔적이 없어야 한다.

// 기본 설정(playwright.config.ts)은 움직임을 꺼 두므로 이 파일에서는 켠다. 끈 모습은 맨 아래 테스트가 본다.
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "no-preference" }));

const NEWCOMER = "새로온이";
const row = (page: Page, name: string) => page.getByRole("region", { name: "전체 참가자" }).locator("[data-pick]").filter({ hasText: name });
const nameOf = (i: number) => `움직${String(i).padStart(2, "0")}`;
const LONGEST_MS = 600;

async function openPick(page: Page) {
  await groupWithHistory(page, { resting: [NEWCOMER] });
  await page.goto("/#/pick");
  await expect(row(page, nameOf(1))).toBeVisible();
}

/** 지금 도는 움직임(끝없이 도는 것은 Infinity). 스크롤에 묶인 줄은 시간이 없어 뺀다. */
const longestMotion = (page: Page) =>
  page.evaluate(() => {
    const running = document.getAnimations().filter((a) => a.timeline instanceof DocumentTimeline);
    return Math.max(0, ...running.map((a) => Number(a.effect!.getComputedTiming().endTime)));
  });

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 티어와 "배치"가 보이고, 골라도 줄 높이와 폭이 그대로다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openPick(page);
    await expect(row(page, nameOf(1)).locator(".tier-emblem")).toBeVisible();
    await expect(row(page, nameOf(1)).locator(".seat-tier")).toHaveText(/^(브론즈|실버|골드|플래티넘|다이아몬드) (IV|III|II|I)$/);
    await expect(row(page, NEWCOMER).locator(".player-mark")).toHaveAttribute("data-letter", "배치");
    // 보이는 크기(boundingBox)가 아니라 자리의 높이를 잰다. 줄은 화면 아래 끝에서 들어오는 동안 0.92배로 작게 보인다.
    const heightOf = (name: string) => row(page, name).evaluate((el: HTMLElement) => el.offsetHeight);
    const before = await heightOf(nameOf(3));
    // 창 밖의 줄은 튀기지 않는다. 폰에서는 세 번째 줄이 화면 아래에 있다.
    await row(page, nameOf(3)).scrollIntoViewIfNeeded();
    // 조각은 0.4초 만에 사라지므로 누른 그 자리에서 바로 센다.
    const sparks = await row(page, nameOf(3)).evaluate(async (el: HTMLElement) => {
      el.click();
      await new Promise(requestAnimationFrame);
      return document.querySelectorAll(".pick-spark").length;
    });
    expect(sparks).toBeGreaterThan(0);
    expect(await longestMotion(page)).toBeLessThanOrEqual(LONGEST_MS);
    await expect(row(page, nameOf(3))).toContainText("출전 1");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await expect(page.locator(".pick-sparks")).toHaveCount(0);
    expect(await heightOf(nameOf(3))).toBe(before);
    for (const name of [nameOf(3), NEWCOMER]) {
      expect(await row(page, name).locator(".name").evaluate((el) => el.scrollWidth - el.clientWidth), "이름이 잘린 폭").toBeLessThanOrEqual(0);
    }
  });
}

test("쉬지 않고 열 명을 눌러도 모두 골라지고, 열 명째에 팀 짜기가 열린다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await openPick(page);
  // 손으로 누르듯 움직임이 끝나기를 기다리지 않고 바로 다음 사람을 누른다.
  await page.evaluate(async (names) => {
    const rows = [...document.querySelectorAll<HTMLElement>("[data-pick]")];
    for (const name of names) {
      rows.find((r) => r.textContent!.includes(name))!.click();
      await new Promise(requestAnimationFrame);
    }
  }, Array.from({ length: 9 }, (_, i) => nameOf(i + 1)));
  await expect(page.getByRole("button", { name: "팀 짜기 (9/10)" })).toBeDisabled();
  await row(page, nameOf(10)).click();
  await expect(page.getByRole("button", { name: "팀 짜기 (10/10)" })).toBeEnabled();
  expect(await longestMotion(page)).toBeLessThanOrEqual(LONGEST_MS);

  // 첫 사람을 빼면 뒷사람의 순번이 당겨진다.
  await row(page, nameOf(1)).click();
  await expect(row(page, nameOf(2))).toContainText("출전 1");
  await expect(row(page, nameOf(1)).locator(".pick-turn")).toHaveCount(0);
  await expect(page.locator(".pick-sparks")).toHaveCount(0);

  // 다시 열면 이미 고른 사람은 조용히 골라져 있다.
  await page.reload();
  await expect(row(page, nameOf(2))).toContainText("출전 1");
  await expect(page.locator(".pick-sparks")).toHaveCount(0);
});

test("동작 줄이기: 조각도 움직임도 없이 바로 골라진다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await openPick(page);
  await row(page, nameOf(1)).click();
  await expect(row(page, nameOf(1))).toContainText("출전 1");
  await expect(page.locator(".pick-sparks")).toHaveCount(0);
});
