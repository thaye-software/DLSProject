import { afterEach, describe, expect, it, vi } from "vitest";
import { startPolling } from "../../src/adapters/polling.js";

describe("startPolling", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("logs a failed tick and runs the next one", async () => {
    vi.useFakeTimers();
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let calls = 0;
    const poller = startPolling(
      "Reservation safety net",
      async () => {
        calls += 1;
        if (calls === 1) throw new Error("boom");
      },
      1000,
    );

    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    expect(errorLog).toHaveBeenCalledWith("Reservation safety net failed, retrying in 1000 ms", expect.any(Error));

    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toBe(2);
    await poller.stop();
  });
});
