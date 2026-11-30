import { StoreInventoryProductDetailView } from "@/modules/admin/views/inventory/store-inventory-product-detail-view";

export default async function StoreInventoryProductPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;
  return <StoreInventoryProductDetailView productId={productId} />;
}