import { expect, test, type Page } from "@playwright/test";
import { groupWithHistory } from "./historyGroup";
import { openMoreShuffle, teamShuffleButton } from "./shuffleButtons";

// 팀 편성 화면의 구조: 누르는 것(두 팀·쉬는 사람)은 섞거나 고를 때 움직이지 않고, 바꾸기 전에 본 %는 바꾼 뒤와 같다.

const RESTING = ["쉼표하나", "쉼표두울"];
const teamBox = (page: Page, side: "블루팀" | "레드팀") => page.getByRole("region", { name: side });
const seats = (page: Page, side: "블루팀" | "레드팀") => teamBox(page, side).getByRole("list").first().getByRole("button");
const rest = (page: Page) => page.getByRole("region", { name: "쉬는 사람" });
const summary = (page: Page) => page.getByRole("region", { name: "두 팀 요약" });

async function bluePercent(page: Page): Promise<number> {
  const label = await summary(page).getByRole("img").getAttribute("aria-label");
  return Number(label!.match(/블루 (\d+)%/)![1]);
}

/** 화면을 맨 위로 올렸을 때의 자리와 열 칸의 높이. */
const topsOf = (page: Page) =>
  page.evaluate(() => {
    // 1200px부터 왼쪽 단은 화면을 따라 내려온다(sticky). 맨 위로 올려 놓고 재야 자리가 바뀐 것과 섞이지 않는다.
    scrollTo(0, 0);
    const top = (selector: string) => Math.round(document.querySelector(selector)!.getBoundingClientRect().top + scrollY);
    const heights = [...document.querySelectorAll(".prep-teams .team li > button")].map((seat) => Math.round(seat.getBoundingClientRect().height));
    const seatHeights = [...new Set(heights)];
    return { boards: top(".prep-teams"), lastSeat: top(".prep-teams .side-red li:last-child"), rest: top(".rest-section"), chip: top(".rest-chip:last-child"), seatHeights };
  });

async function openPrep(page: Page, supportTurns = false) {
  await groupWithHistory(page, { resting: RESTING, supportTurns });
  await page.goto("/#/pick");
  const all = page.getByRole("region", { name: "전체 참가자" });
  for (let i = 1; i <= 10; i++) await all.getByRole("button", { name: new RegExp(`움직${String(i).padStart(2, "0")}`) }).click();
  for (const name of RESTING) await all.getByRole("button", { name: new RegExp(name) }).click();
}

const toPrep = async (page: Page) => {
  await page.getByRole("button", { name: "팀 짜기 (10명 + 대기 2명)" }).click();
  await expect(page.getByRole("heading", { name: "다음 경기 준비" })).toBeVisible();
};

for (const width of [360, 390, 768, 1440]) {
  test(`${width}px: 섞고 고르고 바꿔도 두 팀과 쉬는 사람이 제자리에 있다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await openPrep(page, true);

    // 먼저 고른 열 명은 출전, 나머지는 대기. 한 명을 빼면 대기 1번이 출전으로 올라온다.
    const all = page.getByRole("region", { name: "전체 참가자" });
    await expect(all.getByRole("button", { name: /움직01/ })).toContainText("출전 1");
    await expect(all.getByRole("button", { name: /쉼표하나/ })).toContainText("대기 1");
    await all.getByRole("button", { name: /움직03/ }).click();
    await expect(all.getByRole("button", { name: /쉼표하나/ })).toContainText("출전 10");
    await all.getByRole("button", { name: /쉼표하나/ }).click();
    await all.getByRole("button", { name: /움직03/ }).click();
    await all.getByRole("button", { name: /쉼표하나/ }).click();
    await expect(all.getByRole("button", { name: /쉼표하나/ })).toContainText("대기 2");

    await toPrep(page);
    if (width === 390) {
      // 내리지 않아도 쉬는 사람까지 손이 닿는다.
      const hidden = await page.evaluate(() => {
        const bottom = document.querySelector(".rest-chips")!.getBoundingClientRect().bottom;
        return bottom - document.querySelector(".action-sticky")!.getBoundingClientRect().top;
      });
      expect(hidden, "쉬는 사람이 아래 고정 줄에 가린 높이").toBeLessThanOrEqual(0);
    }
    await openMoreShuffle(page);
    await page.getByText(/^서포터 횟수: /).click();
    await page.getByRole("button", { name: "움직02 서포터 횟수 늘리기" }).click();
    await page.getByRole("button", { name: /^서포터 횟수 저장/ }).click();
    await expect(page.locator(".prep-teams .seat-tags .tag").first()).toBeVisible();
    await seats(page, "블루팀").nth(1).click();
    await page.getByRole("button", { name: "포지션 고정" }).click();
    if (width === 390) {
      // 섞은 직후의 알림이 방금 바뀐 두 팀과 쉬는 사람을 덮지 않는다.
      await page.evaluate(() => scrollTo(0, 0));
      // locator.click()은 고정 줄의 버튼을 누르기 전에 화면을 스스로 내린다. 손가락처럼 보이는 자리를 바로 누른다.
      const button = (await teamShuffleButton(page).boundingBox())!;
      await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
      expect(await page.evaluate(() => scrollY), "섞어도 화면이 내려가지 않는다").toBe(0);
      const toast = (await page.locator(".toast").boundingBox())!;
      expect(toast.y + toast.height).toBeLessThan((await page.locator(".prep-teams").boundingBox())!.y);
    }
    const before = await topsOf(page);
    expect(before.seatHeights, "꼬리표가 있는 칸과 없는 칸의 높이").toHaveLength(1);
    // 서포터 횟수·고정 꼬리표가 붙은 사람이 옮겨 다녀도 줄 높이가 같아야 한다.
    for (let i = 0; i < 6; i++) {
      await teamShuffleButton(page).click();
      expect(await topsOf(page), `섞기 ${i + 1}번째`).toEqual(before);
    }
    await seats(page, "블루팀").first().click();
    expect(await topsOf(page), "한 사람 고름").toEqual(before);
    await seats(page, "레드팀").nth(2).click();
    expect(await topsOf(page), "자리 바꿈").toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
}

test("바꾸기 전에 본 %가 바꾼 뒤 예상 승률과 같다: 상대 팀, 쉬는 사람", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPrep(page);
  await toPrep(page);

  await seats(page, "블루팀").first().click();
  // 같은 팀끼리는 라인만 바뀌어 적을 숫자가 없다.
  await expect(seats(page, "블루팀").nth(1).locator(".swap-odds")).toHaveCount(0);
  await expect(seats(page, "레드팀").locator(".swap-odds")).toHaveCount(5);
  const promised = parseInt((await seats(page, "레드팀").nth(3).locator(".swap-odds").innerText()).replace(/\D/g, ""));
  await seats(page, "레드팀").nth(3).click();
  expect(await bluePercent(page)).toBe(promised);
  await expect(page.locator(".swap-odds")).toHaveCount(0);

  await seats(page, "레드팀").first().click();
  const fromBench = parseInt((await rest(page).locator(".swap-odds").first().innerText()).replace(/\D/g, ""));
  await rest(page).getByRole("button").first().click();
  expect(await bluePercent(page)).toBe(fromBench);
});

test("한쪽으로 쏠린 편성에는 두 사람만 바꾸는 길을 권하고, 누르면 그대로 된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPrep(page);
  await toPrep(page);
  // 늘 이긴 다섯 명(움직01~05)을 블루로 모은다. 처음 편성은 이긴 사람이 셋 대 둘이라 두세 번이면 끝난다.
  const winner = /움직0[1-5]/;
  while ((await seats(page, "레드팀").filter({ hasText: winner }).count()) > 0) {
    await seats(page, "레드팀").filter({ hasText: winner }).first().click();
    await seats(page, "블루팀").filter({ hasNotText: winner }).first().click();
  }
  const before = await bluePercent(page);
  expect(Math.abs(before - 50)).toBeGreaterThan(5);

  const swap = summary(page).getByRole("button", { name: /바꾸기$/ });
  const promise = await summary(page).locator(".swap-row").innerText();
  const after = Number(promise.match(/→ (\d+)%/)![1]);
  await swap.click();
  expect(await bluePercent(page)).toBe(after);
  expect(Math.abs(after - 50)).toBeLessThan(Math.abs(before - 50));
  await page.getByRole("button", { name: /^직전 편성으로/ }).click();
  expect(await bluePercent(page)).toBe(before);
});

test("섞기 더 보기: 펼쳐 둔 채 티어 배정에 다녀와도 그대로 펼쳐져 있다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPrep(page);
  await toPrep(page);
  const sideSwap = page.getByRole("button", { name: "진영 바꾸기" });
  await expect(sideSwap).toBeHidden();
  await openMoreShuffle(page);
  await expect(sideSwap).toBeVisible();
  await page.getByRole("button", { name: "티어 배정", exact: true }).click();
  await page.getByRole("button", { name: "← 다음 경기 준비" }).click();
  await expect(sideSwap).toBeVisible();
});
