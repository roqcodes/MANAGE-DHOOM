import { NextResponse } from "next/server";

import { requireAdminApiProfile } from "@/lib/api/admin-api-auth";
import { getStoreInventoryProductSnapshot } from "@/modules/erp/services/erp-store-inventory-snapshot.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ productId: string }> },
) {
  const auth = await requireAdminApiProfile();
  if (!auth.ok) return auth.response;

  const { productId } = await context.params;

  try {
    const data = await getStoreInventoryProductSnapshot(productId);
    return NextResponse.json({ data });
  } catch (error) {
    console.error("store-inventory snapshot:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load snapshot" },
      { status: 400 },
    );
  }
}