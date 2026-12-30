import { expect, test, type Page } from "@playwright/test";
import { groupWithHistory } from "./historyGroup";

// 팀 발표: 탑부터 한 라인씩 공개하고, 공개 전 이름은 문서에 없다. 마지막 장면에서 시작하거나 닫는다.

const LANES = ["탑", "정글", "미드", "원딜", "서폿"];
const stage = (page: Page) => page.getByRole("dialog", { name: "팀 발표" });
const namesOf = (page: Page, side: "블루팀" | "레드팀") =>
  page.locator(".prep-teams").getByRole("region", { name: side }).locator("li .name").allInnerTexts();

async function openReveal(page: Page) {
  await groupWithHistory(page);
  await page.goto("/#/pick");
  const all = page.getByRole("region", { name: "전체 참가자" });
  for (let i = 1; i <= 10; i++) await all.getByRole("button", { name: new RegExp(`움직${String(i).padStart(2, "0")}`) }).click();
  await page.getByRole("button", { name: "팀 짜기 (10/10)" }).click();
  await expect(page.getByRole("heading", { name: "다음 경기 준비" })).toBeVisible();
  const teams = { blue: await namesOf(page, "블루팀"), red: await namesOf(page, "레드팀") };
  await page.getByRole("button", { name: "팀 발표", exact: true }).click();
  await expect(stage(page)).toBeVisible();
  return teams;
}

const fits = (page: Page) =>
  stage(page).evaluate((el) => ({ wide: el.scrollWidth - el.clientWidth, tall: el.scrollHeight - el.clientHeight, height: el.clientHeight - innerHeight }));

for (const [width, height] of [[360, 780], [390, 844], [768, 1024], [1440, 900]] as const) {
  test(`${width}px: 한 라인씩 공개하고 끝에 두 팀과 예상 승률이 나온다`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const teams = await openReveal(page);
    for (const name of [...teams.blue, ...teams.red]) await expect(stage(page)).not.toContainText(name);
    expect(await fits(page)).toEqual({ wide: 0, tall: 0, height: 0 });

    for (let i = 0; i < LANES.length; i++) {
      await stage(page).getByRole("button", { name: `${LANES[i]} 공개` }).click();
      await expect(stage(page).locator(".reveal-name")).toHaveText([teams.blue[i]!, teams.red[i]!]);
      for (const later of [...teams.blue.slice(i + 1), ...teams.red.slice(i + 1)]) await expect(stage(page)).not.toContainText(later);
    }
    await stage(page).getByRole("button", { name: "두 팀 모두 보기" }).click();
    const rows = stage(page).getByRole("listitem");
    for (let i = 0; i < LANES.length; i++) await expect(rows.nth(i)).toContainText(`${teams.blue[i]}${LANES[i]}레드팀 ${teams.red[i]}`);
    await expect(stage(page).getByRole("img", { name: /블루팀 \d+% : 레드팀 \d+%/ })).toBeVisible();
    await expect(stage(page)).not.toContainText("티어");
    expect(await fits(page)).toEqual({ wide: 0, tall: 0, height: 0 });
  });
}

test("화면 아무 곳·화살표·엔터로 넘기고, 끝에서 엔터를 더 눌러도 경기가 시작되지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const teams = await openReveal(page);
  await stage(page).locator(".reveal-stage").click();
  await expect(stage(page).locator(".reveal-name")).toHaveText([teams.blue[0]!, teams.red[0]!]);
  await page.keyboard.press("ArrowRight");
  await expect(stage(page).locator(".reveal-name")).toHaveText([teams.blue[1]!, teams.red[1]!]);
  await page.keyboard.press("ArrowLeft");
  await expect(stage(page).locator(".reveal-name")).toHaveText([teams.blue[0]!, teams.red[0]!]);
  // 무대를 마우스로 눌렀어도 엔터가 이어진다.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Enter");
  await expect(stage(page).getByRole("button", { name: "이 팀으로 시작" })).toBeVisible();
  await page.keyboard.press("Enter");
  // 처음부터 다시: 이름이 모두 다시 가려진다.
  await expect(stage(page).getByRole("button", { name: "탑 공개" })).toBeVisible();
  await expect(stage(page)).not.toContainText(teams.blue[0]!);

  // Esc로 닫으면 편성이 그대로 있다.
  await page.keyboard.press("Escape");
  await expect(stage(page)).toHaveCount(0);
  expect({ blue: await namesOf(page, "블루팀"), red: await namesOf(page, "레드팀") }).toEqual(teams);
});

test("마지막 장면에서 이 팀으로 시작하면 그 편성으로 경기가 시작된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openReveal(page);
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await stage(page).getByRole("button", { name: "이 팀으로 시작" }).click();
  await expect(stage(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "결과 입력" })).toBeVisible();
});
