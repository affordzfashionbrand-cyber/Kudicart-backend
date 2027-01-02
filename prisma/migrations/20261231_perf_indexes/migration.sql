-- Performance indexes for hot customer/admin/order queries (no table locks broken, idempotent)
CREATE INDEX IF NOT EXISTS "Address_userId_isDefault_idx" ON "Address"("userId", "isDefault");

CREATE INDEX IF NOT EXISTS "Product_listingStatus_createdAt_idx" ON "Product"("listingStatus", "createdAt");
CREATE INDEX IF NOT EXISTS "Product_categoryId_listingStatus_idx" ON "Product"("categoryId", "listingStatus");
CREATE INDEX IF NOT EXISTS "Product_vendorId_listingStatus_idx" ON "Product"("vendorId", "listingStatus");
CREATE INDEX IF NOT EXISTS "Product_colorGroupId_idx" ON "Product"("colorGroupId");

CREATE INDEX IF NOT EXISTS "CartItem_cartId_idx" ON "CartItem"("cartId");
CREATE INDEX IF NOT EXISTS "CartItem_productId_idx" ON "CartItem"("productId");

CREATE INDEX IF NOT EXISTS "OrderItem_orderId_idx" ON "OrderItem"("orderId");
CREATE INDEX IF NOT EXISTS "OrderItem_productId_idx" ON "OrderItem"("productId");

CREATE INDEX IF NOT EXISTS "OrderStatusHistory_orderId_createdAt_idx" ON "OrderStatusHistory"("orderId", "createdAt");
