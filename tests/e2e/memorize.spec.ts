import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
const key = "tilawa-memorization-checks.v1";
async function driver(page: Page) {
  page.on("pageerror", (error) => {
    throw error;
  });
  // Test-only replacement at the module boundary. No event-injection switch ships in the app.
  await page.route(/\/src\/lib\/listener\.ts(?:\?|$)/, (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `export class Listener {
    async start(p,progress,event,level,error,audit) { this.audit=audit;this.words=[];delete window.recallFinalAudit;window.recallAudit=a=>audit(a,false);window.recallEmit=e=>{event(e);if(e.type==='position'&&e.state==='locked')this.words.push(e.observed[0].word);}; window.recallLevel=level; window.recallFail=error; window.recallStopped=false;progress({stage:'warmup',fraction:1});level(-25); }
    eventLag() {return 350;}
    async stop() {window.recallStopped=true;this.audit?.(window.recallFinalAudit??{words:this.words.map(w=>({...w,status:'supported',observed:'test evidence',confidence:1}))});}
    async dispose() {await this.stop();}
  }`,
    }),
  );
}
async function begin(page: Page) {
  await page.goto("/memorize");
  await page
    .getByRole("button", { name: "Check my memorization", exact: true })
    .click();

  await expect(
    page.getByRole("button", { name: "Finish & review" }),
  ).toBeVisible();
}
async function emit(page: Page, e: unknown) {
  await page.evaluate(
    (e) =>
      (window as unknown as { recallEmit: (e: unknown) => void }).recallEmit(e),
    e,
  );
}
const position = {
  type: "position",
  state: "locked",
  timeMs: 100,
  expected: { surah: 112, ayah: 1, word: 4 },
  observed: [
    {
      word: { surah: 112, ayah: 1, word: 3 },
      confidence: 0.99,
      cost: 0,
      per: 0,
    },
  ],
};
test("finishing opens a focused retry queue, verifies whole ayahs, and saves progress", async ({
  page,
}, info) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await begin(page);
  await page.evaluate(() => {
    const audit = {
      throughMs: 5000,
      settledThroughMs: 5000,
      words: [4, 2, 4, 5].flatMap((count, a) =>
        Array.from({ length: count }, (_, w) => ({
          surah: 112,
          ayah: a + 1,
          word: w + 1,
          status: a === 1 || a === 2 ? "uncertain" : "supported",
          observed: "test",
          confidence: 0.95,
          startMs: a * 1000 + w * 100,
          endMs: a * 1000 + (w + 1) * 100,
        })),
      ),
    };
    (window as any).recallFinalAudit = audit;
    // Supply independent evidence and a located ending, not correctness from position alone.
    (window as any).recallEmit({
      type: "position",
      state: "locked",
      timeMs: 500,
      observed: [
        {
          word: { surah: 112, ayah: 1, word: 4 },
          confidence: 1,
          cost: 0,
          per: 0,
          span: {
            start: { surah: 112, ayah: 1, word: 1 },
            end: { surah: 112, ayah: 1, word: 4 },
          },
        },
      ],
    });
    (window as any).recallEmit({
      type: "position",
      state: "locked",
      timeMs: 4000,
      observed: [
        {
          word: { surah: 112, ayah: 4, word: 5 },
          confidence: 1,
          cost: 0,
          per: 0,
          span: {
            start: { surah: 112, ayah: 4, word: 1 },
            end: { surah: 112, ayah: 4, word: 5 },
          },
        },
      ],
    });
    (window as any).recallAudit(audit);
    (window as any).recallLevel(-80);
  });
  // No Finish click: a verified ending followed by silence opens review.
  await expect(page.getByRole("heading", { name: /Al-Ikhlaas/ })).toBeVisible({
    timeout: 10000,
  });
  const plan = page.getByRole("region", { name: "Ayahs to recite again" });
  await expect(plan.locator("[data-retry-ayah]")).toHaveCount(2);
  await expect(plan).toContainText("Ayah 2");
  await expect(plan).toContainText("Ayah 3");
  await page.screenshot({
    path: `test-results/retry-plan-${info.project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Recite ayah 2", exact: true })
    .click();
  await expect(
    page.getByText("Recite ayah 2 again from memory."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Finish & review" }),
  ).toBeVisible();
  await expect(page.locator("[data-word].m-rw-hidden")).toHaveCount(2);
  await page.evaluate(() => {
    (window as any).recallFinalAudit = {
      words: [
        {
          surah: 112,
          ayah: 2,
          word: 1,
          status: "supported",
          observed: "test",
          confidence: 1,
        },
        {
          surah: 112,
          ayah: 2,
          word: 2,
          status: "uncertain",
          observed: "test",
          confidence: 0.5,
        },
      ],
    };
  });
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(
    page.getByRole("heading", { name: "Let’s try ayah 2 again." }),
  ).toBeVisible();
  await expect(
    page.getByText("1 of 2 words verified.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Try this ayah again" }).click();
  await expect(
    page.getByRole("button", { name: "Finish & review" }),
  ).toBeVisible();
  await page.evaluate(() => {
    const audit = {
      settledThroughMs: 2000,
      throughMs: 2200,
      words: [1, 2].map((word) => ({
        surah: 112,
        ayah: 2,
        word,
        status: "supported",
        observed: "test",
        confidence: 1,
        startMs: word * 300,
        endMs: word * 300 + 200,
      })),
    };
    (window as any).recallFinalAudit = audit;
    (window as any).recallAudit(audit);
    (window as any).recallLevel(-80);
  });
  await expect(
    page.getByRole("heading", { name: "Ayah 2 verified." }),
  ).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Next: ayah 3" }).click();
  await expect(
    page.getByText("Recite ayah 3 again from memory."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Finish & review" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel check" }).click();
  await expect(plan.locator('[data-retry-ayah="2"]')).toContainText(
    "Verified on retry",
  );
  await expect(plan.locator('[data-retry-ayah="3"]')).not.toContainText(
    "Verified on retry",
  );
  await expect(page.locator(".m-score")).toHaveCount(0);
  await page.getByText("Score details", { exact: true }).click();
  await expect(
    page.getByText(/First recitation kept separately/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save this check" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Review check", exact: true }).click();
  await expect(plan.locator('[data-retry-ayah="2"]')).toContainText(
    "Verified on retry",
  );
  await plan.locator("summary").click();
  await expect(plan.locator('[data-retry-ayah="3"]')).toBeVisible();
  await expect(page.locator(".m-score")).toHaveCount(0);
});

test("a located ending without verified word evidence does not auto-finish", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await begin(page);
  await emit(page, {
    ...position,
    observed: [
      {
        word: { surah: 112, ayah: 4, word: 5 },
        confidence: 1,
        cost: 0,
        per: 0,
        span: {
          start: { surah: 112, ayah: 4, word: 1 },
          end: { surah: 112, ayah: 4, word: 5 },
        },
      },
    ],
  });
  await page.waitForTimeout(2500);
  await expect(
    page.getByRole("button", { name: "Finish & review" }),
  ).toBeVisible();
});

test("opening ayah evidence, quiet microphone and ayah tracking", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await begin(page);
  await expect(page.locator(".m-status")).toContainText("Listening");
  await expect
    .poll(() =>
      page
        .locator(".m-wave-bar")
        .nth(15)
        .evaluate((el) => el.getBoundingClientRect().height),
    )
    .toBeGreaterThan(20);
  await expect
    .poll(async () => {
      await page.evaluate(() =>
        (
          window as unknown as { recallLevel: (db: number) => void }
        ).recallLevel(-80),
      );
      return page.locator(".m-status").textContent();
    })
    .toContain("Waiting for your voice");
  await expect
    .poll(() =>
      page
        .locator(".m-wave-bar")
        .nth(15)
        .evaluate((el) => el.getBoundingClientRect().height),
    )
    .toBe(5);
  const word = { surah: 112, ayah: 1, word: 4 };
  await emit(page, {
    ...position,
    observed: [
      {
        word,
        confidence: 1,
        cost: 0,
        per: 0,
        span: { start: { ...word, word: 1 }, end: word },
      },
    ],
  });
  await expect(page.locator(".m-rw-heard")).toHaveCount(4);
  const second = { surah: 112, ayah: 2, word: 1 };
  await emit(page, {
    ...position,
    observed: [{ word: second, confidence: 1, cost: 0, per: 0 }],
  });
  await expect(page.locator(".m-ayah-indicator")).toContainText("Ayah 2");
  await emit(page, {
    ...position,
    observed: [
      { word: { ...second, word: 2 }, confidence: 1, cost: 0, per: 0 },
    ],
  });
  await expect(page.locator(".m-rw-heard, .m-rw-hinted")).toHaveCount(6);
});
test("hidden words, hint, reviewed score, saved history and translation retry", async ({
  page,
}, info) => {
  test.skip(
    process.env.TEST_PREVIEW === "1",
    "Deterministic event driver uses the dev module boundary",
  );
  await driver(page);
  await begin(page);
  await expect(page.locator(".m-rw-hidden")).toHaveCount(15);
  const next = page.locator('[data-word="112:1:4"]');
  await expect(next).toHaveText("");
  await emit(page, position);
  await expect(page.locator(".m-rw-heard")).toHaveCount(1);
  await expect(page.locator('[data-word="112:1:1"]')).toHaveText("");
  await expect(next).toHaveText("");
  await page.getByRole("button", { name: /Help me/ }).click();
  await expect(next).toHaveClass(/m-rw-hinted/);
  await page.screenshot({
    path: `test-results/memorize-live-${info.project.name}.png`,
    fullPage: true,
  });
  await emit(page, {
    type: "checker",
    id: "slip",
    state: "confirmed",
    errorClass: "wrong_word",
    location: { surah: 112, ayah: 1, word: 3 },
    confidence: 0.9,
    timeMs: 200,
  });
  await page.getByRole("button", { name: "Finish & review" }).click();
  expect(
    await page.evaluate(
      () => (window as unknown as { recallStopped: boolean }).recallStopped,
    ),
  ).toBe(true);
  await expect(page.locator(".m-score")).toHaveCount(0);
  await page
    .locator(".m-review-detail > summary")
    .filter({ hasText: "Review possible slips" })
    .click();
  await page.locator(".m-slip-decisions > summary").click();
  await page
    .getByRole("button", { name: "The app misheard", exact: true })
    .click();
  await expect(page.locator(".m-score")).toHaveText("6%");
  await page.getByText("Score details", { exact: true }).click();
  await expect(page.getByText(/Some words not yet assessed/)).toBeVisible();
  await page.getByRole("button", { name: "Save this check" }).click();
  await expect(
    page.getByRole("button", { name: "Saved to your checks" }),
  ).toBeDisabled();
  await page.screenshot({
    path: `test-results/memorize-review-${info.project.name}.png`,
    fullPage: true,
  });
  await page.reload();
  await page.getByRole("button", { name: "Review check", exact: true }).click();
  await expect(page.locator(".m-score")).toHaveText("6%");
  await page.locator(".m-meaning-detail > summary").click();
  await page.locator(".m-ayah-list button").first().click();
  await expect(page.locator(".m-translation")).toHaveText(
    "Say: He is Allah, the One!",
  );
  await page
    .getByRole("button", { name: "Hide and check these ayahs" })
    .click();

  await expect(page.locator(".m-rw-heard,.m-rw-hinted")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancel check", exact: true }).click();
  expect(
    await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)!).length,
      key,
    ),
  ).toBe(1);
});
test("automatically follows verse three back to one and keeps future words hidden", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await begin(page);
  await emit(page, {
    ...position,
    observed: [{ word: { surah: 112, ayah: 2, word: 2 }, confidence: 1 }],
  });
  await emit(page, {
    ...position,
    observed: [{ word: { surah: 112, ayah: 3, word: 4 }, confidence: 1 }],
  });
  await expect(page.locator(".m-ayah-indicator")).toContainText("Ayah 3");
  await emit(page, {
    ...position,
    observed: [
      {
        word: { surah: 112, ayah: 1, word: 1 },
        confidence: 1,
        cost: 0,
        per: 0,
      },
    ],
  });
  await expect(page.locator(".m-ayah-indicator")).toContainText("Ayah 1");
  await expect(page.locator(".m-rw-heard")).toHaveCount(1);
  await expect(page.locator(".m-rw-hidden")).toHaveCount(14);
  await page.getByRole("button", { name: "Help me" }).click();
  await expect(page.locator('[data-word="112:1:2"]')).toHaveClass(
    /m-rw-hinted/,
  );
});
test("a different surah is flagged without navigating away or revealing its words", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await begin(page);
  const word = { surah: 113, ayah: 1, word: 4 };
  await emit(page, {
    ...position,
    observed: [
      {
        word,
        confidence: 1,
        cost: 0,
        per: 0,
        span: { start: { ...word, word: 1 }, end: word },
      },
    ],
  });
  await expect(page.getByRole("alert")).toContainText(
    "Different passage detected",
  );
  await expect(page.locator(".m-ayah-indicator")).toContainText("Ayah 1");
  await expect(page.locator(".m-rw-heard")).toHaveCount(0);
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(
    page.getByText("Different passage detected", { exact: true }),
  ).toBeAttached();
  await page
    .locator(".m-review-detail > summary")
    .filter({ hasText: "Review possible slips" })
    .click();
  await expect(
    page.getByText("Different passage detected", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".m-score")).toHaveCount(0);
});

test("a same-surah jump follows the ayah and explains the skipped place", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await begin(page);
  await emit(page, position);
  const word = { surah: 112, ayah: 4, word: 3 };
  await emit(page, {
    ...position,
    timeMs: 1500,
    observed: [
      {
        word,
        span: { start: { ...word, word: 1 }, end: word },
        confidence: 1,
        cost: 0,
        per: 0,
      },
    ],
  });
  await expect(page.locator(".m-ayah-indicator")).toContainText("Ayah 4");
  await expect(page.locator(".m-alert")).toContainText(
    "Skipped ayahs 2–3. Following ayah 4.",
  );
  await expect(page.locator("[data-skip-notice]")).toContainText(
    "Saved for review",
  );
  await page.getByRole("button", { name: "Finish & review" }).click();
  await page.locator(".m-queue-details > summary").click();
  await expect(
    page.getByText("Skipped ayah", { exact: false }).first(),
  ).toBeVisible();
  await expect(page.locator(".m-score")).toHaveCount(0);
});

test("the skipped-ayah notice remains visible alongside word feedback", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await page.clock.install();
  await begin(page);
  await emit(page, position);
  const word = { surah: 112, ayah: 3, word: 4 };
  await emit(page, {
    ...position,
    timeMs: 1500,
    observed: [
      {
        word,
        confidence: 1,
        cost: 0,
        per: 0,
        span: { start: { ...word, word: 1 }, end: word },
      },
    ],
  });
  await emit(page, {
    type: "checker",
    id: "later-word",
    state: "uncertain",
    timeMs: 2000,
    location: word,
    errorClass: "wrong_word",
    confidence: 0.4,
  });
  await page.clock.fastForward(10000);
  await expect(page.locator(".m-alert")).toContainText("Skipped ayah 2");
  await expect(page.locator(".m-comment")).toContainText(
    "Couldn't verify · ayah 3, word 4",
  );
});

test("basmalah appears as recognised without revealing the selected ayah", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await begin(page);
  await page.evaluate(() =>
    (window as any).recallAudit({
      words: [],
      basmalah: {
        heardWords: [1, 2],
        complete: false,
        prefixComplete: false,
        pending: true,
        endMs: 1500,
      },
    }),
  );
  await expect(page.locator("[data-basmalah-word]")).toHaveCount(2);
  await expect(page.locator("[data-word].m-rw-heard")).toHaveCount(0);
  await page.evaluate(() =>
    (window as any).recallAudit({
      words: [],
      basmalah: {
        heardWords: [1, 2, 3, 4],
        complete: true,
        prefixComplete: true,
        pending: false,
        endMs: 2500,
      },
    }),
  );
  await expect(page.locator("[data-basmalah-word]")).toHaveCount(4);
  await expect(
    page.getByText("Basmalah recognised", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("[data-word].m-rw-heard")).toHaveCount(0);
  await expect(page.locator(".m-status")).toContainText("Listening");
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(page.locator(".m-score")).toHaveCount(0);
});
test("weak positions keep words hidden and capture failures remain visible", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await begin(page);
  await emit(page, {
    ...position,
    observed: [{ ...position.observed[0], confidence: 0.35 }],
  });
  await expect(page.locator(".m-rw-heard")).toHaveCount(0);
  await page.evaluate(() =>
    (window as unknown as { recallFail: (e: unknown) => void }).recallFail(
      new Error("Capture failure"),
    ),
  );
  await expect(
    page.getByText("The listener could not finish.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry this passage" }),
  ).toBeVisible();
  await expect(page.locator(".m-score")).toHaveCount(0);
});
test("empty capture stays unassessed and failed saves keep results visible", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "tilawa-memorization-checks.v1")
        throw new DOMException("Full", "QuotaExceededError");
      original.call(this, k, v);
    };
  });
  await begin(page);
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(page.locator(".m-score")).toHaveCount(0);
  await expect(
    page.getByText(/Sound was received, but the listener could not match/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save this check" }).click();
  await expect(page.getByRole("alert")).toContainText("couldn’t save");
  await expect(
    page.getByRole("button", { name: "Retry this passage" }),
  ).toBeVisible();
});
test("setup, capture, review and meaning are accessible on this viewport", async ({
  page,
}, info) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Uses dev module event driver");
  await driver(page);
  await page.goto("/memorize");
  await expect(
    page.getByRole("heading", { name: "Practise from memory." }),
  ).toBeVisible();
  for (const state of ["setup", "live", "review", "study"]) {
    if (state === "live") {
      await page
        .getByRole("button", { name: "Check my memorization", exact: true })
        .click();

      await expect(
        page.getByRole("button", { name: "Finish & review" }),
      ).toBeVisible();
    }
    if (state === "review")
      await page.getByRole("button", { name: "Finish & review" }).click();
    if (state === "study") {
      await page.locator(".m-meaning-detail > summary").click();
      await page.locator(".m-ayah-list button").first().click();
    }
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      audit.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (["setup", "live", "review", "study"].includes(state))
      await page.screenshot({
        path: `test-results/memorize-${state}-${info.project.name}.png`,
        fullPage: true,
      });
  }
});
test("denied microphone allows a retry without a fabricated result", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await page.goto("/memorize");
  await page
    .getByRole("button", { name: "Check my memorization", exact: true })
    .click();

  await expect(page.getByRole("alert")).toContainText(
    "Microphone access was denied",
  );
  expect(
    await page.evaluate((key) => localStorage.getItem(key), key),
  ).toBeNull();
});

test("live omission feedback identifies the word and its reveal counts as a hint", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await begin(page);
  await page.evaluate(() => {
    (window as any).recallAudit({
      throughMs: 2000,
      words: [
        {
          surah: 112,
          ayah: 1,
          word: 1,
          status: "omitted",
          observed: "",
          confidence: 0,
        },
        {
          surah: 112,
          ayah: 1,
          word: 2,
          status: "supported",
          observed: "test",
          confidence: 1,
          endMs: 1500,
        },
      ],
    });
  });
  await expect(page.getByRole("alert")).toContainText(
    "Possible missing word · ayah 1, word 1",
  );
  await expect(page.locator('[data-word="112:1:1"]')).toHaveText("");
  await page.getByRole("button", { name: "Show this word" }).click();
  await expect(page.locator('[data-word="112:1:1"]')).toHaveClass(
    /m-rw-hinted/,
  );
});
test("three uncertain words do not display an 80 percent memorization grade", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await begin(page);
  await page.evaluate(() => {
    (window as any).recallFinalAudit = {
      words: [4, 2, 4, 5].flatMap((count, a) =>
        Array.from({ length: count }, (_, w) => ({
          surah: 112,
          ayah: a + 1,
          word: w + 1,
          status: a === 3 && w >= 2 ? "uncertain" : "supported",
          observed: "test",
          confidence: 0.9,
        })),
      ),
    };
  });
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(page.locator(".m-score")).toHaveCount(0);
  await expect(page.locator(".m-review-title [lang=ar]")).toContainText(
    /[\u0600-\u06ff]/,
  );
  const links = page.getByRole("navigation", { name: "Find places to review" });
  await expect(links.locator("strong")).toHaveText(["1"]);
  await links.getByRole("button", { name: /1\s*ayah to review/i }).click();
  await expect(page.locator(".review-target")).toContainText("Ayah 4");
  await page.getByText("Score details", { exact: true }).click();
  await expect(page.getByText(/Unclear audio doesn’t count/)).toBeVisible();
  await expect(page.getByText("12 of 15 words verified", {exact:true})).toBeVisible();
});

test("a verified reread updates live feedback and resolves the earlier warning in review", async ({
  page,
}) => {
  test.skip(process.env.TEST_PREVIEW === "1", "Dev module evidence driver");
  await driver(page);
  await begin(page);
  await page.evaluate(() => {
    const audit = {
      throughMs: 3200,
      settledThroughMs: 3000,
      words: [
        {
          surah: 112,
          ayah: 1,
          word: 1,
          status: "supported",
          observed: "test evidence",
          confidence: 0.95,
          startMs: 2000,
          endMs: 2500,
          attempts: [
            { status: "omitted", confidence: 0, endMs: 500 },
            {
              status: "supported",
              confidence: 0.95,
              startMs: 2000,
              endMs: 2500,
            },
          ],
        },
      ],
    };
    (window as any).recallFinalAudit = audit;
    (window as any).recallAudit(audit);
  });
  await expect(
    page.locator(".m-comment").getByText("Verified on retry", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(
    page.getByText("Verified on retry", { exact: true }),
  ).toBeAttached();
  await page.getByText("Score details", { exact: true }).click();
  await expect(
    page.getByText(/First recitation kept separately/),
  ).toBeVisible();
  await expect(page.locator(".m-score")).toHaveCount(0);
  await expect(page.getByText(/1 word was verified on retry/)).toBeVisible();
  await expect(page.locator(".m-result-note")).toContainText(
    "1 of 15 words verified",
  );
});

test("the book retains recognised ayahs when advancing and repeating", async ({
  page,
}) => {
  await driver(page);
  await begin(page);
  for (const [ayah, word] of [
    [1, 4],
    [2, 2],
    [1, 1],
  ]) {
    const ref = { surah: 112, ayah, word };
    await emit(page, {
      ...position,
      observed: [
        {
          word: ref,
          confidence: 1,
          cost: 0,
          per: 0,
          span: { start: { ...ref, word: 1 }, end: ref },
        },
      ],
    });
  }
  await expect(page.locator('[data-ayah="1"]')).toHaveAttribute(
    "data-current",
    "true",
  );
  await expect(page.locator('[data-ayah="1"] .m-rw-heard')).toHaveCount(4);
  await expect(page.locator('[data-ayah="2"] .m-rw-heard')).toHaveCount(2);
  await expect(page.locator('[data-ayah="3"] .m-rw-hidden')).toHaveCount(4);
  await expect(page.locator('[data-ayah="4"] .m-rw-hidden')).toHaveCount(5);
});

test("book pages can be browsed without revealing words and follow the reciter", async ({
  page,
}) => {
  await driver(page);
  await page.goto("/memorize");
  await page.getByRole("button", {name:/Choose a surah/}).click();
  await page.getByRole("searchbox",{name:"Search surahs"}).fill("87");
  await page.locator('[data-surah="87"]').click();
  await page
    .getByRole("button", { name: "Check my memorization", exact: true })
    .click();

  const pages = page.getByRole("navigation", { name: "Recitation pages" });
  await expect(pages).toContainText("1 / 3");
  await expect(
    page.getByRole("button", { name: "Previous page", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(pages).toContainText("2 / 3");
  await expect(page.locator(".m-rw-heard")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Follow recitation", exact: true })
    .click();
  await expect(pages).toContainText("1 / 3");
  for (let ayah = 1; ayah <= 9; ayah++) {
    const word = { surah: 87, ayah, word: 1 };
    await emit(page, {
      ...position,
      timeMs: ayah * 300,
      expected: { ...word, word: 2 },
      observed: [{ word, confidence: 1, cost: 0, per: 0 }],
    });
  }
  await expect(pages).toContainText("2 / 3");
  await expect(page.locator('[data-ayah="9"]')).toHaveAttribute(
    "data-current",
    "true",
  );
  await page
    .getByRole("button", { name: "Previous page", exact: true })
    .click();
  await expect(page.locator('[data-word="87:1:1"]')).toHaveClass(/m-rw-heard/);
  await page
    .getByRole("button", { name: "Follow recitation", exact: true })
    .click();
  await expect(pages).toContainText("2 / 3");
});

test("revealing the page preserves green words even after a conflicting audit", async ({
  page,
}, info) => {
  await driver(page);
  await begin(page);
  const word = { surah: 112, ayah: 1, word: 2 };
  await emit(page, {
    ...position,
    observed: [
      {
        word,
        confidence: 1,
        cost: 0,
        per: 0,
        span: { start: word, end: word },
      },
    ],
  });
  const toggle = page.getByRole("button", { name: "Reveal text", exact: true });
  await expect(page.locator('[data-word="112:1:2"]')).toHaveClass(/m-rw-heard/);
  await toggle.click();
  await expect(page.locator('[data-word="112:1:3"]')).toHaveClass(
    /m-rw-hinted/,
  );
  await page.getByRole("button", { name: "Hide text", exact: true }).click();
  await page.evaluate(() =>
    (window as any).recallAudit({
      throughMs: 3000,
      settledThroughMs: 2800,
      words: [
        {
          surah: 112,
          ayah: 1,
          word: 1,
          status: "omitted",
          confidence: 0,
          observed: "",
          startMs: 1000,
          endMs: 1500,
        },
        {
          surah: 112,
          ayah: 1,
          word: 2,
          status: "uncertain",
          confidence: 0.4,
          observed: "test",
          startMs: 1600,
          endMs: 2200,
        },
      ],
    }),
  );
  const missing = page.locator('[data-word="112:1:1"]');
  const uncertain = page.locator('[data-word="112:1:2"]');
  await expect(missing).toHaveAttribute("data-concern", "omitted");
  await expect(missing).toHaveText("");
  await expect(uncertain).toHaveClass(/m-rw-heard/);
  await expect(uncertain).not.toHaveClass(/m-rw-concern/);
  await expect(uncertain).not.toHaveText("");
  await expect(page.locator('[data-word="112:1:3"]')).toHaveText("");
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({
    path: `test-results/book-feedback-${info.project.name}.png`,
    fullPage: true,
  });
  await page.evaluate(() =>
    (window as any).recallAudit({
      throughMs: 5000,
      settledThroughMs: 4800,
      words: [1, 2].map((word) => ({
        surah: 112,
        ayah: 1,
        word,
        status: "supported",
        confidence: 1,
        observed: "test",
        startMs: 3200 + word * 200,
        endMs: 3500 + word * 200,
      })),
    }),
  );
  await expect(missing).toHaveClass(/m-rw-heard/);
  await expect(missing).not.toHaveClass(/m-rw-concern/);
  await expect(uncertain).not.toHaveClass(/m-rw-concern/);
});

test("slips are reviewed one place at a time and can be dismissed", async ({
  page,
}, info) => {
  await driver(page);
  await begin(page);
  await page.evaluate(() => {
    (window as any).recallFinalAudit = {
      words: [4, 2, 4, 5].flatMap((count, a) =>
        Array.from({ length: count }, (_, w) => ({
          surah: 112,
          ayah: a + 1,
          word: w + 1,
          status: a === 0 && w < 3 ? "uncertain" : "supported",
          observed: "test",
          confidence: 0.9,
        })),
      ),
    };
  });
  await page.getByRole("button", { name: "Finish & review" }).click();
  await page.locator(".m-slip-review > summary").click();
  await expect(page.locator(".m-slip-focus")).toHaveCount(1);
  await expect(page.locator(".m-slip-toolbar")).toContainText("1 of 3");
  await page.getByRole("button", { name: "Next place" }).click();
  await expect(page.locator(".m-slip-toolbar")).toContainText("WORD 2");
  await expect(page.locator(".m-slip-mark")).toHaveCount(1);
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({
    path: `test-results/slip-review-${info.project.name}.png`,
    fullPage: true,
  });
  await page.locator(".m-slip-decisions > summary").click();
  await page
    .getByRole("button", { name: "The app misheard", exact: true })
    .click();
  await expect(page.locator(".m-slip-review > summary")).toContainText(
    "2 to review",
  );
  await expect(page.locator(".m-slip-focus")).toHaveCount(1);
});
test("review opens on the marked Arabic page and lets the reader turn back", async ({
  page,
}) => {
  await driver(page);
  await page.goto("/memorize");
  await page.getByRole("button", {name:/Choose a surah/}).click();
  await page.getByRole("searchbox",{name:"Search surahs"}).fill("1");
  await page.locator('[data-surah="1"]').click();
  await page
    .getByRole("button", { name: "Check my memorization", exact: true })
    .click();

  await page.waitForFunction(
    () => typeof (window as any).recallEmit === "function",
  );
  await page.evaluate(() => {
    (window as any).recallFinalAudit = {
      words: [4, 4, 2, 3, 4, 3, 9].flatMap((len, i) =>
        Array.from({ length: len }, (_, j) => ({
          surah: 1,
          ayah: i + 1,
          word: j + 1,
          status:
            i === 5 && j === 0
              ? "omitted"
              : i === 5 && j === 1
                ? "uncertain"
                : "supported",
          observed: "fixture",
          confidence: 0.9,
        })),
      ),
    };
  });
  await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(page.locator(".m-recall-breakdown")).toContainText(
    "1 word possibly skipped",
  );
  await expect(page.locator(".m-recall-breakdown")).toContainText(
    "1 word not clearly heard",
  );
  const book = page.locator(".review-reader");
  await expect(book.locator(".review-reader-head")).toContainText("Ayahs 5–7");
  await expect(book.locator(".review-verse")).toHaveCount(3);
  for (const kind of ["missed", "unclear"])
    await expect(
      book.locator(`mark[data-review-mark="${kind}"]`),
    ).toContainText(/[\u0600-\u06ff]/);
  await book.getByRole("button", { name: "Previous review page" }).click();
  await expect(book.locator(".review-verse")).toHaveCount(4);
  await book.getByRole("button", { name: "Next review page" }).click();
  await expect(
    book.getByRole("button", { name: "Recite ayah 6" }),
  ).toBeVisible();
});
test("whole omitted ayahs and isolated missed words agree with the review links", async ({
  page,
}) => {
  await driver(page);
  await begin(page);
  await page.evaluate(() => {
    (window as any).recallFinalAudit = {
      words: [4, 2, 4, 5].flatMap((n, i) =>
        Array.from({ length: n }, (_, j) => ({
          surah: 112,
          ayah: i + 1,
          word: j + 1,
          status:
            i === 1 || i === 3 || (i === 0 && j === 1)
              ? "omitted"
              : i === 2
                ? "uncertain"
                : "supported",
          observed: "fixture",
          confidence: 1,
        })),
      ),
    };
  });
  await page.getByRole("button", { name: "Finish & review" }).click();
  const links = page.getByRole("navigation", { name: "Find places to review" });
  await expect(links.locator("strong")).toHaveText(["3", "2", "4"]);
  await expect(
    page.locator('.review-script mark[data-review-mark="missed"]'),
  ).toHaveCount(8);
  await links.getByRole("button", { name: /skipped ayahs/i }).click();
  await expect(page.locator(".review-target")).toContainText("Ayah 2");
  await page.locator(".review-target button").click();
  await expect(page.locator(".review-target")).toContainText("Ayah 4");
});
