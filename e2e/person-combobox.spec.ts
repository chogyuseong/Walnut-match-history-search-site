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
