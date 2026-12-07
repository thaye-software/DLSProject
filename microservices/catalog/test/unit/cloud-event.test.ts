import { describe, expect, it } from "vitest";
import { parseCloudEvent } from "../../src/adapters/rabbitmq/cloud-event.js";

const event = {
  specversion: "1.0",
  id: "0b8f6c3e-2d1a-4e5f-9a8b-7c6d5e4f3a2b",
  source: "/services/orders",
  type: "order_confirmed",
  time: "2026-10-14T10:04:10.000Z",
  data: { order_id: "f47ac10b-58cc-4372-a567-0e02b2c3d479" },
};

describe("parseCloudEvent", () => {
  it("returns a CloudEvent whose time has an offset", () => {
    expect(parseCloudEvent(Buffer.from(JSON.stringify(event)))).toEqual({ ok: true, event });
  });

  it("rejects a body that is not JSON", () => {
    expect(parseCloudEvent(Buffer.from("not-json"))).toEqual({ ok: false, reason: "body is not JSON" });
  });

  it("rejects a time without a timezone offset", () => {
    const parsed = parseCloudEvent(Buffer.from(JSON.stringify({ ...event, time: "2026-10-14T10:04:10" })));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.reason).toContain("not a CloudEvent");
  });

  it("rejects an envelope with no data", () => {
    const { data: _data, ...withoutData } = event;
    const parsed = parseCloudEvent(Buffer.from(JSON.stringify(withoutData)));
    expect(parsed.ok).toBe(false);
  });
});
