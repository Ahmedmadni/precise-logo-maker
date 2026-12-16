/**
 * Android hardware back-button policy for the standalone studio (P18).
 *
 * Pure decision so it is unit-testable without a device: the button should
 * unwind the innermost UI layer first — an open dialog, then the mobile
 * panel sheet, then the current selection — and only leave the app when
 * nothing is open. Leaving asks for confirmation only when autosave has
 * not safely landed (pending / partial / failed), because a saved or idle
 * document loses nothing by exiting; autosave also flushes on hide.
 */
export type AndroidBackAction =
  "close-dialog" | "close-panel" | "clear-selection" | "confirm-exit" | "exit";

export interface AndroidBackState {
  dialogOpen: boolean;
  panelOpen: boolean;
  hasSelection: boolean;
  autosaveStatus: "checking" | "idle" | "pending" | "saved" | "partial" | "failed";
}

export function decideAndroidBack(state: AndroidBackState): AndroidBackAction {
  if (state.dialogOpen) return "close-dialog";
  if (state.panelOpen) return "close-panel";
  if (state.hasSelection) return "clear-selection";
  if (
    state.autosaveStatus === "pending" ||
    state.autosaveStatus === "partial" ||
    state.autosaveStatus === "failed"
  ) {
    return "confirm-exit";
  }
  return "exit";
}

export const ANDROID_EXIT_CONFIRM_MESSAGE =
  "لم يكتمل الحفظ التلقائي بعد. الخروج الآن قد يفقد آخر التعديلات. هل تريد الخروج؟";
