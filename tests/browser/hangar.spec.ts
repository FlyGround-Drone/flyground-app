import { expect, test } from "@playwright/test";

test("the local hangar persists a custom aircraft and opens its real flight", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", r => { if (new URL(r.url()).pathname.startsWith("/api/")) calls.push(r.url()); });
  await page.goto("/drones/edit");
  await page.getByLabel("Aircraft name", { exact: true }).fill("Orbit");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".bench-specs h2")).toHaveText("Orbit");
  await page.reload();
  await expect(page.locator(".bench-specs h2")).toHaveText("Orbit");
  await page.locator(".bench-specs").getByRole("link", { name: "Fly this drone" }).click();
  await expect(page.getByRole("button", { name: "Start session", exact: true })).toBeEnabled();
  expect(calls).toEqual([]);
});
