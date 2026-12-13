/** Save a prepared file synchronously, retaining browser user activation. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

export function canShareFile(file: File): boolean {
  try { return typeof navigator.share === "function" && navigator.canShare?.({ files: [file] }) === true; }
  catch { return false; }
}

export async function shareFile(file: File): Promise<void> {
  if (!canShareFile(file)) throw new Error("File sharing unavailable");
  try { await navigator.share({ files: [file], title: file.name }); }
  catch (cause) { if ((cause as { name?: string } | null)?.name !== "AbortError") throw cause; }
}