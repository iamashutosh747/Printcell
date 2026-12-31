import { NextResponse } from "next/server";
import { PfiReadError, readPfi } from "@/lib/stock/pfi";
import { saveDraft } from "@/lib/stock/pfi-store";
import { allows, currentUser } from "@/lib/stock/session";
import { sameSite } from "@/lib/stock/same-site";

// Reading a PDF with Gemini takes from a few seconds to about a minute.
export const maxDuration = 180;

const MAX_BYTES = 4 * 1024 * 1024; // Vercel's request limit is 4.5 MB

/**
 * POST /api/pfi with a multipart form holding `file` (a PDF).
 * Reads the proforma invoice, saves it as a draft and sends the browser to its review page.
 */
export async function POST(request: Request) {
  const back = (error: string) => NextResponse.redirect(new URL(`/stock/pipeline?pfi_error=${encodeURIComponent(error)}`, request.url), 303);
  if (!sameSite(request)) return back("Upload the PDF from the Pipeline page.");
  if (!allows(await currentUser(), "full")) return back("You need full Stock access to import a PFI.");

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return back("Choose a PDF file first.");
  if (file.size > MAX_BYTES) return back("That PDF is over 4 MB. Save a smaller copy (or split it) and try again.");
  const pdf = Buffer.from(await file.arrayBuffer());
  if (pdf.subarray(0, 5).toString() !== "%PDF-") return back("That file is not a PDF.");

  try {
    const id = await saveDraft(await readPfi(pdf), file.name);
    return NextResponse.redirect(new URL(`/stock/pipeline/pfi/${id}`, request.url), 303);
  } catch (error) {
    if (error instanceof PfiReadError) return back(error.message);
    console.error("PFI import failed", error);
    return back("Something went wrong while saving this PFI. Try again, and tell us if it keeps happening.");
  }
}

