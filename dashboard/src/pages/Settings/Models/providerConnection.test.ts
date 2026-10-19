/**
 * checkConnectionAndMaybeFetchModels — 007 R3 merge contract.
 *
 * One click = test connectivity first (fast fail), then pull the model
 * catalogue on success. The caller merges the returned models; a catalogue
 * failure must not turn a successful connection into an error.
 */
import { describe, expect, it, vi } from "vitest";
import {
  checkConnectionAndMaybeFetchModels,
  NO_MODEL_TO_PROBE,
} from "./providerConnection";

const okTest = (latency = 320) =>
  vi.fn().mockResolvedValue({ ok: true, latency_ms: latency });

describe("checkConnectionAndMaybeFetchModels", () => {
  it("stops at the test when connectivity fails (no catalogue pull)", async () => {
    const fetchModels = vi.fn();
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "openai",
      test: vi.fn().mockResolvedValue({ ok: false, error: "bad key" }),
      fetchModels,
    });
    expect(out).toEqual({ ok: false, error: "bad key" });
    expect(fetchModels).not.toHaveBeenCalled();
  });

  it("pulls the catalogue after a successful openai test", async () => {
    const fetchModels = vi
      .fn()
      .mockResolvedValue({ ok: true, models: [{ id: "m1", name: "M1" }] });
    const test = okTest(210);
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "openai",
      test,
      fetchModels,
    });
    expect(test).toHaveBeenCalledTimes(1);
    expect(fetchModels).toHaveBeenCalledTimes(1);
    expect(out).toEqual({
      ok: true,
      latencyMs: 210,
      fetchedModels: [{ id: "m1", name: "M1" }],
    });
  });

  it("skips the catalogue for non-openai providers", async () => {
    const fetchModels = vi.fn();
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "anthropic",
      test: okTest(),
      fetchModels,
    });
    expect(fetchModels).not.toHaveBeenCalled();
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.fetchedModels).toBeUndefined();
  });

  it("keeps success when the catalogue pull fails afterwards", async () => {
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "openai",
      test: okTest(150),
      fetchModels: vi.fn().mockResolvedValue({ ok: false, error: "403" }),
    });
    expect(out).toEqual({
      ok: true,
      latencyMs: 150,
      fetchError: "403",
    });
  });

  it("treats a thrown test error as a failed connection", async () => {
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "openai",
      test: vi.fn().mockRejectedValue(new Error("network down")),
      fetchModels: vi.fn(),
    });
    expect(out).toEqual({ ok: false, error: "network down" });
  });

  it("pulls the catalogue directly when there is no model to probe yet", async () => {
    const fetchModels = vi
      .fn()
      .mockResolvedValue({ ok: true, models: [{ id: "m1" }] });
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "openai",
      fetchModels,
    });
    expect(fetchModels).toHaveBeenCalledTimes(1);
    expect(out).toEqual({
      ok: true,
      fetchedModels: [{ id: "m1" }],
      latencyMs: undefined,
    });
  });

  it("fails when there is no model to probe and the catalogue pull fails", async () => {
    const out = await checkConnectionAndMaybeFetchModels({
      kind: "openai",
      fetchModels: vi.fn().mockResolvedValue({ ok: false, error: "401" }),
    });
    expect(out).toEqual({ ok: false, error: "401" });
  });

  it("reports a localizable sentinel when a non-openai draft has nothing to probe", async () => {
    const out = await checkConnectionAndMaybeFetchModels({ kind: "anthropic" });
    expect(out).toEqual({ ok: false, error: NO_MODEL_TO_PROBE });
  });
});
