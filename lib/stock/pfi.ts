import "server-only";
import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { PdfOpenError, pdfText } from "./pdf-text";
import { parseText, type TextPfi } from "./pfi-text";

/** What we read from a supplier's proforma invoice (PFI). */
export const PfiSchema = z.object({
  supplier_name: z.string().describe("The company that issued the invoice (the seller), not the buyer."),
  invoice_no: z.string().describe("PFI / invoice number as printed."),
  invoice_date: z.string().nullable().describe("Invoice date as YYYY-MM-DD (Gregorian), or null if none is printed."),
  currency: z.string().nullable().describe("Currency code such as USD, INR, NPR, EUR; null if not shown."),
  printed_total_qty: z.number().nullable().describe("Total quantity printed on the invoice, if there is one; otherwise null."),
  lines: z.array(z.object({
    item_code: z.string().nullable().describe("The supplier's item or part code for this line, or null."),
    description: z.string().describe("Full product description, including size, thickness, grammage, colour and pack size."),
    quantity: z.number().describe("Quantity ordered on this line, as a plain number."),
    unit: z.string().nullable().describe("Unit of the quantity as printed, e.g. SQM, KG, MT, PCS, Ream, Roll, Box, Sheet."),
    unit_price: z.number().nullable(),
  })).describe("Every product line, in the order printed. Leave out freight, insurance, taxes, discounts and subtotal rows."),
  note: z.string().nullable().describe("Anything that affects quantities, e.g. a line that was hard to read, or a delivery schedule if printed. Null if nothing."),
});
export type Pfi = z.infer<typeof PfiSchema>;

const PROMPT = `This PDF is a proforma invoice (PFI) from a supplier to our printing-supplies company in Nepal.
Read it and return its header and every product line as JSON matching the schema.
Copy descriptions faithfully, keeping sizes, thicknesses, grammage, colours and pack sizes, because we match them to our product list.
Quantities must be plain numbers in the unit printed on that line. Do not convert units or add lines together.
If a value is not printed, use null rather than guessing.`;

export class PfiReadError extends Error {}

/**
 * Reads a PFI. With GEMINI_API_KEY set, Gemini reads the PDF (handles any layout and scans).
 * Without it, or when Gemini is unavailable, the PDF's own text is read with fixed rules (free, text PDFs only).
 */
export async function readPfi(pdf: Buffer): Promise<Pfi> {
  let fallbackNote: string | null = null;
  if (process.env.GEMINI_API_KEY) {
    try {
      return clean(await readWithGemini(pdf));
    } catch (error) {
      if (error instanceof PfiReadError && !(error as PfiReadError & { fallback?: boolean }).fallback) throw error;
      console.error("Gemini could not read the PFI, using the PDF text instead", error);
      fallbackNote = "Gemini was unavailable, so this was read from the PDF's text. Check every line against the PDF.";
    }
  }
  let text: string;
  try {
    text = await pdfText(pdf);
  } catch (error) {
    if (error instanceof PdfOpenError) throw new PfiReadError(error.message);
    throw error;
  }
  if (text.replace(/\s/g, "").length < 40) {
    throw new PfiReadError("This PDF has no readable text (it may be a scan). Use \"Paste the lines\" instead.");
  }
  const t = parseText(text);
  if (!t.lines.length) throw new PfiReadError("No product lines could be found in this PDF's text. Use \"Paste the lines\" instead.");
  return clean(fromText(t, fallbackNote ?? "Read from the PDF's text with fixed rules. Check every line against the PDF."));
}

/** Turns lines read from text (a PDF's or pasted) into a PFI, filling header gaps. */
export function fromText(t: TextPfi, note: string | null): Pfi {
  return {
    supplier_name: t.supplier_name ?? "Supplier",
    invoice_no: t.invoice_no ?? `PFI-${new Date().toISOString().slice(0, 10)}`,
    invoice_date: t.invoice_date,
    currency: t.currency,
    printed_total_qty: t.printed_total_qty,
    lines: t.lines,
    note,
  };
}

function clean(pfi: Pfi): Pfi {
  pfi.lines = pfi.lines.filter((l) => l.description.trim() && l.quantity > 0);
  if (!pfi.lines.length) throw new PfiReadError("No product lines with a quantity were found in this PDF.");
  return pfi;
}

async function readWithGemini(pdf: Buffer): Promise<Pfi> {
  // v1beta: the default v1 endpoint doesn't offer the "-latest" models or JSON-schema output for every key.
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, apiVersion: "v1beta" });
  // When a model is busy (503) or over its free limit (429), try the lighter one before giving up.
  const models = [...new Set([process.env.GEMINI_MODEL || "gemini-flash-latest", "gemini-flash-lite-latest"])];
  const fallback = (msg: string) => Object.assign(new PfiReadError(msg), { fallback: true });
  let lastError: unknown;
  for (const model of models) {
    let response;
    try {
      response = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: "application/pdf", data: pdf.toString("base64") } }, { text: PROMPT }] }],
        config: { responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(PfiSchema), temperature: 0 },
      });
    } catch (error) {
      if (error instanceof ApiError && (error.status === 400 || error.status === 401 || error.status === 403) && /api key|unauthenticated|permission/i.test(error.message)) {
        throw new PfiReadError("The GEMINI_API_KEY on Vercel was rejected. Check it in the app settings.");
      }
      lastError = error;
      console.error(`Gemini model ${model} failed`, error);
      continue;
    }
    const parsed = PfiSchema.safeParse(safeJson(response.text ?? ""));
    if (parsed.success) return parsed.data;
    lastError = new Error(`${model} returned something that is not an invoice`);
  }
  throw fallback(`Gemini error: ${lastError instanceof Error ? lastError.message : String(lastError)}`); // busy, quota, outage: use the PDF text
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s); } catch { return null; }
}
