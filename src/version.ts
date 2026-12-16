/**
 * Official app release version. Keep in sync with package.json `version`
 * and Android `versionName`/`versionCode` (android/app/build.gradle);
 * src/__tests__/version.test.ts guards the consistency.
 * Android versionCode scheme: major * 10000 + minor * 100 + patch.
 */
export const APP_VERSION = "1.0.0";
export const APP_VERSION_CODE = 10000;
