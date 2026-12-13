import { afterEach, describe, expect, it, vi } from "vitest";
import { canShareFile, downloadFile, shareFile } from "./fileDelivery";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("prepared file delivery", () => {
  it("downloads the correctly named file and eventually releases its URL", () => {
    vi.useFakeTimers();
    const file = new File(["pdf"], "logo.pdf", { type: "application/pdf" });
    const click = vi.fn(), remove = vi.fn(), appendChild = vi.fn(), revokeObjectURL = vi.fn();
    const link = { href: "", download: "", click, remove };
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:pdf"), revokeObjectURL });
    vi.stubGlobal("document", { body: { appendChild }, createElement: () => link });
    downloadFile(file);
    expect(link.download).toBe("logo.pdf");
    expect(click).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledOnce();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:pdf");
  });
  it("shares the actual editable file and treats cancellation as cancellation, not failure", async () => {
    const file = new File(["{}"], "design.logo", { type: "application/json" });
    const share = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce({ name: "AbortError" });
    vi.stubGlobal("navigator", { canShare: () => true, share });
    expect(canShareFile(file)).toBe(true);
    await shareFile(file);
    expect(share).toHaveBeenCalledWith({ files: [file], title: "design.logo" });
    await expect(shareFile(file)).resolves.toBeUndefined();
  });
  it("does not pretend unsupported file sharing succeeded", async () => {
    vi.stubGlobal("navigator", {});
    const file = new File([""], "logo.pdf", { type: "application/pdf" });
    expect(canShareFile(file)).toBe(false);
    await expect(shareFile(file)).rejects.toThrow("unavailable");
  });
});