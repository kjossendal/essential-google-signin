import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright-core";

// Exercise the exported app without network access or a Google account.
const engine = process.env.TEST_BROWSER ?? "chrome";
const browser =
  engine === "chrome"
    ? await chromium.launch({ channel: "chrome" })
    : await { firefox, webkit }[engine].launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => {
    console.error(error);
    errors.push(error);
  });
  let requests = 0;
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.href === "https://accounts.google.com/gsi/client") {
      if (++requests === 1) return route.abort();
      return route.fulfill({
        contentType: "text/javascript",
        body: `
          window.google = { accounts: { id: {
            initialize(config) {
              if (this.config) throw Error("duplicate initialization");
              this.config = config;
            },
            renderButton(element, opts) {
              const button = document.createElement("button");
              button.textContent = "Mock Google sign-in";
              button.onclick = () => {
                const claims = {
                  sub: "test-account", email: "demo@example.test",
                  aud: this.config.client_id, iss: "https://accounts.google.com",
                  exp: Math.floor(Date.now() / 1000) + 3600,
                };
                this.config.callback({
                  state: opts.state,
                  credential: "header." + btoa(JSON.stringify(claims)).replace(/=+$/, "") + ".signature"
                });
              };
              element.appendChild(button);
            },
            disableAutoSelect() {
              if (window.failCleanup) throw new Error("Blocked cleanup");
              window.signedOut = true;
            },
            revoke(id, done) { done({ successful: id === "test-account" }); }
          }}};
        `,
      });
    }
    if (url.origin !== "http://localhost") return route.abort();
    const file = url.pathname === "/" ? "/index.html" : url.pathname;
    return route.fulfill({ path: `dist${file}` });
  });

  await page.goto("http://localhost/");
  const button = (name) => page.getByRole("button", { name });
  await button(/retry setup/i).click();
  await button("Mock Google sign-in").click();
  await page.getByText("Signed in as demo@example.test").waitFor();
  if (await page.getByText("ID token", { exact: true }).count()) {
    await page.getByText("aud is the web client ID").waitFor();
  }
  await button(/sign out/i).click();
  assert.equal(await page.evaluate(() => window.signedOut), true);
  await button("Mock Google sign-in").click();
  await button(/revoke access/i).click();
  await page.getByText("Access revoked.").waitFor();
  await button("Mock Google sign-in").waitFor();
  await page.evaluate(() => {
    window.failCleanup = true;
  });
  for (const action of [/sign out/i, /revoke access/i]) {
    await button("Mock Google sign-in").click();
    await button(action).click();
    await page
      .getByText(/Could not disable automatic Google sign-in/)
      .waitFor();
    await button("Mock Google sign-in").waitFor();
    assert.equal(await button(/sign out/i).count(), 0);
  }
  assert.equal(requests, 2);
  assert.deepEqual(errors, []);
  console.log(`Google sign-in checks passed in ${engine} (mocked SDK).`);
} finally {
  await browser.close();
}
