import { describe, expect, it } from "vitest";
import { decideAndroidBack, type AndroidBackState } from "./backNavigation";

const base: AndroidBackState = {
  dialogOpen: false,
  panelOpen: false,
  hasSelection: false,
  autosaveStatus: "saved",
};

describe("Android back-button policy (P18)", () => {
  it("unwinds dialog, then panel, then selection before exiting", () => {
    expect(
      decideAndroidBack({ ...base, dialogOpen: true, panelOpen: true, hasSelection: true }),
    ).toBe("close-dialog");
    expect(decideAndroidBack({ ...base, panelOpen: true, hasSelection: true })).toBe("close-panel");
    expect(decideAndroidBack({ ...base, hasSelection: true })).toBe("clear-selection");
  });

  it("exits directly when work is safely saved or idle", () => {
    expect(decideAndroidBack(base)).toBe("exit");
    expect(decideAndroidBack({ ...base, autosaveStatus: "idle" })).toBe("exit");
    expect(decideAndroidBack({ ...base, autosaveStatus: "checking" })).toBe("exit");
  });

  it("asks before exiting only when autosave has not safely landed", () => {
    for (const autosaveStatus of ["pending", "partial", "failed"] as const) {
      expect(decideAndroidBack({ ...base, autosaveStatus })).toBe("confirm-exit");
    }
    // An open layer still wins over the exit confirmation.
    expect(decideAndroidBack({ ...base, panelOpen: true, autosaveStatus: "failed" })).toBe(
      "close-panel",
    );
  });
});
