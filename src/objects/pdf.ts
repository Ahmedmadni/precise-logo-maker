import type { DocumentState } from "../store/studioStore";
import { hasExportArtwork, renderPng, resolveExportViewport, type ExportOptions } from "./export";

/** Fit one artboard onto a PDF page without distortion or unsafe raster sizes. */
export function pdfLayout(artboard: Pick<DocumentState["artboard"], "width" | "height">) {
  const { width, height } = artboard;
  if (![width, height].every((n) => Number.isFinite(n) && n > 0))
    throw new Error("Invalid artboard dimensions");
  const longest = Math.max(width, height);
  return {
    width: 720 * (width / longest),
    height: 720 * (height / longest),
    rasterWidth: Math.max(1, Math.floor(4096 * (width / longest))),
  };
}

export type PdfExportMode = "vector" | "raster" | "raster-live-text";

/** Which PDF writer a document will use, so the UI can say so honestly:
 * vector paths by default, raster only when forced or when live text
 * (which has no outline geometry) is part of the export. */
export function pdfExportMode(
  doc: DocumentState,
  options: ExportOptions = { background: true },
): PdfExportMode {
  if (options.pdfMode === "raster") return "raster";
  const items = options.selection
    ? (doc.lettering ?? []).filter((item) => options.selection!.letteringIds.includes(item.id))
    : (doc.lettering ?? []);
  const liveText = items.some(
    (item) =>
      !item.hidden && item.kind === "text" && typeof item.text === "string" && !!item.text.trim(),
  );
  return liveText ? "raster-live-text" : "vector";
}

/**
 * Vector PDF by default: real path operators for objects, outlined
 * glyphs, bands and transparent gaps. Documents with live text (or an
 * explicit raster choice) keep the shared artwork-only rasterizer.
 */
export async function renderPdf(
  doc: DocumentState,
  options: ExportOptions = { background: true },
): Promise<Blob> {
  if (!hasExportArtwork(doc, options.selection)) throw new Error("No visible artwork");
  // Page follows the export viewport: artboard by default, cropped
  // content bounds when cropToContent is on (Arabic error when empty).
  const layout = pdfLayout(resolveExportViewport(doc, options));
  if (pdfExportMode(doc, options) === "vector") {
    const { renderVectorPdf } = await import("./pdfVector");
    return renderVectorPdf(doc, options, layout);
  }
  const { PDFDocument } = await import("pdf-lib");
  const png = await renderPng(doc, layout.rasterWidth, options);
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.name ? `${doc.name} — Logo Studio` : "Logo Studio — Logo");
  pdf.setCreator("Logo Grid Studio");
  const image = await pdf.embedPng(await png.arrayBuffer());
  const page = pdf.addPage([layout.width, layout.height]);
  page.drawImage(image, { x: 0, y: 0, width: layout.width, height: layout.height });
  const bytes = await pdf.save();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}
