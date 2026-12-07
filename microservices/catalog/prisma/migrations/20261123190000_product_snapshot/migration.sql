-- Snapshot columns for rows created before this migration. Stock and availability are left as they are.
ALTER TABLE "products" ADD COLUMN "product_type" VARCHAR(32),
ADD COLUMN "description" TEXT,
ADD COLUMN "visible" BOOLEAN,
ADD COLUMN "created_at" TIMESTAMP(3),
ADD COLUMN "updated_at" TIMESTAMP(3);

UPDATE "products"
SET
    "product_type" = 'watch',
    "description" = '',
    "visible" = "availability" <> 'hidden',
    "created_at" = CURRENT_TIMESTAMP,
    "updated_at" = CURRENT_TIMESTAMP
WHERE "product_type" IS NULL;

ALTER TABLE "products" ALTER COLUMN "product_type" SET NOT NULL;
ALTER TABLE "products" ALTER COLUMN "description" SET NOT NULL;
ALTER TABLE "products" ALTER COLUMN "visible" SET NOT NULL;
ALTER TABLE "products" ALTER COLUMN "created_at" SET NOT NULL;
ALTER TABLE "products" ALTER COLUMN "updated_at" SET NOT NULL;

-- CreateTable
CREATE TABLE "brands" (
    "brand_id" UUID NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("brand_id")
);

-- CreateTable
CREATE TABLE "watches" (
    "watch_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "brand_id" UUID NOT NULL,
    "model" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "reference" VARCHAR(255) NOT NULL,
    "year" INTEGER NOT NULL,
    "condition" INTEGER NOT NULL,
    "size_mm" INTEGER,
    "movement" VARCHAR(255),
    "glass_type" VARCHAR(255),
    "limited" BOOLEAN NOT NULL,
    "box" BOOLEAN NOT NULL,
    "papers" BOOLEAN NOT NULL,
    "bracelet_type" VARCHAR(255),
    "bracelet_color" VARCHAR(255),
    "dial_color" VARCHAR(255),
    "serial_number" VARCHAR(255) NOT NULL,
    "internal_id" VARCHAR(255) NOT NULL,

    CONSTRAINT "watches_pkey" PRIMARY KEY ("watch_id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "image_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "is_thumbnail" BOOLEAN NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("image_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "brands_slug_key" ON "brands"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "watches_product_id_key" ON "watches"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_images_product_id_position_key" ON "product_images"("product_id", "position");

-- AddForeignKey
ALTER TABLE "watches" ADD CONSTRAINT "watches_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watches" ADD CONSTRAINT "watches_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("brand_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
