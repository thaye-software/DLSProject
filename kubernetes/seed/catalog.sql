-- Sample watches for the local cluster, with the frontend's own carousel photos (served by the frontend
-- from /carousel and /carousel2). Catalog has no product admin yet, so this writes Catalog's tables
-- directly: the products, plus a product_created (or product_updated) CloudEvent per product in Catalog's
-- outbox. Catalog's outbox relay publishes those to catalog.events, and Search indexes them.
--
-- Safe to run again: a product that is missing is created, one whose seeded fields differ is updated with
-- a new version, and an unchanged one is left alone. Stock and availability are never touched once a
-- product exists, so orders placed in the cluster keep their effect.
BEGIN;

CREATE TEMP TABLE seed (
  id uuid, name text, slug text, brand text, brand_id uuid, brand_slug text, model text, reference text,
  year int, condition int, size_mm int, limited boolean, price_dkk bigint, stock int, image text
) ON COMMIT DROP;

-- Brand slugs match the carousel's brand links (/watches/<brand lowercased, spaces to dashes>).
INSERT INTO seed VALUES
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a02', 'Breguet Classique 7137 Moonphase', 'breguet-classique-7137ba', 'Breguet', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f11', 'breguet', 'Classique', '7137BA/11/9V6', 2021, 9, 39, false, 28500000, 1, '/carousel/1.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a03', 'Cartier Tank Must Small', 'cartier-tank-must-small-wsta0042', 'Cartier', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f12', 'cartier', 'Tank Must', 'WSTA0042', 2023, 9, 30, false, 2290000, 3, '/carousel/2.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a04', 'Laurent Ferrier Classic Origin Green', 'laurent-ferrier-classic-origin-green', 'Laurent Ferrier', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f13', 'laurent-ferrier', 'Classic Origin', 'LCF036.T1.G1G', 2022, 10, 40, false, 23000000, 1, '/carousel/3.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a05', 'Jaeger-LeCoultre Master Ultra Thin Power Reserve', 'jaeger-lecoultre-master-ultra-thin-power-reserve-q1378480', 'Jaeger-LeCoultre', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f14', 'jaeger-lecoultre', 'Master Ultra Thin', 'Q1378480', 2022, 9, 39, false, 6950000, 2, '/carousel/4.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a06', 'Omega Speedmaster Alaska Project', 'omega-speedmaster-alaska-project-311-32-42-30-04-001', 'Omega', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f15', 'omega', 'Speedmaster', '311.32.42.30.04.001', 2008, 8, 42, true, 9500000, 1, '/carousel/5.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a07', 'Omega Speedmaster Racing "Tintin"', 'omega-speedmaster-racing-tintin-311-30-42-30-01-004', 'Omega', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f15', 'omega', 'Speedmaster', '311.30.42.30.01.004', 2014, 8, 42, false, 7200000, 1, '/carousel/6.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a08', 'Glashütte Original Senator Excellence Panorama Date', 'glashutte-original-senator-excellence-panorama-date', 'Glashütte Original', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f16', 'glashütte-original', 'Senator Excellence', '1-36-03-01-02-31', 2020, 9, 42, false, 7900000, 2, '/carousel/7.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a09', 'Jaeger-LeCoultre Reverso Classic Duetto', 'jaeger-lecoultre-reverso-classic-duetto-q2588422', 'Jaeger-LeCoultre', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f14', 'jaeger-lecoultre', 'Reverso', 'Q2588422', 2019, 8, 24, false, 9800000, 1, '/carousel2/1.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a10', 'Omega Speedmaster "From the Moon to Mars"', 'omega-speedmaster-from-the-moon-to-mars-3577-50-00', 'Omega', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f15', 'omega', 'Speedmaster', '3577.50.00', 2004, 8, 42, true, 8500000, 1, '/carousel2/2.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a11', 'Omega Speedmaster "Speedy Tuesday"', 'omega-speedmaster-speedy-tuesday-311-32-42-30-01-001', 'Omega', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f15', 'omega', 'Speedmaster', '311.32.42.30.01.001', 2017, 9, 42, true, 7500000, 1, '/carousel2/3.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a12', 'Blancpain Villeret Grande Date Jour', 'blancpain-villeret-grande-date-jour-6652-1127-55b', 'Blancpain', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f17', 'blancpain', 'Villeret', '6652-1127-55B', 2021, 9, 40, false, 9500000, 1, '/carousel2/4.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a13', 'Jaeger-LeCoultre Reverso Classic Medium Thin', 'jaeger-lecoultre-reverso-classic-medium-thin-q2548440', 'Jaeger-LeCoultre', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f14', 'jaeger-lecoultre', 'Reverso', 'Q2548440', 2023, 10, 24, false, 5200000, 2, '/carousel2/5.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a14', 'Glashütte Original Senator Excellence Panorama Date Moon Phase', 'glashutte-original-senator-excellence-panorama-date-moon-phase', 'Glashütte Original', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f16', 'glashütte-original', 'Senator Excellence', '1-36-04-01-02-01', 2021, 10, 42, false, 9900000, 1, '/carousel2/6.jpg'),
  ('5b2e9f10-3c4d-4e5f-9a6b-7c8d9e0f1a15', 'Cartier Tank Must Large', 'cartier-tank-must-large-wsta0041', 'Cartier', 'a1f0c3d2-1b2c-4d3e-8f4a-0b1c2d3e4f12', 'cartier', 'Tank Must', 'WSTA0041', 2022, 9, 34, false, 2650000, 2, '/carousel2/7.jpg');

CREATE TEMP TABLE changed (id uuid PRIMARY KEY) ON COMMIT DROP;

-- New products.
WITH inserted AS (
  INSERT INTO products (id, name, slug, brand_name, model, price_dkk, stock, availability, thumbnail_url, version)
  SELECT id, name, slug, brand, model, price_dkk, stock, 'available', image, 1 FROM seed
  ON CONFLICT (id) DO NOTHING
  RETURNING id
)
INSERT INTO changed SELECT id FROM inserted;

-- Existing products whose seeded fields changed get a new version, so Search takes the new snapshot.
WITH updated AS (
  UPDATE products p
  SET name = s.name, slug = s.slug, brand_name = s.brand, model = s.model, price_dkk = s.price_dkk,
      thumbnail_url = s.image, version = p.version + 1
  FROM seed s
  WHERE p.id = s.id
    AND (p.name, p.slug, p.brand_name, p.model, p.price_dkk, p.thumbnail_url)
        IS DISTINCT FROM (s.name, s.slug, s.brand, s.model, s.price_dkk, s.image)
  RETURNING p.id
)
INSERT INTO changed SELECT id FROM updated ON CONFLICT DO NOTHING;

-- Products Search has never heard of are announced too, e.g. after a failed earlier run.
INSERT INTO changed
SELECT s.id FROM seed s
WHERE NOT EXISTS (SELECT 1 FROM outbox o WHERE o.type = 'product_created' AND o.payload->'data'->'product'->>'product_id' = s.id::text)
ON CONFLICT DO NOTHING;

-- One CloudEvent per changed product: product_created the first time, product_updated after that.
INSERT INTO outbox (id, type, payload)
SELECT x.event_id, x.type, jsonb_build_object(
  'specversion', '1.0',
  'id', x.event_id,
  'source', '/services/catalog',
  'type', x.type,
  'time', x.now_iso,
  'subject', x.id,
  'correlationid', x.id,
  'causationid', NULL,
  'datacontenttype', 'application/json',
  'dataversion', 1,
  'data', jsonb_build_object('product', jsonb_build_object(
    'product_id', x.id,
    'version', x.version,
    'name', x.name,
    'price', jsonb_build_object('amount_minor', x.price_dkk, 'currency', 'DKK'),
    'availability', x.availability,
    'watch', jsonb_build_object(
      'slug', x.slug,
      'brand', jsonb_build_object('brand_id', x.brand_id, 'name', x.brand, 'slug', x.brand_slug),
      'model', x.model, 'reference', x.reference, 'year', x.year, 'condition', x.condition,
      'size_mm', x.size_mm, 'limited', x.limited),
    'images', jsonb_build_array(jsonb_build_object('url', x.thumbnail_url, 'is_thumbnail', true)),
    'updated_at', x.now_iso
  ))
)
FROM (
  -- gen_random_uuid() in the select list runs once per row, so every event gets its own id.
  SELECT gen_random_uuid() AS event_id,
         CASE WHEN EXISTS (SELECT 1 FROM outbox o WHERE o.type = 'product_created' AND o.payload->'data'->'product'->>'product_id' = p.id::text)
              THEN 'product_updated' ELSE 'product_created' END AS type,
         to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS now_iso,
         p.id, p.version, p.name, p.slug, p.model, p.price_dkk, p.availability, p.thumbnail_url,
         s.brand, s.brand_id, s.brand_slug, s.reference, s.year, s.condition, s.size_mm, s.limited
  FROM changed c
  JOIN products p ON p.id = c.id
  JOIN seed s ON s.id = c.id
) x;

COMMIT;

SELECT count(*) AS products_with_carousel_photos FROM products WHERE thumbnail_url LIKE '/carousel%';
