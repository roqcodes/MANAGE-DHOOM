import { NextResponse } from "next/server";

import { requireAdminApiProfile } from "@/lib/api/admin-api-auth";
import { updatePaySlip } from "@/modules/erp/services/erp-pay-slips.service";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdminApiProfile();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  try {
    const body = await request.json();
    await updatePaySlip(id, {
      basicSalary: Number(body.basicSalary),
      allowance: Number(body.allowance),
      daysCount: Number(body.daysCount),
      fromDate: String(body.fromDate),
      toDate: String(body.toDate),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Failed to update pay slip";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}