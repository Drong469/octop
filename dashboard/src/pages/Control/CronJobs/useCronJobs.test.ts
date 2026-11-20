import { describe, expect, it } from "vitest";

import type { CronJobSpecOutput } from "../../../api/types";
import { buildDefaultFormValues } from "./components/constants";
import {
  jobToFormValues,
  toOctopCreateBody,
  type CronJobFormValues,
} from "./useCronJobs";

function job(meta: Record<string, unknown>): CronJobSpecOutput {
  return {
    id: "j1",
    name: "daily finance summary",
    enabled: true,
    schedule: { type: "cron", cron: "cron:0 9 * * *", timezone: "UTC" },
    task_type: "agent",
    model: null,
    meta,
    request: { input: [] },
  } as unknown as CronJobSpecOutput;
}

describe("knowledge selection mapping", () => {
  it("keeps a legacy job (null) unset so saving it does not close the selection", () => {
    const values = jobToFormValues(job({ octop_knowledge_base_ids: null }), "UTC");

    expect(values.knowledge_base_ids).toBeUndefined();
    expect("knowledge_base_ids" in toOctopCreateBody(values)).toBe(false);
  });

  it("round-trips a closed selection and a pinned one", () => {
    const closed = jobToFormValues(job({ octop_knowledge_base_ids: [] }), "UTC");
    expect(closed.knowledge_base_ids).toEqual([]);
    expect(toOctopCreateBody(closed).knowledge_base_ids).toEqual([]);

    const pinned = jobToFormValues(
      job({ octop_knowledge_base_ids: ["kb-finance", "kb-tax"] }),
      "UTC",
    );
    expect(pinned.knowledge_base_ids).toEqual(["kb-finance", "kb-tax"]);
    expect(toOctopCreateBody(pinned).knowledge_base_ids).toEqual([
      "kb-finance",
      "kb-tax",
    ]);
  });

  it("defaults a new job to a closed selection", () => {
    const values = buildDefaultFormValues("UTC") as CronJobFormValues;

    expect(values.knowledge_base_ids).toEqual([]);
    expect(toOctopCreateBody(values).knowledge_base_ids).toEqual([]);
  });

  it("defaults a new job to agent task type", () => {
    const values = buildDefaultFormValues("UTC") as CronJobFormValues;

    expect(values.task_type).toBe("agent");
  });
});
