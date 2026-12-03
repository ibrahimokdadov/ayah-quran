import { test, expect } from "@playwright/test";
import { resolve } from "node:path";

test.use({
  trace: "off",
  permissions: ["microphone"],
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

test("real recitation reaches confirmed reading and journal through the free-recitation engine", async ({
  page,
}) => {
  test.skip(
    process.env.RUN_RECOGNITION_SMOKE !== "1" ||
      !process.env.TILAWA_TEST_AUDIO_PATH,
    "Opt-in real model test; supply a recitation WAV using TILAWA_TEST_AUDIO_PATH",
  );
  test.setTimeout(420000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text());
  });
  // Optional local copy of the unchanged model; the SDK still verifies its hash.
  if (process.env.TILAWA_TEST_MODEL_PATH) {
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
    await page.route(
      "https://tilawa.dev/v2/models/tilawa-v2-lite-c16-l128-int8/1/model.onnx",
      (route) =>
        route.fulfill({
          path: process.env.TILAWA_TEST_MODEL_PATH!,
          contentType: "application/octet-stream",
        }),
    );
  }
  await page.route("**/test-recitation.wav", (route) =>
    route.fulfill({
      path: process.env.TILAWA_TEST_AUDIO_PATH!,
      contentType: "audio/wav",
    }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "deviceMemory", { value: 2 });
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      await context.resume();
      const source = context.createBufferSource();
      source.buffer = await context.decodeAudioData(
        await (await fetch("/test-recitation.wav")).arrayBuffer(),
      );
      source.loop = true;
      const destination = context.createMediaStreamDestination();
      source.connect(destination);
      source.start();
      const stream = destination.stream;
      (window as unknown as { testTracks: MediaStreamTrack[] }).testTracks =
        stream.getTracks();
      return stream;
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Identify a recitation" }).click();
  await page
    .getByRole("button", { name: "Start listening", exact: true })
    .click();
  await expect(
    page
      .getByRole("button", { name: "Finish & read" })
      .or(page.getByRole("alert")),
  ).toBeVisible({ timeout: 330000 });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByText("Possible match found.", { exact: false }),
  ).toBeVisible({ timeout: 45000 });
  await page.getByRole("button", { name: "Finish & read" }).click();
  await expect(
    page.getByRole("heading", { name: "Does this sound familiar?" }),
  ).toBeVisible({ timeout: 30000 });
  console.log(
    "Fixture match:",
    await page.locator(".b-match strong").allTextContents(),
  );
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { testTracks: MediaStreamTrack[] }
      ).testTracks.every((t) => t.readyState === "ended"),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("tilawa-listening-journal.v1"),
    ),
  ).toBeNull();
  await page.getByRole("button", { name: "Read selected passages" }).click();
  await expect(page.locator(".b-verse-translation").first()).toBeVisible();
  await page.getByRole("button", { name: "Save to my journal" }).click();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("tilawa-listening-journal.v1")!),
  );
  expect(saved.entries[0].source).toBe("listening");
  expect(saved.entries[0].passages.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
