import { test, expect } from "@playwright/test";

test("local workspace", async ({ page, baseURL }, info) => {
  const unexpected: string[] = [];
  page.on("pageerror", error => unexpected.push(error.message));
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && (url.origin !== baseURL || url.pathname.startsWith("/api/"))) unexpected.push(url.pathname);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "Fly now" }).click();
  const start = page.getByRole("button", { name: "Start session", exact: true });
  await expect(start).toBeEnabled();
  await expect(page.locator(".language-toggle")).toHaveCount(0);
  if (process.env.CAPTURE_DOCS) await page.screenshot({path: "docs/" + info.project.name + ".png"});
  await start.click();
  await page.getByRole("button", { name: "Arm motors", exact: true }).click();
  await expect(page.locator(".flight-state")).toHaveText("IN FLIGHT");
  await page.goto("/create");
  await page.getByRole("button", { name: /3D editor/ }).click();
  await expect(page.getByRole("button", {name: "Test flight"})).toBeVisible();
  const name = page.getByLabel("Map name");
  await name.fill("Local course");
  await name.blur();
  await page.getByRole("button", { name: "Save locally" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", {name:"Save locally"}).click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/maps");
  await page.getByRole("article").filter({hasText:"Local course"}).getByRole("link",{name:/Fly here/}).click();
  await expect(start).toBeEnabled();
  expect(unexpected).toEqual([]);
});
