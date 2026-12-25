import { expect, test } from "@playwright/test";

test("manual pause preserves throttle, but focus loss while paused cancels armed recovery", async ({ page }, info) => {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const state = page.locator(".flight-state");
  const throttle = page.getByTestId("throttle");
  await page.goto("/fly?renderer=software");
  const touch = info.project.name === "touch";
  if (touch) await page.getByLabel("Pilot controls").selectOption("touch");
  await button("Start session").click();
  await button("Arm motors").click();
  await expect(state).toHaveText("IN FLIGHT");
  if (touch) {
    const stick = await page.getByTestId("touch-left").boundingBox();
    if (!stick) throw new Error("Missing touch control");
    await page.touchscreen.tap(stick.x + stick.width / 2, stick.y + stick.height * 0.37);
  } else {
    await page.keyboard.down("w");
    await expect.poll(async () => parseInt(await throttle.innerText())).toBeGreaterThan(60);
    await page.keyboard.up("w");
  }
  await expect.poll(async () => Number(await page.getByTestId("altitude").innerText())).toBeGreaterThan(0.5);
  if (touch) await button("Pause flight").click();
  else await page.keyboard.press("p");
  await expect(page.locator(".pause-card")).toContainText("Motors still armed");
  const heldThrottle = await throttle.innerText();
  expect(parseInt(heldThrottle)).toBeGreaterThan(55);
  await button("Resume flight").click();
  await expect(state).toHaveText("IN FLIGHT");
  await expect(throttle).toHaveText(heldThrottle);
  await button("Pause flight").click();
  await expect(page.locator(".pause-card")).toContainText("Motors still armed");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect(page.locator(".pause-card")).toContainText("Focus lost");
  await button("Resume flight").click();
  await expect(state).toHaveText("DISARMED");
  await expect(throttle).toHaveText("0%");
});
