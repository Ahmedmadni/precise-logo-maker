import type { DocumentState } from "../store/studioStore";
import { hasExportArtwork, renderPng, type ExportOptions } from "./export";

/** Fit one artboard onto a PDF page without distortion or unsafe raster sizes. */
export function pdfLayout(artboard: DocumentState["artboard"]) {
  const { width, height } = artboard;
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) throw new Error("Invalid artboard dimensions");
  const longest = Math.max(width, height);
  return {
    width: 720 * (width / longest),
    height: 720 * (height / longest),
    rasterWidth: Math.max(1, Math.floor(4096 * (width / longest))),
  };
}

/** Uses the same artwork-only rasterizer as PNG, including Arabic outline paths. */
export async function renderPdf(doc: DocumentState, options: ExportOptions = { background: true }): Promise<Blob> {
  const layout = pdfLayout(doc.artboard);
  if (!hasExportArtwork(doc, options.selection)) throw new Error("No visible artwork");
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