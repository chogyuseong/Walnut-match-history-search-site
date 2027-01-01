import { expect, test } from "@playwright/test";

// 기록 화면의 "사람" 칸: 치는 대로 줄어드는 목록에서 고른다. 예시 모임(#/demo)으로 본다.

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 이름·초성으로 찾아 고르고, 키보드로도 고른다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/#/demo/records?scope=all");
    const box = page.getByRole("combobox", { name: "거를 사람 추가" });
    const list = page.getByRole("listbox", { name: "찾은 사람" });
    const options = list.getByRole("option");
    const cards = page.getByRole("region", { name: "경기 목록" });
    await expect(list).toHaveCount(0);
    expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // 누르기만 해도 전체가 열리고, 아래 내용은 밀리지 않는다.
    const top = (await cards.boundingBox())!.y;
    await box.click();
    expect(await options.count()).toBeGreaterThan(10);
    expect((await cards.boundingBox())!.y).toBe(top);
    const area = (await list.boundingBox())!;
    expect(area.x).toBeGreaterThanOrEqual(0);
    expect(area.x + area.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    // 목록이 뒤 내용에 덮이지 않는다: 보이는 끝 줄 자리를 눌렀을 때 목록이 맞는다.
    expect(
      await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest(".person-options")), [area.x + 20, area.y + area.height - 12]),
    ).toBe(true);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/combo-${width}.png` });

    // 초성으로 찾는다. 이름 옆에 지금 내전 티어가 있다.
    await box.fill("ㄱㄹㅃ");
    await expect(options).toHaveCount(1);
    await expect(options).toHaveText(/^구름빵 (브론즈|실버|골드|플래티넘|다이아) (IV|III|II|I)$/);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/combo-found-${width}.png` });
    await options.click();
    await expect(cards.getByRole("button", { name: "구름빵 조건 빼기" })).toBeVisible();
    await expect(list).toHaveCount(0);
    await expect(box).toHaveValue("");

    // 두 번째 사람은 키보드로. 이미 고른 사람은 목록에 없다.
    await box.fill("구름빵");
    await expect(list).toContainText("맞는 이름이 없어요");
    await box.press("Escape");
    await expect(list).toHaveCount(0);
    await box.press("ArrowDown");
    await box.press("ArrowDown");
    const second = (await list.locator('[aria-selected="true"] .name').innerText()).trim();
    await box.press("Enter");
    await expect(cards.getByRole("button", { name: `${second} 조건 빼기` })).toBeVisible();
    await expect(cards.getByRole("status")).toContainText(`구름빵·${second} 모두 참가`);
  });
}

// 한 단 화면은 경기 목록이 플레이어 랭킹 아래에 있다. 거른 뒤에도 그 자리면 첫 화면에 전체 랭킹만 보여
// 거르기가 안 먹은 것처럼 보인다.
for (const width of [375, 390, 500, 768, 1199, 1200]) {
  test(`${width}px: 사람으로 거르면 경기 목록이 랭킹보다 먼저 보이고, 지우면 원래 순서로 돌아간다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/#/demo/records?scope=all");
    const cards = page.getByRole("region", { name: "경기 목록" });
    const ranking = page.getByRole("region", { name: "플레이어 랭킹" });
    const top = async (area: typeof cards) => (await area.boundingBox())!.y;
    const twoColumns = width >= 1200;
    const expectRankingFirst = async () => {
      if (twoColumns) expect(await top(cards)).toBe(await top(ranking));
      else expect(await top(ranking)).toBeLessThan(await top(cards));
    };
    await expect(cards).toBeVisible();
    await expectRankingFirst();

    const box = page.getByRole("combobox", { name: "거를 사람 추가" });
    await box.fill("밤송이");
    await page.getByRole("listbox", { name: "찾은 사람" }).getByRole("option").click();
    const picked = cards.getByRole("button", { name: "밤송이 조건 빼기" });
    await expect(picked).toBeInViewport();
    await expect(cards.getByRole("status")).toBeInViewport();
    // 고른 직후 화면이 다른 곳으로 튀지 않는다: 방금 누른 칸이 그대로 보인다.
    await expect(box).toBeInViewport();
    if (twoColumns) expect(await top(cards)).toBe(await top(ranking));
    else expect(await top(cards)).toBeLessThan(await top(ranking));

    // 목록을 조금 내려 본 상태에서 지워도, 맨 아래로 내려간 목록을 따라 화면이 끌려가지 않는다.
    await page.evaluate(() => window.scrollTo(0, 200));
    await cards.getByRole("button", { name: "조건 지우기" }).click();
    await expect(picked).toHaveCount(0);
    await expectRankingFirst();
    expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(200);
  });
}
