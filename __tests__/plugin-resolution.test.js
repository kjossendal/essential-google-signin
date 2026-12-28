const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

test("the config plugin loads when only Expo can resolve @expo/config-plugins", () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), "signin-config-"));
  try {
    const modules = path.join(app, "node_modules");
    const pkg = path.join(modules, "essential-google-signin");
    fs.mkdirSync(path.join(pkg, "src/plugin"), { recursive: true });
    for (const file of [
      "package.json",
      "app.plugin.js",
      "src/plugin/withGoogleSigning.js",
    ]) {
      fs.copyFileSync(path.join(__dirname, "..", file), path.join(pkg, file));
    }
    fs.symlinkSync(
      path.dirname(require.resolve("expo/package.json")),
      path.join(modules, "expo"),
      "junction"
    );

    // Resolve from a separate process so Jest's resolver cannot hoist dependencies.
    execFileSync(
      process.execPath,
      [
        "-e",
        `
      const assert = require("node:assert/strict");
      assert.throws(() => require.resolve("@expo/config-plugins"), { code: "MODULE_NOT_FOUND" });
      assert.equal(typeof require("essential-google-signin/app.plugin"), "function");
    `,
      ],
      { cwd: app, env: { ...process.env, NODE_PATH: "" } }
    );
  } finally {
    fs.rmSync(app, { recursive: true, force: true });
  }
});
