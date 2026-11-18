import { describe, expect, it } from "vitest";

import { toWorkspaceRelativePath } from "./workspacePath";

describe("toWorkspaceRelativePath", () => {
  it("strips the agent home marker of the current data root", () => {
    expect(
      toWorkspaceRelativePath("/home/wally/.metactl/agents/main/hello.py", "main"),
    ).toBe("/hello.py");
    expect(
      toWorkspaceRelativePath(
        "C:\\Users\\wally\\.metactl\\agents\\main\\generated\\a.pptx",
        "main",
      ),
    ).toBe("/generated/a.pptx");
  });

  it("keeps unknown absolute paths untouched", () => {
    expect(toWorkspaceRelativePath("/tmp/x/a.png", "main")).toBe("/tmp/x/a.png");
  });
});
