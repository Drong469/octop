import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "antd";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { ModelListEditor } from "./ModelListEditor";
import type { ProviderModel, ProviderRow } from "../../useProviders";

function renderEditor(
  models: ProviderModel[],
  onCommitModels?: (models: ProviderModel[]) => void,
  initialEditingModelId?: string | null,
) {
  const provider: ProviderRow = {
    id: 1,
    name: "mindie",
    kind: "openai",
    base_url: "http://10.0.0.8/v1",
    api_key: "sk-test",
    models,
    note: null,
    enabled: true,
  };
  return render(
    <App>
      <ModelListEditor
        provider={provider}
        models={models}
        onModelsChange={vi.fn()}
        onCommitModels={onCommitModels}
        canTest={false}
        initialEditingModelId={initialEditingModelId}
      />
    </App>,
  );
}

/** Minimal parent that owns the model list, the way the real panels do. */
function StatefulEditor({ initial }: { initial: ProviderModel[] }) {
  const [models, setModels] = useState(initial);
  const provider: ProviderRow = {
    id: 1,
    name: "mindie",
    kind: "openai",
    base_url: "http://10.0.0.8/v1",
    api_key: "sk-test",
    models,
    note: null,
    enabled: true,
  };
  return (
    <ModelListEditor
      provider={provider}
      models={models}
      onModelsChange={setModels}
      canTest={false}
    />
  );
}

describe("ModelListEditor", () => {
  // jsdom does not implement scrollIntoView; the editor calls it when a row is
  // opened for editing, so every test that clicks 编辑 needs this stub.
  beforeAll(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it("orders enabled models first on entry and freezes that order afterwards", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <App>
        <StatefulEditor
          initial={[
            { id: "a", name: "Model A", enabled: true },
            { id: "b", name: "Model B", enabled: false },
            { id: "c", name: "Model C", enabled: true },
          ]}
        />
      </App>,
    );

    const order = () =>
      Array.from(
        container.querySelectorAll('[class*="modelListItemName"]'),
      ).map((node) => node.textContent ?? "");

    expect(order()).toEqual(["Model A", "Model C", "Model B"]);

    const switches = container.querySelectorAll('[class*="modelToggle"]');
    expect(switches).toHaveLength(3);
    await user.click(switches[2] as HTMLElement);

    // 只在进入时排序：启用状态变化不应让行当场跳位
    expect(order()).toEqual(["Model A", "Model C", "Model B"]);
  });

  it("commits an edited model right away when a commit handler is given", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const onCommit = vi.fn();
    renderEditor(
      [{ id: "qwen", name: "Qwen", enabled: true, input: ["text"] }],
      onCommit,
    );

    await user.click(screen.getByRole("button", { name: "models.editModel" }));
    const nameInput = await screen.findByDisplayValue("Qwen");
    await user.clear(nameInput);
    await user.type(nameInput, "Qwen2");
    await user.click(screen.getByRole("button", { name: "models.saveEdit" }));

    await waitFor(() => expect(onCommit).toHaveBeenCalledTimes(1));
    expect(onCommit.mock.calls[0][0]).toEqual([
      expect.objectContaining({ id: "qwen", name: "Qwen2" }),
    ]);
  });

  it("opens straight into the requested model's edit form", async () => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    renderEditor(
      [
        { id: "qwen", name: "Qwen", enabled: true, input: ["text"] },
        { id: "glm", name: "GLM", enabled: true, input: ["text"] },
      ],
      undefined,
      "glm",
    );

    // 不用点行内按钮，进来就是编辑态，且填的是被点的那一行。
    expect(await screen.findByDisplayValue("GLM")).toBeInTheDocument();
    expect(screen.getByDisplayValue("glm")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "models.saveEdit" }),
    ).toBeInTheDocument();
  });

  it("re-opens the same model when the request repeats", async () => {
    const scrollSpy = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollSpy;
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const models = [
      { id: "qwen", name: "Qwen", enabled: true, input: ["text"] },
    ];
    const provider: ProviderRow = {
      id: 1,
      name: "mindie",
      kind: "openai",
      base_url: "http://10.0.0.8/v1",
      api_key: "sk-test",
      models,
      note: null,
      enabled: true,
    };
    const view = render(
      <App>
        <ModelListEditor
          provider={provider}
          models={models}
          onModelsChange={vi.fn()}
          canTest={false}
          initialEditingModelId="qwen"
          focusNonce={1}
        />
      </App>,
    );

    expect(await screen.findByDisplayValue("Qwen")).toBeInTheDocument();
    const before = scrollSpy.mock.calls.length;
    expect(before).toBeGreaterThan(0);

    // 同一个模型再点一次：nonce +1，表单重新填、滚动重新触发。
    view.rerender(
      <App>
        <ModelListEditor
          provider={provider}
          models={models}
          onModelsChange={vi.fn()}
          canTest={false}
          initialEditingModelId="qwen"
          focusNonce={2}
        />
      </App>,
    );

    await waitFor(() =>
      expect(scrollSpy.mock.calls.length).toBeGreaterThan(before),
    );
    expect(screen.getByDisplayValue("Qwen")).toBeInTheDocument();
  });

  it("stays local when no commit handler is given", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    renderEditor([
      { id: "qwen", name: "Qwen", enabled: true, input: ["text"] },
    ]);

    await user.click(screen.getByRole("button", { name: "models.editModel" }));
    const nameInput = await screen.findByDisplayValue("Qwen");
    await user.clear(nameInput);
    await user.type(nameInput, "Qwen2");
    await user.click(screen.getByRole("button", { name: "models.saveEdit" }));

    expect(
      await screen.findByRole("button", { name: "models.editModel" }),
    ).toBeInTheDocument();
  });
});
