"use client";

import { useState, type RefObject } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface Props {
  /** The element to capture. Should wrap the entire report content. */
  targetRef: RefObject<HTMLElement | null>;
  /** Filename stem (no extension); timestamp is appended. */
  filenameStem: string;
}

function timestamp(): string {
  const d = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(
    d.getHours(),
  )}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function captureCanvas(
  target: HTMLElement,
): Promise<{ canvas: HTMLCanvasElement; scale: number }> {
  // html2canvas-pro: dynamic import keeps it out of the initial bundle.
  const { default: html2canvas } = await import("html2canvas-pro");
  // Read computed background color so the capture doesn't end up transparent
  // on dark theme.
  const bg = getComputedStyle(document.body).backgroundColor || "#0a0a0a";
  // 3× supersampling: roughly print-quality (300dpi vs 96dpi screen).
  // 4× would be sharper still but breaks chart rendering — recharts'
  // ResponsiveContainer and our canvas-based Heatmap2D interact badly
  // with html2canvas-pro at very high scales (chart areas come out
  // blank in the export). 3× is a stable sweet spot that's noticeably
  // sharper than the original 2× without hitting that boundary.
  // Cap below the browser canvas-size limit (~16384px on any axis in
  // Chrome/Firefox/Safari) so unusually long pages still produce a
  // valid image rather than failing silently. Floor at 2× to
  // guarantee we're never worse than the prior default.
  const MAX_DIM = 16384;
  const TARGET_SCALE = 3;
  const rect = target.getBoundingClientRect();
  const widthCap =
    rect.width > 0 ? Math.floor(MAX_DIM / rect.width) : TARGET_SCALE;
  const heightCap =
    rect.height > 0 ? Math.floor(MAX_DIM / rect.height) : TARGET_SCALE;
  const scale = Math.max(2, Math.min(TARGET_SCALE, widthCap, heightCap));
  const canvas = await html2canvas(target, {
    backgroundColor: bg,
    scale,
    // Skip anything explicitly opted out.
    ignoreElements: (el) => el.hasAttribute("data-export-ignore"),
    useCORS: true,
    logging: false,
  });
  return { canvas, scale };
}

/**
 * Downsample a canvas by a factor > 1 using high-quality smoothing.
 * Used by the PDF path to shrink the supersampled capture to a size
 * that jsPDF can reliably encode — at scale=3, the full-resolution
 * data URL frequently exceeds the size at which jsPDF's PNG decode
 * produces correct output (the resulting PDF renders as RGB-stride
 * noise instead of the actual image).
 */
function downsampleCanvas(
  src: HTMLCanvasElement,
  factor: number,
): HTMLCanvasElement {
  const dst = document.createElement("canvas");
  dst.width = Math.max(1, Math.round(src.width / factor));
  dst.height = Math.max(1, Math.round(src.height / factor));
  const ctx = dst.getContext("2d");
  if (!ctx) throw new Error("downsampleCanvas: getContext failed");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, dst.width, dst.height);
  return dst;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke after a tick so the browser has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportButton({ targetRef, filenameStem }: Props) {
  const [busy, setBusy] = useState<"png" | "pdf" | null>(null);

  async function exportPng() {
    if (!targetRef.current) return;
    setBusy("png");
    const t = toast.loading("Generating PNG…");
    try {
      const { canvas } = await captureCanvas(targetRef.current);
      const blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      if (!blob) throw new Error("toBlob returned null");
      const filename = `${filenameStem}_${timestamp()}.png`;
      downloadBlob(blob, filename);
      toast.success(`Saved ${filename}`, { id: t });
    } catch (err) {
      console.error(err);
      toast.error(
        `PNG export failed: ${err instanceof Error ? err.message : String(err)}`,
        { id: t },
      );
    } finally {
      setBusy(null);
    }
  }

  async function exportPdf() {
    if (!targetRef.current) return;
    setBusy("pdf");
    const t = toast.loading("Generating PDF…");
    try {
      const { canvas, scale } = await captureCanvas(targetRef.current);
      const { default: jsPDF } = await import("jspdf");
      // Downsample the supersampled capture before encoding to a data
      // URL. jsPDF's PNG decode produces corrupted output (visible as
      // RGB-stride noise spanning the page) when the source data URL
      // is very large; a 2× effective resolution keeps the PDF sharp
      // at typical viewer zoom levels while staying inside the safe
      // size range. The PNG export path keeps the full scale=3 capture
      // since it doesn't go through jsPDF.
      const PDF_EMBED_SCALE = 2;
      const pdfCanvas =
        scale > PDF_EMBED_SCALE
          ? downsampleCanvas(canvas, scale / PDF_EMBED_SCALE)
          : canvas;
      const imgData = pdfCanvas.toDataURL("image/png");
      // Use the source CSS dimensions for the PDF page so the on-page
      // size matches what's on screen. PDF unit is "pt" (1 pt = 1/72").
      // canvas.width is supersampled by `scale`; dividing recovers CSS px,
      // which we then convert to pt.
      const cssPxToPt = 0.75; // 1 CSS px ≈ 0.75 pt
      const pdfWidthPt = (canvas.width / scale) * cssPxToPt;
      const pdfHeightPt = (canvas.height / scale) * cssPxToPt;
      const pdf = new jsPDF({
        unit: "pt",
        format: [pdfWidthPt, pdfHeightPt],
        orientation: pdfHeightPt > pdfWidthPt ? "portrait" : "landscape",
        compress: true,
      });
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidthPt, pdfHeightPt);
      // pdfCanvas is a temporary; drop the reference so the GC can free
      // the off-screen pixel buffer when the function returns.
      if (pdfCanvas !== canvas) {
        pdfCanvas.width = 0;
        pdfCanvas.height = 0;
      }
      const filename = `${filenameStem}_${timestamp()}.pdf`;
      pdf.save(filename);
      toast.success(`Saved ${filename}`, { id: t });
    } catch (err) {
      console.error(err);
      toast.error(
        `PDF export failed: ${err instanceof Error ? err.message : String(err)}`,
        { id: t },
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex items-center gap-2" data-export-ignore>
      <Button
        size="sm"
        variant="outline"
        onClick={exportPng}
        disabled={busy !== null}
      >
        {busy === "png" ? (
          <>
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Exporting…
          </>
        ) : (
          "Export PNG"
        )}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={exportPdf}
        disabled={busy !== null}
      >
        {busy === "pdf" ? (
          <>
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Exporting…
          </>
        ) : (
          "Export PDF"
        )}
      </Button>
    </div>
  );
}
