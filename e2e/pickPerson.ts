import type { Locator, Page } from "@playwright/test";

/** 사람 고르기 상자에서 이름으로 고른다. 배치를 마친 사람은 글 뒤에 "· 골드 III"가 붙어 글 전체로는 찾을 수 없다. */
export async function pickPerson(select: Locator, name: string) {
  await select.selectOption(await select.locator("option", { hasText: name }).getAttribute("value"));
}

/** 기록 화면 보기 조건의 "사람" 칸: 이름을 쳐서 나온 첫 줄을 누른다. */
export async function filterByPerson(page: Page, name: string) {
  await page.getByRole("combobox", { name: "거를 사람 추가" }).fill(name);
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
}

/** 모임 링크의 "내 자리" 카드에서 내 이름을 찾아 고른다. */
export async function pickMyName(page: Page, name: string) {
  await page.getByRole("combobox", { name: "내 이름 찾기" }).fill(name);
  await page.getByRole("option", { name }).click();
}
