import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { field, go, open, phone, write } from "./helpers";

test.describe("with AI", () => {
  test("writes a prompt from an idea", async ({ page }) => {
    await open(page);
    await field(page, "Your idea").fill("A reminder about invoices");
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await expect(page.getByText("fixed sample, not real AI")).toBeVisible();
    await page.getByRole("button", { name: "Use this" }).click();
    await expect(field(page, "Task")).toHaveValue(/A reminder about invoices/);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(field(page, "Task")).toHaveValue("");
  });

  test("asks questions first and uses the answers", async ({ page }) => {
    await open(page);
    await field(page, "Your idea").fill("A reminder about invoices");
    await page.getByRole("button", { name: "Ask me questions first" }).click();
    await field(page, "Who will read this sample?").fill("Clients");
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await expect(page.getByText("The answers you gave are included.")).toBeVisible();
  });

  test("improves a prompt, explains the changes and keeps mine if I prefer", async ({ page }) => {
    await open(page);
    await write(page, { Task: "Write something about rain." });
    await page.getByRole("button", { name: "Improve with AI" }).click();
    await expect(page.getByRole("heading", { name: "What changed, and why" })).toBeVisible();
    await expect(page.getByText("So the answer fits where it will be used")).toBeVisible();
    await expect(page.locator("ins").first()).toBeVisible();
    await page.getByRole("button", { name: "Keep mine" }).click();
    await expect(field(page, "Task")).toHaveValue("Write something about rain.");
  });

  test("explains a failure and can be stopped", async ({ page }) => {
    await open(page);
    await field(page, "Your idea").fill("[fake:error]");
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "returned an error" })).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    await field(page, "Your idea").fill("[fake:hang]");
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await page.getByRole("button", { name: "Stop" }).click();
    await expect(field(page, "Your idea")).toHaveValue("[fake:hang]");
  });

  test("sends a visitor's own key only to the provider", async ({ page }) => {
    const key = "sk-test-abcdefghijklmnopqrstuvwxyz";
    const own: string[] = [];
    await page.route("https://api.openai.com/**", async (route) => {
      own.push(route.request().headers().authorization);
      const events = [{ type: "response.output_text.delta", delta: "@@task\nFrom my key." }, { type: "response.completed" }];
      await route.fulfill({ contentType: "text/event-stream", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") });
    });
    const toSite: string[] = [];
    page.on("request", (r) => { if (r.url().startsWith("http://localhost")) toSite.push(r.url() + JSON.stringify(r.headers()) + (r.postData() ?? "")); });

    await open(page);
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByLabel("API key").fill("short");
    await page.getByRole("button", { name: "Use this key" }).click();
    await expect(page.getByText("does not look like a complete API key")).toBeVisible();
    await page.getByLabel("API key").fill(key);
    await page.getByRole("button", { name: "Use this key" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    await field(page, "Your idea").fill("An idea");
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await expect(page.getByText("From my key.")).toBeVisible();
    expect(own).toEqual([`Bearer ${key}`]);
    expect(toSite.join()).not.toContain(key);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(key);

    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Remove key" }).click();
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(key);
  });
});

test.describe("without AI", () => {
  for (const [name, status] of [["no AI connected", { ai: false, sample: false, dailyLimit: 10 }], ["server unreachable", null]] as const) {
    test(`everything else works: ${name}`, async ({ page }) => {
      await page.route("**/api/**", (route) => (status ? route.fulfill({ json: status }) : route.abort()));
      await open(page);
      await expect(page.getByText("Everything else works.")).toBeVisible();
      await expect(page.getByRole("button", { name: /with AI/ })).toHaveCount(0);
      await field(page, "Your idea").fill("Write a reminder about unpaid invoices");
      await page.getByRole("button", { name: "Start with questions" }).click();
      await field(page, "How long should it be, and in what shape?").fill("80 words");
      await page.getByRole("button", { name: "Add answers to my sections" }).click();
      await expect(field(page, "Task")).toHaveValue("Write a reminder about unpaid invoices");
      await expect(field(page, "Output format")).toHaveValue("Length and shape: 80 words");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Saved to your library.").first()).toBeVisible();
    });
  }

  test("says when the daily limit is reached", async ({ page }) => {
    await page.route("**/api/assist", (route) => route.fulfill({ status: 429, json: { error: "visitor_limit" } }));
    await open(page);
    await field(page, "Your idea").fill("An idea");
    await page.getByRole("button", { name: "Write it with AI" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "today's free AI requests" })).toBeVisible();
    await page.getByRole("button", { name: "Open settings" }).click();
    await expect(page.getByRole("heading", { name: "Your own key" })).toBeVisible();
  });

  test("splits an existing prompt into sections", async ({ page }) => {
    await open(page);
    await page.getByText("I have a prompt already").click();
    await field(page, "Your existing prompt").fill("Summarise this report.\n\n## Context\nFor the board.\n\n## Output format\nFive bullets.");
    await page.getByRole("button", { name: "Split into sections" }).click();
    await expect(field(page, "Context")).toHaveValue("For the board.");
    await expect(field(page, "Output format")).toHaveValue("Five bullets.");
  });
});

test("the check selects the words it is about", async ({ page }) => {
  await open(page);
  await write(page, { Task: "Write a concise guide to composting.", Context: "New gardeners.", "Output format": "A comprehensive text of 400 words." });
  await go(page, "Check");
  await expect(page.getByRole("heading", { name: "1 to fix" })).toBeVisible();
  await page.getByRole("button", { name: /asks for short, another asks for thorough/ }).click();
  await expect(field(page, "Output format")).toBeFocused();
  expect(await page.evaluate(() => { const f = document.activeElement as HTMLTextAreaElement; return f.value.slice(f.selectionStart, f.selectionEnd); })).toBe("comprehensive");
});

test("variables are filled when copying", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await write(page, { Task: "Write to {{client}} about the invoice." });
  await field(page, "client").fill("Ana's Bakery");
  await go(page, "Copy");
  await page.getByRole("button", { name: "Copy prompt" }).click();
  await expect(page.getByText("Copied.").first()).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Write to Ana's Bakery about the invoice.");
  await page.getByLabel("Copy as").selectOption("openai-python");
  await expect(page.getByLabel("Finished prompt")).toContainText("client.responses.create");
  await go(page, "Write");
  await page.getByText("Image", { exact: true }).click();
  await go(page, "Copy");
  await expect(page.getByLabel("Copy as").locator("option")).toHaveText(["Markdown", "XML tags", "JSON", "Plain text"]);
});

test("library keeps versions, compares, restores, searches, exports and imports", async ({ page }) => {
  await open(page);
  const save = page.getByRole("button", { name: "Save", exact: true });
  await field(page, "Title").fill("Rain poem");
  await page.getByPlaceholder("Folder (optional)").fill("Poems");
  await write(page, { Task: "Write a poem about rain." });
  await save.click();
  await write(page, { Task: "Write a poem about heavy rain." });
  await save.click();
  await expect(page.getByText("Saved as a new version.").first()).toBeVisible();

  await page.reload();
  await expect(field(page, "Task")).toHaveValue("Write a poem about heavy rain.");

  await go(page, "Versions");
  await page.getByRole("button", { name: "Compare with editor" }).last().click();
  await expect(page.getByRole("dialog").locator("ins")).toHaveText(/heavy/);
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Restore" }).last().click();
  await expect(field(page, "Task")).toHaveValue("Write a poem about rain.");
  await page.getByRole("button", { name: "New prompt" }).click();

  await go(page, "Library");
  await page.getByLabel("Search saved prompts").fill("nothing like this");
  await expect(page.getByText("No saved prompt matches.")).toBeVisible();
  await page.getByLabel("Search saved prompts").fill("heavy");
  await page.getByLabel("Folder", { exact: true }).first().selectOption("Poems");
  await expect(page.getByRole("button", { name: /^Rain poem/ })).toBeVisible();

  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
  const json = await readFile(await file.path(), "utf8");
  expect(JSON.parse(json).prompts[0].versions).toHaveLength(2);

  await page.getByRole("button", { name: "Delete Rain poem" }).click();
  await expect(page.getByText("Nothing saved yet.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Nothing saved yet.")).toHaveCount(0);
  await page.getByRole("button", { name: "Delete Rain poem" }).click();

  await page.getByLabel("Library file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByText("not a ValidPrompt library").first()).toBeVisible();
  await page.getByLabel("Library file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await expect(page.getByText("Imported 1 prompt.").first()).toBeVisible();
});

test("replacing unsaved text can be undone", async ({ page }) => {
  await open(page);
  await write(page, { Task: "My unsaved words." });
  await go(page, "Library");
  await page.getByRole("button", { name: "Starters" }).click();
  await page.getByRole("button", { name: /^Launch email/ }).click();
  await expect(field(page, "Title")).toHaveValue("Launch email");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(field(page, "Task")).toHaveValue("My unsaved words.");
});

test("a share link holds only what was ticked", async ({ page, browser }) => {
  await open(page);
  await write(page, { Task: "Write a greeting.", Context: "Private client details." });
  await page.getByRole("button", { name: "Share" }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: /Context/ }).uncheck();
  await expect(page.getByLabel("Link", { exact: true })).toHaveValue(/#p=/);
  const link = await page.getByLabel("Link", { exact: true }).inputValue();

  const other = await (await browser.newContext()).newPage();
  const requests: string[] = [];
  other.on("request", (r) => requests.push(r.url()));
  await other.goto(link);
  const dialog = other.getByRole("dialog");
  await expect(dialog).toContainText("Write a greeting.");
  await expect(dialog).not.toContainText("Private client details.");
  await dialog.getByRole("button", { name: "Open in my workspace" }).click();
  await expect(field(other, "Task")).toHaveValue("Write a greeting.");
  expect(other.url()).not.toContain("#p=");
  expect(requests.join()).not.toContain(link.split("#p=")[1]);

  await other.goto("/#p=broken");
  await expect(other.getByRole("heading", { name: "This link does not work" })).toBeVisible();
});

test("shared text is never treated as HTML", async ({ page }) => {
  await open(page);
  await write(page, { Task: `<img src=x onerror="window.hacked=1"><script>window.hacked=1</script>` });
  await go(page, "Copy");
  await expect(page.getByLabel("Finished prompt")).toContainText("<img src=x");
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

test("two open tabs do not overwrite each other", async ({ page, context }) => {
  await open(page);
  const second = await context.newPage();
  await open(second);
  for (const [tab, name] of [[page, "First one here"], [second, "Second one here"]] as const) {
    await field(tab, "Task").fill(name);
    await tab.getByRole("button", { name: "Save", exact: true }).click();
  }
  await go(page, "Library");
  await expect(page.getByRole("list", { name: "Saved prompts" }).getByRole("listitem")).toHaveCount(2);
});

test("keyboard shortcuts", async ({ page }) => {
  test.skip(phone(page), "needs a keyboard");
  await open(page);
  await field(page, "Your idea").fill("An idea from the keyboard");
  await page.keyboard.press("Control+Enter");
  await expect(page.getByRole("button", { name: "Use this" })).toBeVisible();
  await page.getByRole("button", { name: "Use this" }).click();
  await page.keyboard.press("Control+s");
  await expect(page.getByText("Saved to your library.").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(page.getByLabel("Search saved prompts")).toBeFocused();
  await page.keyboard.press("Alt+n");
  await expect(field(page, "Your idea")).toHaveValue("");
  await page.keyboard.press("Control+/");
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`has no accessibility failures or sideways scrolling, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page);
    const audit = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where).toBe(true);
    };
    await audit("start");
    await write(page, { Task: "Write a good guide for {{reader}}. " + "verylongword".repeat(30), Rules: "TODO" });
    await audit("write");
    for (const pane of ["Library", "Check", "Copy", "Versions"] as const) {
      await go(page, pane);
      await audit(pane);
    }
    await go(page, "Write");
    await page.getByRole("button", { name: "Improve with AI" }).click();
    await expect(page.getByRole("button", { name: "Use this" })).toBeVisible();
    await audit("suggestion");
    await page.getByRole("button", { name: "Settings" }).click();
    await audit("settings");
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Share" }).click();
    await audit("share");
    expect(errors).toEqual([]);
  });
}

test("fits a 320 pixel screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeInViewport({ ratio: 1 });
  for (const hint of await page.getByRole("textbox").all()) {
    expect(await hint.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
  }
});

test("a chosen theme survives a reload", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByText("Dark", { exact: true }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
