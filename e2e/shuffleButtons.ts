import type { Page } from "@playwright/test";

// 자주 쓰는 섞기 버튼 둘은 폭에 따라 자리가 다르다(src/web/screens/prep/ShuffleSection.tsx QuickShuffleButtons):
// 휴대폰(768px 미만)은 화면 아래 고정 줄에 짧은 이름으로, 그 밖은 섞기 구역에 긴 이름으로. 어느 폭이든 한 곳에만 있다.
// 아주 좁은 폰(QUICK_BAR_NARROW_MAX 이하)은 "라인만 섞기"가 섞기 구역에 남는다.

export const teamShuffleButton = (page: Page) => page.getByRole("button", { name: /^(팀·라인 모두 섞기|다 섞기)$/ });
export const lineShuffleButton = (page: Page) => page.getByRole("button", { name: /^(라인만 섞기|라인 섞기)$/ });

/** 서포터·진영·섞기 기준·넘기기는 섞기 구역의 "더 보기" 안에 있다. 이미 펼쳐져 있으면 그대로 둔다. 새로 고치면 다시 접힌다. */
export async function openMoreShuffle(page: Page) {
  const more = page.locator(".shuffle-more");
  if (!(await more.evaluate((el) => (el as HTMLDetailsElement).open))) await more.locator("summary").first().click();
}
