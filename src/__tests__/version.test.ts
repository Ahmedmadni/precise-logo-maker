import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { APP_VERSION, APP_VERSION_CODE } from "../version";

/**
 * Release version consistency guard: package.json, the in-app version
 * constant, Android versionName/versionCode and the changelog must agree.
 */
describe("release version consistency", () => {
  const root = process.cwd();
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
    version?: string;
  };
  const gradle = readFileSync(resolve(root, "android/app/build.gradle"), "utf8");
  const changelog = readFileSync(resolve(root, "CHANGELOG.md"), "utf8");

  it("package.json version matches APP_VERSION", () => {
    expect(pkg.version).toBe(APP_VERSION);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("Android versionName and versionCode match the scheme", () => {
    const name = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
    const code = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);
    expect(name).toBe(APP_VERSION);
    const [major, minor, patch] = APP_VERSION.split(".").map(Number);
    expect(code).toBe(major! * 10000 + minor! * 100 + patch!);
    expect(APP_VERSION_CODE).toBe(code);
  });

  it("changelog documents the current version", () => {
    expect(changelog).toContain(`## ${APP_VERSION}`);
  });
});
