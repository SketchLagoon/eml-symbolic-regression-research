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

async function captureCanvas(target: HTMLElement) {
  // html2canvas-pro: dynamic import keeps it out of the initial bundle.
  const { default: html2canvas } = await import("html2canvas-pro");
  // Read computed background color so the capture doesn't end up transparent
  // on dark theme.
  const bg = getComputedStyle(document.body).backgroundColor || "#0a0a0a";
  return html2canvas(target, {
    backgroundColor: bg,
    // Render at 2x for sharper exports on retina/zoomed displays.
    scale: 2,
    // Skip anything explicitly opted out.
    ignoreElements: (el) => el.hasAttribute("data-export-ignore"),
    useCORS: true,
    logging: false,
  });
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
      const canvas = await captureCanvas(targetRef.current);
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
      const canvas = await captureCanvas(targetRef.current);
      const { default: jsPDF } = await import("jspdf");
      const imgData = canvas.toDataURL("image/png");
      // Use canvas dims (in CSS px) as the PDF page dims so we avoid scaling
      // the image. PDF unit is "pt" (1pt = 1/72 inch). At scale=2, canvas
      // pixels are 2× CSS px; we divide by scale to get CSS px → pt at 1:1.
      const cssPxToPt = 0.75; // 1 CSS px ≈ 0.75 pt
      const pdfWidthPt = (canvas.width / 2) * cssPxToPt;
      const pdfHeightPt = (canvas.height / 2) * cssPxToPt;
      const pdf = new jsPDF({
        unit: "pt",
        format: [pdfWidthPt, pdfHeightPt],
        orientation: pdfHeightPt > pdfWidthPt ? "portrait" : "landscape",
        compress: true,
      });
      pdf.addImage(imgData, "PNG", 0, 0, pdfWidthPt, pdfHeightPt);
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
