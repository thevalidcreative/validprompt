import { expect, type Page } from "@playwright/test";

export const phone = (page: Page) => (page.viewportSize()?.width ?? 0) < 1024;

/** Goes to a part of the app the way a person would on this screen size. */
export async function go(page: Page, name: "Library" | "Write" | "Check" | "Copy" | "Versions") {
  if (phone(page)) await page.getByRole("navigation").getByRole("button", { name }).click();
  else if (name !== "Library" && name !== "Write") await page.getByRole("group", { name: "Panel" }).getByRole("button", { name }).click();
}

export async function open(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
}

export const field = (page: Page, label: string) => page.getByRole("textbox", { name: label, exact: true });

/** Fills the sections directly, starting from a blank workspace. */
export async function write(page: Page, sections: Record<string, string>) {
  for (const [label, text] of Object.entries(sections)) await field(page, label).fill(text);
}
