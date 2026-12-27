import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Exercise Metro's real platform resolution and Expo's native view adapter.
// A successful export alone won't catch an exception during module loading.
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => {
    console.error(error);
    errors.push(error);
  });

  // Serve only the local export, without starting a server or contacting Google.
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") return route.abort();
    const file = url.pathname === "/" ? "/index.html" : url.pathname;
    return route.fulfill({ path: `dist${file}` });
  });

  await page.goto("http://localhost/");
  await page.getByText("Google Sign-In is native-only.").waitFor();
  assert.equal(await page.getByRole("button").count(), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
