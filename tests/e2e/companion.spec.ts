import { test, expect } from "@playwright/test";

test("recite, confirm, practise, schedule, and persist a personal plan", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/revision");
  await expect(
    page.getByRole("heading", { name: "Keep a little. Carry it with you." }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Begin a recitation", exact: true })
    .click();
  await page.getByRole("button", { name: "Hide text", exact: true }).click();
  await expect(page.getByText("Let your memory lead.")).toBeVisible();
  await page.getByRole("button", { name: "Show text", exact: true }).click();
  await page.screenshot({
    path: `test-results/recite-${testInfo.project.name}.png`,
    fullPage: true,
    scale: "css",
  });
  await page
    .getByRole("button", { name: "Practise without a microphone" })
    .click();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "How did that feel?" }),
  ).toBeVisible();
  await page.getByLabel("Ayah", { exact: true }).selectOption("5");
  await page.getByLabel("What felt difficult?").selectOption("transition");
  await page.getByRole("button", { name: "Add to practice" }).click();
  await page.getByRole("button", { name: "Save & build my practice" }).click();
  await expect(
    page.getByRole("heading", { name: /Al-Faatiha · ayah 5/ }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/practice-${testInfo.project.name}.png`,
    fullPage: true,
    scale: "css",
  });
  await page.getByRole("button", { name: "Hide text & recall" }).click();
  await expect(page.locator(".quran-passage")).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal & check" }).click();
  await page
    .getByRole("button", { name: "I recalled it", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "You made time for your Quran." }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(".stats-row")).toContainText("1recitations");
  await expect(page.locator(".stats-row")).toContainText("0ready to revisit");
  await expect(page.locator(".stats-row")).toContainText("1successful recalls");
  await page.getByRole("button", { name: "My progress", exact: true }).click();
  await expect(page.locator(".history-list")).toContainText(
    "1 confirmed difficulty",
  );
  expect(errors).toEqual([]);
});

test("example feedback requires decisions and never pollutes real progress", async ({
  page,
}) => {
  await page.goto("/revision");
  await page.getByRole("button", { name: "Recite", exact: true }).click();
  await page.getByRole("button", { name: "Explore an example" }).click();
  await expect(
    page.getByRole("button", { name: "Try my own recitation" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Yes, practise this" })
    .first()
    .click();
  await page.getByRole("button", { name: "The app misheard" }).last().click();
  await page.getByRole("button", { name: "Try my own recitation" }).click();
  expect(
    await page.evaluate(() => localStorage.getItem("tilawa-companion.v1")),
  ).toBeNull();
});

test("passage validation, paper mushaf, settings and layout", async ({
  page,
}, testInfo) => {
  await page.goto("/revision");
  await expect(
    page.getByRole("heading", { name: "Keep a little. Carry it with you." }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/home-${testInfo.project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Recite", exact: true }).click();
  await page.getByLabel("To ayah", { exact: true }).fill("8");
  await expect(
    page.getByRole("button", { name: "Start listening" }),
  ).toBeDisabled();
  await page.getByLabel("To ayah", { exact: true }).fill("7");
  await page.getByRole("button", { name: "Paper mushaf", exact: true }).click();
  await expect(page.locator(".quran-passage")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Open settings", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("button", { name: "Reset local progress", exact: true })
    .click();
  await page.getByRole("button", { name: "Keep my progress" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("microphone denial recovers to an actionable self-check", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  await page.goto("/revision");
  await page.getByRole("button", { name: "Recite", exact: true }).click();
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Microphone access was denied",
  );
  await expect(
    page.getByRole("button", { name: "Practise without a microphone" }),
  ).toBeEnabled();
});
