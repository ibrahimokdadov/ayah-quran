import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
test("controlled spoken mistakes through the actual decoder and checker", async ({
  page,
}, info) => {
  test.skip(
    process.env.RUN_ACCURACY !== "1" || info.project.name !== "desktop",
    "Opt-in decoder accuracy benchmark runs once on desktop; mobile UI has separate tests",
  );
  test.setTimeout(240000);
  await page.route(
    `https://tilawa.dev/v2/models/tilawa-v2-${process.env.TILAWA_TEST_TIER ?? "full"}-c16-l128-int8/1/model.onnx`,
    (r) =>
      r.fulfill({
        path: process.env.TILAWA_TEST_MODEL_PATH!,
        contentType: "application/octet-stream",
      }),
  );
  await page.route("https://tilawa.dev/v2/reference/ref-v3.json", (r) =>
    r.fulfill({
      path: resolve("node_modules/@tilawa/core/assets/ref-v3.json"),
      contentType: "application/json",
    }),
  );
  await page.route("https://tilawa.dev/v2/runtime/ort/1.30.0/*", (r) =>
    r.fulfill({
      path: resolve(
        "node_modules/onnxruntime-web/dist",
        new URL(r.request().url()).pathname.split("/").at(-1)!,
      ),
      contentType: r.request().url().endsWith(".wasm")
        ? "application/wasm"
        : "text/javascript",
    }),
  );
  await page.route(/accuracy-word-(\d+)\.mp3$/, (r) =>
    r.fulfill({
      path: resolve(
        process.env.TILAWA_ACCURACY_DIR!,
        `word-${/accuracy-word-(\d+)/.exec(r.request().url())![1]}.mp3`,
      ),
      contentType: "audio/mpeg",
    }),
  );
  await page.goto("/memorize");
  const results = await page.evaluate(async (tier) => {
    const path = "/tests/accuracy/harness.ts";
    return (await import(/* @vite-ignore */ path)).runAccuracyCases(tier);
  }, process.env.TILAWA_TEST_TIER ?? "full");
  writeFileSync(
    info.outputPath("accuracy-results.json"),
    JSON.stringify(results, null, 2),
  );
  for (const r of results)
    console.log(
      JSON.stringify({
        name: r.name,
        audit: r.audit,
        issues: r.events.filter((e: { type: string }) => e.type === "checker"),
      }),
    );
  expect(results).toHaveLength(10);
  const retry = results.find(
    (r: { name: string }) => r.name === "omit-first-then-retry",
  );
  expect(
    retry.audit.words.every(
      (w: { status: string }) => w.status === "supported",
    ),
  ).toBe(true);
  expect(
    retry.issues.some(
      (i: { recoveredAtMs?: number }) => i.recoveredAtMs !== undefined,
    ),
  ).toBe(true);
  expect(retry.summary.corrected).toBeGreaterThan(0);
  expect(retry.summary.unclear).toBe(0);
  expect(retry.summary.percent).not.toBe(100);
  for (const name of [
    "omit-first",
    "omit-middle",
    "replace-middle",
    "wrong-surah",
  ]) {
    const r = results.find((r: { name: string }) => r.name === name);
    expect(r.summary.percent, name).not.toBe(100);
    expect(r.issues.length, name).toBeGreaterThan(0);
    if (name !== "wrong-surah")
      expect(r.feedbackBeforeFinish.length, name).toBeGreaterThan(0);
  }
  expect(
    results.find((r: { name: string }) => r.name === "omit-first").audit
      .words[0].status,
  ).not.toBe("supported");
  expect(
    results.find((r: { name: string }) => r.name === "omit-middle").audit
      .words[2].status,
  ).toBe("omitted");
  expect(
    results.find((r: { name: string }) => r.name === "replace-middle").audit
      .words[1].status,
  ).not.toBe("supported");
  expect(
    results
      .find((r: { name: string }) => r.name === "wrong-surah")
      .issues.some((i: { source: string }) => i.source === "sequence"),
  ).toBe(true);
  expect(
    results.find((r: { name: string }) => r.name === "natural-clean").summary
      .percent,
  ).toBe(100);
  expect(
    results
      .find((r: { name: string }) => r.name === "natural-repeat")
      .issues.some((i: { source: string }) => i.source === "sequence"),
  ).toBe(false);
  if (process.env.TILAWA_TEST_TIER !== "lite")
    expect(
      results.find((r: { name: string }) => r.name === "natural-repeat").summary
        .percent,
    ).toBe(100);
});
