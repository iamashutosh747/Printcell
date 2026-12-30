import { NextResponse } from "next/server";
import { sameSite } from "@/lib/stock/same-site";
import { allows, currentUser } from "@/lib/stock/session";
import { IMPORT_KINDS, ImportError, runImport, type ImportKind, type ImportPayload } from "@/lib/stock/importer";

/**
 * POST /api/import/{transactions|products|gl|classification}
 * Body: { rows, batch?, total_batches?, import_batch_id?, fiscal_year?, file_name? }
 * Used by the Import page.
 * Batch 1 of a transactions import replaces that fiscal year, so re-sending a year never duplicates it.
 */
export async function POST(request: Request, ctx: RouteContext<"/stock/api/import/[kind]">) {
  if (!sameSite(request) || !allows(await currentUser(), "full")) {
    return NextResponse.json({ success: false, error: "You don't have access to import data." }, { status: 403 });
  }
  const { kind } = await ctx.params;
  if (!IMPORT_KINDS.includes(kind as ImportKind)) {
    return NextResponse.json({ success: false, error: `Unknown import kind ${kind}` }, { status: 404 });
  }
  try {
    const body = (await request.json()) as ImportPayload;
    const result = await runImport(kind as ImportKind, body);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    const status = error instanceof ImportError ? 400 : 500;
    return NextResponse.json({ success: false, error: String(error instanceof Error ? error.message : error) }, { status });
  }
}
