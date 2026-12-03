import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("find, read, reflect, save, edit, export and delete a journal entry", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /You heard it/ }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/listening-home-${testInfo.project.name}.png`,
    fullPage: true,
    scale: "css",
  });
  await page
    .getByRole("button", { name: "Choose a passage", exact: true })
    .click();
  await page.getByLabel("Surah", { exact: true }).selectOption("94");
  await page.getByLabel("From ayah").fill("5");
  await page.getByLabel("To ayah").fill("6");
  await page
    .getByRole("button", { name: "Read this passage", exact: true })
    .click();
  await expect(page.locator(".b-verse-translation").last()).toHaveText(
    "Lo! with hardship goeth ease;",
  );
  await expect(
    page.getByRole("link", { name: "Read Ibn Kathir’s tafsir" }).first(),
  ).toHaveAttribute(
    "href",
    "https://quran.com/en/94:5/tafsirs/en-tafisr-ibn-kathir",
  );
  await page
    .getByLabel("Your reflection")
    .fill("A reminder to return to when the day feels difficult.");
  await page.screenshot({
    path: `test-results/listening-reader-${testInfo.project.name}.png`,
    fullPage: true,
    scale: "css",
  });
  await page
    .getByRole("button", { name: "Save to my journal", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Saved to my journal" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Go to my journal" }).click();
  await expect(page.locator(".b-journal-entry")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: /My journal/ }).click();
  await page.getByLabel("Search journal").fill("difficult");
  await page.locator(".b-journal-entry").click();
  await page.getByLabel("Your reflection").fill("A reminder I want to keep.");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByRole("button", { name: "Go to my journal" }).click();
  await expect(page.locator(".b-journal-entry")).toHaveCount(1);
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export journal", exact: true })
    .click();
  expect((await download).suggestedFilename()).toMatch(
    /tilawa-journal.*\.json/,
  );
  await page.locator(".b-journal-entry").click();
  await page.getByRole("button", { name: "Delete entry", exact: true }).click();
  await page.getByRole("button", { name: "Keep entry" }).click();
  await page.getByRole("button", { name: "Delete entry", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete entry", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your first page is waiting." }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("range validation, reading pagination, and preservation of option A", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Choose a passage", exact: true })
    .click();
  await page.getByLabel("To ayah").fill("8");
  await expect(
    page.getByRole("button", { name: "Read this passage", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("Surah", { exact: true }).selectOption("2");
  await page.getByLabel("To ayah").fill("12");
  await page
    .getByRole("button", { name: "Read this passage", exact: true })
    .click();
  await expect(page.locator(".b-verse")).toHaveCount(10);
  await page.getByRole("button", { name: "Next ayahs" }).click();
  await expect(page.locator(".b-verse")).toHaveCount(2);
  await page.getByRole("button", { name: "Hide Arabic" }).click();
  await expect(page.locator(".b-verse-arabic")).toHaveCount(0);
  await page.getByRole("link", { name: "Revision companion" }).click();
  await expect(
    page.getByRole("heading", { name: "Keep a little. Carry it with you." }),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/revision");
});

test("microphone denial offers a direct manual path without saving guesses", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Identify a recitation" }).click();
  await page
    .getByRole("button", { name: "Start listening", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Microphone access was denied",
  );
  await page
    .getByRole("button", { name: "I know the passage. Let me choose it." })
    .click();
  await expect(
    page.getByRole("heading", { name: "Which passage did you hear?" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() =>
      localStorage.getItem("tilawa-listening-journal.v1"),
    ),
  ).toBeNull();
});

test("blocked storage does not claim a reflection is saved", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "tilawa-listening-journal.v1")
        throw new DOMException("Full", "QuotaExceededError");
      return set.call(this, key, value);
    };
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Read this passage", exact: true })
    .click();
  await page
    .getByLabel("Your reflection")
    .fill("Keep this reflection visible.");
  await page.getByRole("button", { name: "Save to my journal" }).click();
  await expect(page.getByRole("alert")).toContainText("couldn’t save");
  await expect(page.getByLabel("Your reflection")).toHaveValue(
    "Keep this reflection visible.",
  );
  await expect(
    page.getByRole("button", { name: "Saved to my journal" }),
  ).toHaveCount(0);
});

test("opening another passage cannot silently discard a reflection", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Read this passage", exact: true })
    .click();
  await page.getByLabel("Your reflection").fill("Keep my unfinished thought.");
  await page
    .getByRole("button", { name: "Find a passage", exact: true })
    .click();
  page.once("dialog", async (dialog) => {
    expect(dialog.message()).toContain("unsaved reflection");
    await dialog.dismiss();
  });
  await page
    .getByRole("button", { name: "Read this passage", exact: true })
    .click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByLabel("Your reflection")).toHaveValue(
    "Keep my unfinished thought.",
  );
});

test("home, picker, reader and journal are accessible and fit the viewport", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /You heard it/ }),
  ).toBeVisible();
  for (const screen of ["home", "choose", "read", "journal"]) {
    if (screen === "choose")
      await page
        .getByRole("button", { name: "Choose a passage", exact: true })
        .click();
    if (screen === "read")
      await page
        .getByRole("button", { name: "Read this passage", exact: true })
        .click();
    if (screen === "journal")
      await page.getByRole("button", { name: /My journal/ }).click();
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
