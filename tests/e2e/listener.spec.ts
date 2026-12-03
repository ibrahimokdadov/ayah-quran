import { test, expect } from "@playwright/test";

// Opt in: this smoke test downloads the real model/runtime, but uses Chromium's
// synthetic microphone. It verifies integration and cleanup, not recognition accuracy.
test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
  permissions: ["microphone"],
});

test("real listener loads, captures, finishes and releases its microphone", async ({
  page,
}) => {
  test.skip(
    process.env.RUN_LISTENER_SMOKE !== "1",
    "Opt-in network/model smoke test",
  );
  test.setTimeout(240000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log("Browser:", msg.text());
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "deviceMemory", { value: 2 });
    const original = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      (window as unknown as { testTracks: MediaStreamTrack[] }).testTracks =
        stream.getTracks();
      return stream;
    };
  });
  await page.goto("/revision");
  await page.getByRole("button", { name: "Recite", exact: true }).click();
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(
    page.getByRole("button", { name: "Finish", exact: true }),
  ).toBeVisible({ timeout: 210000 });
  await expect(page.locator(".listening-bar")).toContainText(/0:0[2-9]/, {
    timeout: 15000,
  });
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { testTracks: MediaStreamTrack[] }
      ).testTracks.every((t) => t.readyState === "live"),
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(
    page.getByRole("heading", {
      name: "A little reflection. A clear next step.",
    }),
  ).toBeVisible({ timeout: 30000 });
  expect(
    await page.evaluate(() =>
      (
        window as unknown as { testTracks: MediaStreamTrack[] }
      ).testTracks.every((t) => t.readyState === "ended"),
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
