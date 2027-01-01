import { expect, test } from "@playwright/test";

// 2023년에 생긴 배열 메서드가 없는 브라우저(Chrome 110·Safari 16 이전)에서도 화면이 열리는지 본다.
// 한 군데라도 쓰면 "toSorted is not a function"으로 화면이 통째로 멈춘다. 새로 쓰는 것은 eslint.config.js가 막는다.
// 예시 모임은 로그인 화면과 같은 부품을 쓴다. 운영자만 보는 두 화면(오늘·참가자 고르기)은 past-meeting.spec.ts가 본다.

const SCREENS = [
  ["/#/demo", "요약"],
  ["/#/demo/records?scope=all", "기록"],
  ["/#/demo/records?scope=today", "지난 모임 기록"],
  ["/#/demo/ranking", "랭킹"],
  ["/#/demo/d/demo-m0110", "경기 상세"],
  ["/#/demo/p/demo-p01", "개인 통계"],
  ["/#/demo/champions", "챔피언"],
  ["/#/demo/graphs", "그래프 분석"],
  ["/#/demo/compare/demo-p01/demo-p03", "두 사람 비교"],
] as const;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const array = Array.prototype as unknown as Record<string, unknown>;
    for (const name of ["toSorted", "toReversed", "toSpliced", "findLast", "findLastIndex"]) delete array[name];
  });
});

for (const [address, name] of SCREENS) {
  test(`${name} 화면이 새 배열 메서드 없이 열리고 끝까지 내려간다`, async ({ page }) => {
    const broken: string[] = [];
    page.on("pageerror", (error) => broken.push(error.message));
    await page.goto(address);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText("문제가 생겼어요");
    // 바로가기 줄(sectionJump.tsx)은 머리가 지나간 뒤에야 계산한다.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(page.getByRole("heading").first()).toBeAttached();
    expect(broken).toEqual([]);
  });
}
