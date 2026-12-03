import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
test("complete Al-Maun and Al-Ikhlas real-decoder diagnostics", async ({
  page,
}, info) => {
  test.skip(
    process.env.RUN_PASSAGES !== "1" || info.project.name !== "desktop",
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
  await page.route(/passage-(\d+)\.mp3$/, (r) =>
    r.fulfill({
      path: resolve(
        process.env.TILAWA_PASSAGES_DIR!,
        `${/passage-(\d+)/.exec(r.request().url())![1]}.mp3`,
      ),
      contentType: "audio/mpeg",
    }),
  );
  await page.goto("/memorize");
  const results = await page.evaluate(async (tier) => {
    const path = "/tests/accuracy/passages.ts";
    return (await import(/* @vite-ignore */ path)).runPassageCases();
  }, process.env.TILAWA_TEST_TIER ?? "full");
  writeFileSync(
    info.outputPath("passage-results.json"),
    JSON.stringify(results, null, 2),
  );
  expect(results).toHaveLength(6);
  for (const r of results) {
    expect(r.summary.percent, `${r.surah}:${r.fromAyah}-${r.toAyah}`).toBe(100);
    expect(r.issues).toHaveLength(0);
    expect(
      r.liveBeforeFinish
        .filter((w: { word: number }) => w.word === 1)
        .every((w: { revealed: boolean }) => w.revealed),
    ).toBe(true);
  }
});
