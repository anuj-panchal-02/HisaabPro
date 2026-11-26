import { NextResponse, type NextRequest } from "next/server";
import { canExportCsv } from "@/lib/billing/entitlements";
import { getTodayIstDate } from "@/lib/billing/status";
import { getBusinessBillingContext } from "@/lib/queries/billing";
import {
  buildReportCsv,
  getReportsData,
  isDateRangePreset,
  isReportType,
  resolveDateRange,
  type DateRangePreset,
} from "@/lib/queries/reports";
import { createClient } from "@/lib/supabase/server";

function sanitizeFilenameSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_");
}

/**
 * Streams a formula-safe RFC-4180 CSV export for Revenue, Invoices, or Customers reports.
 * Enforces authentication and workspace isolation (`owner_id = user.id`).
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id")
    .eq("owner_id", user.id)
    .maybeSingle();

  if (businessError) {
    return NextResponse.json(
      { error: "Unable to load business workspace" },
      { status: 500 },
    );
  }

  if (!business) {
    return NextResponse.json(
      { error: "Business workspace not found" },
      { status: 404 },
    );
  }

  const billing = await getBusinessBillingContext(business.id);
  if (!canExportCsv(billing.effectiveTier)) {
    return NextResponse.json(
      {
        error: "CSV report exports require a Pro subscription.",
        code: "PRO_REQUIRED",
      },
      { status: 403 },
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const rawType = searchParams.get("type") ?? "";
  if (!isReportType(rawType)) {
    return NextResponse.json(
      {
        error:
          "Invalid report type. Expected one of: revenue, invoices, customers.",
      },
      { status: 400 },
    );
  }

  const rawPreset = searchParams.get("preset");
  const rawFrom = searchParams.get("from") ?? undefined;
  const rawTo = searchParams.get("to") ?? undefined;

  let preset: DateRangePreset;
  if (rawPreset !== null) {
    if (!isDateRangePreset(rawPreset)) {
      return NextResponse.json(
        { error: "Invalid date range preset." },
        { status: 400 },
      );
    }
    preset = rawPreset;
  } else if (rawFrom !== undefined || rawTo !== undefined) {
    preset = "custom";
  } else {
    preset = "this_month";
  }

  const todayIst = getTodayIstDate();
  let range: { from: string; to: string };
  try {
    range = resolveDateRange(preset, todayIst, rawFrom, rawTo);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Invalid report date range.",
      },
      { status: 400 },
    );
  }

  const reportData = await getReportsData(business.id, range, todayIst);
  const csvContent = buildReportCsv(rawType, reportData);

  const filename = `hisaabpro-${sanitizeFilenameSegment(rawType)}-report-${sanitizeFilenameSegment(range.from)}-to-${sanitizeFilenameSegment(range.to)}.csv`;

  return new Response(csvContent, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
