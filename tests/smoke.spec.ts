import { expect, test } from "@playwright/test";

test("phase 0 cockpit renders with zero console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.goto("/");
  await expect(page.getByTestId("ssot-badge")).toContainText("7 / 7 Chapters");
  await expect(page.locator(".katex").first()).toBeVisible();
  await expect(page.locator(".react-flow__node")).toHaveCount(4);

  const html = page.locator("html");
  await expect(html).toHaveClass(/dark/);
  await page.getByTestId("theme-toggle").click();
  await expect(html).not.toHaveClass(/dark/);

  expect(errors).toEqual([]);
});
