"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";

import { motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

import { formatMoney } from "@/lib/money";
import type { ProductListing } from "@/services/searchService";

const WATCH_DESCRIPTION_PROMPT =
  "Write exactly three vivid sentences of product copy for this watch, as if for a luxury boutique listing."+
  "No bullet points, no headings, no marketing clichés stacked together.";
async function generateWatchDescription(product: ProductListing): Promise<string> {
  const res = await fetch("/api/watch-description", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: WATCH_DESCRIPTION_PROMPT,
      name: product.name,
      brand_name: product.brand_name,
      model: product.model,
      reference: product.reference,
      year: product.year,
      size_mm: product.size_mm,
      condition: product.condition,
      limited: product.limited,
      price: product.price,
    }),
  });
  const data = (await res.json().catch(() => null)) as { description?: string; error?: string } | null;
  if (!res.ok) throw new Error(data?.error || "Could not generate description");
  if (!data?.description) throw new Error("Empty description");
  return data.description;
}

// watchHref lives in the server-only searchService, so the URL is built here
export function WatchCard({ product, index }: { product: ProductListing; index?: number }) {
  const [description, setDescription] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onGenerate() {
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      setDescription(await generateWatchDescription(product));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate description");
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: (index ?? 0) * 0.07 }}
    >
      <Card className="group bg-transparent overflow-hidden transition-all duration-300 border-0 shadow-none p-0 gap-1">
        <Link href={`/watches/view/${product.product_id}/${product.slug}`}>
          <CardHeader className="p-0">
            <div className="relative overflow-hidden aspect-square rounded-2xl">
              <Image
                src={product.thumbnail_url || "/sadly-no-image.png"}
                alt={`${product.brand_name ?? ""} ${product.name}`}
                className="w-full h-full object-cover rounded-2xl transition-transform duration-700 group-hover:scale-105"
                fill
                unoptimized // REMOVE THIS IN PRODUCTION
              />
            </div>
          </CardHeader>
        </Link>

        <CardContent className="gap-2 flex flex-col justify-between h-full px-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            disabled={loading}
            onClick={onGenerate}
          >
            {loading ? "Generating…" : "Generate description"}
          </Button>

          <div>
            <p className="text-xs text-muted-foreground font-semibold tracking-[0.2em] uppercase line-clamp-1">
              {product.brand_name}
            </p>
            <h3 className="text-xl font-bold line-clamp-1">{product.name}</h3>
            {product.reference && (
              <p className="text-sm text-muted-foreground leading-relaxed">ref. {product.reference}</p>
            )}
          </div>
          <div className="flex items-center justify-between mt-auto">
            <p className="text-xl font-bold">{formatMoney(product.price)}</p>
          </div>

          {description && (
            <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
          )}
          {error && <p className="text-sm text-destructive leading-relaxed">{error}</p>}
        </CardContent>
      </Card>
    </motion.div>
  );
}
