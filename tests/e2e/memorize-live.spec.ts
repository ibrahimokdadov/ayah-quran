import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
test.use({ trace: "off" });
test("V2 declared recitation reveals evidence, reports timings, saves review and stops capture", async ({
  page,
}) => {
  test.skip(
    process.env.RUN_MEMORIZE_LIVE !== "1" ||
      !process.env.TILAWA_TEST_AUDIO_PATH,
    "Opt-in real V2 test with Yaseen 1–5 WAV",
  );
  test.setTimeout(240000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (process.env.TILAWA_TEST_MODEL_PATH) {
    await page.route(
      "https://tilawa.dev/v2/models/tilawa-v2-full-c16-l128-int8/1/model.onnx",
      (route) =>
        route.fulfill({
          path: process.env.TILAWA_TEST_MODEL_PATH!,
          contentType: "application/octet-stream",
        }),
    );
    await page.route("https://tilawa.dev/v2/reference/ref-v3.json", (route) =>
      route.fulfill({
        path: resolve("node_modules/@tilawa/core/assets/ref-v3.json"),
        contentType: "application/json",
      }),
    );
    await page.route("https://tilawa.dev/v2/runtime/ort/1.30.0/*", (route) =>
      route.fulfill({
        path: resolve(
          "node_modules/onnxruntime-web/dist",
          new URL(route.request().url()).pathname.split("/").at(-1)!,
        ),
        contentType: route.request().url().endsWith(".wasm")
          ? "application/wasm"
          : "text/javascript",
      }),
    );
  }
  const sequence = process.env.TILAWA_TEST_SEQUENCE?.split("|") ?? [
    process.env.TILAWA_TEST_AUDIO_PATH!,
  ];
  await page.route(/\/recitation-test-\d+\.wav$/, (route) =>
    route.fulfill({
      path: sequence[
        Number(/recitation-test-(\d+)/.exec(route.request().url())![1])
      ],
      contentType: "audio/wav",
    }),
  );
  if (process.env.TILAWA_TEST_RETRY_AUDIO_PATH)
    await page.route("**/recitation-retry.wav", (route) =>
      route.fulfill({
        path: process.env.TILAWA_TEST_RETRY_AUDIO_PATH!,
        contentType: "audio/wav",
      }),
    );
  await page.addInitScript(
    async ({ count, hasRetry }) => {
      let captures = 0;
      navigator.mediaDevices.getUserMedia = async () => {
        const retry = captures++ > 0 && hasRetry;
        const ctx = new AudioContext();
        await ctx.resume();
        const source = ctx.createBufferSource();
        const clips = await Promise.all(
          Array.from({ length: retry ? 1 : count }, async (_, i) =>
            ctx.decodeAudioData(
              await (
                await fetch(
                  retry ? "/recitation-retry.wav" : `/recitation-test-${i}.wav`,
                )
              ).arrayBuffer(),
            ),
          ),
        );
        const gap = Math.round(ctx.sampleRate * 0.3);
        const joined = ctx.createBuffer(
          1,
          clips.reduce((n, c) => n + c.length + gap, 0),
          ctx.sampleRate,
        );
        let offset = 0;
        for (const clip of clips) {
          joined.getChannelData(0).set(clip.getChannelData(0), offset);
          offset += clip.length + gap;
        }
        source.buffer = joined;
        const destination = ctx.createMediaStreamDestination();
        source.connect(destination);
        const testWindow = window as unknown as {
          playFixture: () => void;
          fixtureEnded: boolean;
          testTracks: MediaStreamTrack[];
        };
        testWindow.fixtureEnded = false;
        testWindow.playFixture = () => source.start();
        source.onended = () => {
          testWindow.fixtureEnded = true;
        };
        testWindow.testTracks = destination.stream.getTracks();
        return destination.stream;
      };
    },
    {
      count: sequence.length,
      hasRetry: !!process.env.TILAWA_TEST_RETRY_AUDIO_PATH,
    },
  );
  await page.goto("/memorize");
  const surah = process.env.TILAWA_TEST_SURAH ?? "36";
  await page.getByRole("button", {name:/Choose a surah/}).click();
  await page.getByRole("searchbox",{name:"Search surahs"}).fill(surah);
  await page.locator(`[data-surah="${surah}"]`).click();
  await page.getByText("Choose an ayah range", { exact: true }).click();
  if (process.env.TILAWA_TEST_FROM_AYAH)
    await page
      .getByLabel("From ayah", { exact: true })
      .fill(process.env.TILAWA_TEST_FROM_AYAH);
  await page
    .getByLabel("To ayah", { exact: true })
    .fill(process.env.TILAWA_TEST_TO_AYAH ?? "5");
  await page
    .getByRole("button", { name: "Check my memorization", exact: true })
    .click();

  await expect(
    page.getByRole("button", { name: "Finish & review" }),
  ).toBeVisible({ timeout: 160000 });
  await expect(page.locator(".m-rw-heard")).toHaveCount(0);
  await page.evaluate(() => {
    const w = window as unknown as {
      ayahVisits: string[];
      jumpFeedback: string[];
      firstOpeningRevealMs?: number;
    };
    const started = performance.now();
    w.ayahVisits = [];
    w.jumpFeedback = [];
    new MutationObserver(() => {
      if (
        w.firstOpeningRevealMs === undefined &&
        document.querySelector("[data-word]")?.classList.contains("m-rw-heard")
      )
        w.firstOpeningRevealMs = Math.round(performance.now() - started);
      const ayah =
        document.querySelector(".m-ayah-indicator")?.textContent ?? "";
      if (ayah && w.ayahVisits.at(-1) !== ayah) w.ayahVisits.push(ayah);
      const feedback =
        document.querySelector("[data-skip-notice]")?.textContent ??
        document.querySelector('[aria-live="polite"]')?.textContent ??
        "";
      if (
        (feedback.includes("jump is saved") ||
          feedback.includes("Skipped ayah")) &&
        w.jumpFeedback.at(-1) !== feedback
      )
        w.jumpFeedback.push(feedback);
    }).observe(document.querySelector(".m-main")!, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  await page.evaluate(() =>
    (window as unknown as { playFixture: () => void }).playFixture(),
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window as unknown as { fixtureEnded: boolean }).fixtureEnded,
        ),
      { timeout: 65000 },
    )
    .toBe(true);
  const visits = await page.evaluate(
    () => (window as unknown as { ayahVisits: string[] }).ayahVisits,
  );
  console.log("Live ayah visits:", visits);
  console.log(
    "First opening-word reveal after playback setup (ms):",
    await page.evaluate(
      () =>
        (window as unknown as { firstOpeningRevealMs?: number })
          .firstOpeningRevealMs,
    ),
  );
  if (process.env.TILAWA_TEST_REWIND === "1") {
    const third = visits.indexOf("Ayah 3 of 4");
    expect(third).toBeGreaterThanOrEqual(0);
    expect(visits.slice(third + 1)).toContain("Ayah 1 of 4");
    expect(visits).not.toContain("Ayah 4 of 4");
  }
  if (process.env.TILAWA_TEST_VISITS) {
    const expected = process.env.TILAWA_TEST_VISITS.split(",").map(
      (a) => `Ayah ${a} of ${process.env.TILAWA_TEST_TO_AYAH}`,
    );
    let after = 0;
    for (const ayah of expected) {
      const at = visits.indexOf(ayah, after);
      expect(
        at,
        `Expected ${ayah} after ${visits.slice(0, after).join(" → ")}`,
      ).toBeGreaterThanOrEqual(0);
      after = at + 1;
    }
    if (process.env.TILAWA_TEST_EXACT_VISITS === "1")
      expect(visits).toEqual(expected);
    const feedback = await page.evaluate(
      () => (window as unknown as { jumpFeedback: string[] }).jumpFeedback,
    );
    console.log("Live jump feedback:", feedback);
    expect(feedback.length).toBeGreaterThan(0);
  }
  if (process.env.TILAWA_TEST_BASMALAH === "1") {
    await expect(page.locator("[data-basmalah-word].m-heard")).toHaveCount(4);
    await expect(
      page.getByText("Basmalah recognized", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Different passage detected/)).toHaveCount(0);
  }
  if (process.env.TILAWA_TEST_AUTO_FINISH !== "1")
    await page.getByRole("button", { name: "Finish & review" }).click();
  await expect(page.locator('[data-page="review"] h1')).toBeVisible({
    timeout: 30000,
  });
  if(process.env.TILAWA_TEST_SKIP_AND_STOP==='1') {
    await expect(page.locator('.review-ending')).toContainText('Recitation incomplete');
    await expect(page.locator('.m-recall-breakdown')).toContainText('Possibly skipped: ayah 2');
    await expect(page.locator('.review-verse').nth(1).locator('mark[data-review-mark="missed"]')).toHaveCount(2);
    await expect(page.locator('.review-verse').nth(3).locator('mark[data-review-mark="ending"]')).toHaveCount(5);
  }
  await page.getByRole("button", { name: "Save this check" }).click();
  const saved = await page.evaluate(
    () => JSON.parse(localStorage.getItem("tilawa-memorization-checks.v1")!)[0],
  );
  console.log(
    "Capture diagnostics:",
    JSON.stringify(saved.snapshot.diagnostics),
  );
  expect(saved.summary.assessed).toBeGreaterThan(0);
  if (process.env.TILAWA_TEST_BASMALAH === "1") {
    expect(saved.snapshot.basmalah.complete).toBe(true);
    expect(saved.summary.total).toBe(4);
    expect(saved.snapshot.issues).toHaveLength(0);
  }
  if (process.env.TILAWA_TEST_VISITS) {
    expect(
      saved.snapshot.issues.some(
        (i: { source?: string }) => i.source === "sequence",
      ),
    ).toBe(true);
    expect(saved.summary.percent).not.toBe(100);
  }
  if (process.env.TILAWA_TEST_REWIND === "1") {
    expect(
      saved.snapshot.words
        .filter((w: { ayah: number }) => w.ayah === 4)
        .some((w: { seen: boolean }) => w.seen),
    ).toBe(false);
  }
  if (process.env.TILAWA_TEST_EXPECT_UNAIDED) {
    expect(saved.summary.unaided).toBe(
      Number(process.env.TILAWA_TEST_EXPECT_UNAIDED),
    );
  }
  if (process.env.TILAWA_TEST_EXPECT_VERIFIED) {
    expect(saved.summary.verified).toBe(
      Number(process.env.TILAWA_TEST_EXPECT_VERIFIED),
    );
  }
  expect(saved.snapshot.words.some((w: { seen: boolean }) => w.seen)).toBe(
    true,
  );
  expect(saved.snapshot.lagSamples.length).toBeGreaterThan(0);
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { testTracks: MediaStreamTrack[] }
      ).testTracks.every((t) => t.readyState === "ended"),
    ),
  ).toBe(true);
  console.log(
    "V2 fixture result:",
    JSON.stringify({
      summary: saved.summary,
      words: saved.snapshot.words.map(
        (w: { ayah: number; word: number; seen: boolean }) => ({
          ayah: w.ayah,
          word: w.word,
          seen: w.seen,
        }),
      ),
      firstMatchMs: saved.snapshot.firstMatchMs,
      lagSamples: saved.snapshot.lagSamples,
      issues: saved.snapshot.issues.map(
        (i: { event: { state: string; errorClass: string } }) => ({
          state: i.event.state,
          kind: i.event.errorClass,
        }),
      ),
    }),
  );
  if (process.env.TILAWA_TEST_RETRY_AUDIO_PATH) {
    const target = process.env.TILAWA_TEST_RETRY_AYAH ?? "2";
    const next = page.getByRole("button", {
      name: `Recite ayah ${target}`,
      exact: true,
    });
    if (await next.count()) await next.click();
    else {
      await page.locator(".m-queue-details > summary").click();
      await page
        .getByRole("button", { name: `Practise ayah ${target}`, exact: true })
        .click();
    }
    await expect(
      page.getByRole("button", { name: "Finish & review" }),
    ).toBeVisible({ timeout: 160000 });
    await page.evaluate(() => (window as any).playFixture());
    await expect(
      page.getByRole("heading", { name: `Ayah ${target} verified.` }),
    ).toBeVisible({ timeout: 60000 });
    await page.getByRole("button", { name: "Back to my check" }).click();
    await expect(page.locator(`[data-retry-ayah="${target}"]`)).toContainText(
      "Verified on retry",
    );
    await page.getByRole("button", { name: "Save this check" }).click();
    const rechecked = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("tilawa-memorization-checks.v1")!)[0],
    );
    expect(rechecked.snapshot.rechecks).toHaveLength(1);
    expect(rechecked.summary).toEqual(saved.summary);
    expect(
      await page.evaluate(() =>
        (window as any).testTracks.every(
          (t: MediaStreamTrack) => t.readyState === "ended",
        ),
      ),
    ).toBe(true);
    console.log("Production ayah retry verified, saved, and stopped capture");
  }
  expect(errors).toEqual([]);
});
