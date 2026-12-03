import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("home and recitation controls meet automated accessibility checks", async ({
  page,
}) => {
  await page.goto("/revision");
  await expect(
    page.getByRole("heading", { name: "Keep a little. Carry it with you." }),
  ).toBeVisible();
  for (const screen of ["home", "recite"]) {
    if (screen === "recite")
      await page.getByRole("button", { name: "Recite", exact: true }).click();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    ).toEqual([]);
  }
});
