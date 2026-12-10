import { NextResponse } from "next/server";

import { formatMoney, type Money } from "@/lib/money";

// Server-only. Read at request time so the key stays out of the bundle and the image.
// Local: microservices/frontend/.env.local. Do not prefix with NEXT_PUBLIC_.
const ANTHROPIC_MODEL = "claude-haiku-5-5";

type ListingBody = {
  prompt?: unknown;
  name?: unknown;
  brand_name?: unknown;
  model?: unknown;
  reference?: unknown;
  year?: unknown;
  size_mm?: unknown;
  condition?: unknown;
  limited?: unknown;
  price?: unknown;
};

function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asMoney(v: unknown): Money | null {
  if (!v || typeof v !== "object") return null;
  const amount_minor = (v as { amount_minor?: unknown }).amount_minor;
  const currency = (v as { currency?: unknown }).currency;
  if (typeof amount_minor !== "number" || !Number.isFinite(amount_minor)) return null;
  if (typeof currency !== "string" || !currency) return null;
  return { amount_minor, currency };
}

function buildFacts(body: ListingBody): string | null {
  const name = asString(body.name);
  if (!name) return null;

  const lines: string[] = [`name: ${name}`];
  const brand = asString(body.brand_name);
  if (brand) lines.push(`brand: ${brand}`);
  const model = asString(body.model);
  if (model) lines.push(`model: ${model}`);
  const reference = asString(body.reference);
  if (reference) lines.push(`reference: ${reference}`);
  const year = asNumber(body.year);
  if (year !== null) lines.push(`year: ${year}`);
  const sizeMm = asNumber(body.size_mm);
  if (sizeMm !== null) lines.push(`size_mm: ${sizeMm}`);
  const condition = asNumber(body.condition);
  if (condition !== null) lines.push(`condition: ${condition}`);
  if (typeof body.limited === "boolean") lines.push(`limited: ${body.limited}`);
  const price = asMoney(body.price);
  if (price) lines.push(`price: ${formatMoney(price)}`);
  return lines.join("\n");
}

export async function POST(request: Request) {
  let body: ListingBody;
  try {
    body = (await request.json()) as ListingBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const prompt = asString(body.prompt);
  if (!prompt) {
    return NextResponse.json({ error: "prompt is required" }, { status: 400 });
  }

  const facts = buildFacts(body);
  if (!facts) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const content = `${prompt}\n\nWatch facts:\n${facts}`;

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY is not set" }, { status: 500 });
  }

  let anthropicRes: Response;
  try {
    anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: ANTHROPIC_MODEL,
        // Haiku 5.5 thinks by default; thinking tokens count toward max_tokens.
        // Disable thinking and keep a modest budget so short copy is not truncated.
        max_tokens: 1024,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        messages: [{ role: "user", content }],
      }),
    });
  } catch {
    return NextResponse.json({ error: "Failed to reach Anthropic" }, { status: 502 });
  }

  const raw = (await anthropicRes.json().catch(() => null)) as {
    content?: { type?: string; text?: string }[];
    error?: { message?: string };
    stop_reason?: string;
  } | null;

  if (!anthropicRes.ok) {
    const message = raw?.error?.message || `Anthropic error (${anthropicRes.status})`;
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const description = raw?.content
    ?.filter((c) => c.type === "text" && c.text)
    .map((c) => c.text!.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
  if (!description) {
    const hint = raw?.stop_reason ? ` (stop_reason: ${raw.stop_reason})` : "";
    return NextResponse.json({ error: `Empty response from Anthropic${hint}` }, { status: 502 });
  }

  return NextResponse.json({ description });
}
