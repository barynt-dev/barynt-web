import { describe, expect, it } from "bun:test";
import { parseFrameMessage } from "@/lib/plugins/bridge";
import { validateManifest } from "@/lib/plugins/manifest";
import { actionIcon, parseActionResult } from "@/lib/plugins/plugin-actions";

// Plugins' actions (BARY-152): what an action's answer may be, where it
// may show, how the frame reports it.

describe("an action's answer", () => {
  it("keeps a message, a tone, refresh and a panel", () => {
    expect(
      parseActionResult({
        message: "  Pipeline #2290 started ",
        tone: "success",
        refresh: true,
        openPanel: "review",
        html: "<b>x</b>",
      }),
    ).toEqual({
      message: "Pipeline #2290 started",
      tone: "success",
      refresh: true,
      openPanel: "review",
    });
  });

  it("drops what it can't use", () => {
    expect(
      parseActionResult({
        message: "x".repeat(500),
        tone: "rainbow",
        refresh: "yes",
        openPanel: "../x",
      }),
    ).toEqual({ message: "x".repeat(120) });
    for (const input of [null, "done", [1], 42])
      expect(parseActionResult(input)).toEqual({});
  });

  it("can open a validated issue-panel dialog instead of finishing with a toast", () => {
    const dialog = {
      panel: "development",
      view: "start",
      title: "Start workflow",
      size: "lg" as const,
      height: "full" as const,
      data: { source: "issue-menu" },
    };
    expect(parseActionResult({ dialog })).toEqual({ dialog });
    expect(
      parseActionResult({ dialog: { ...dialog, panel: "../other" } }),
    ).toEqual({});
    expect(
      parseActionResult({ dialog: { ...dialog, view: "https://example.com" } }),
    ).toEqual({});
    expect(
      parseActionResult({ dialog: { ...dialog, data: "x".repeat(9000) } }),
    ).toEqual({});
  });

  it("may ask to pick one of a few first (BARY-238)", () => {
    expect(
      parseActionResult({
        pick: {
          title: "Which repository?",
          icon: "lucide:made-up",
          options: [
            { id: "acme/web", label: "acme/web", hint: "Default" },
            { id: "", label: "no id" },
            { id: "acme/api", label: "acme/api", extra: 1 },
          ],
        },
      }),
    ).toEqual({
      pick: {
        title: "Which repository?",
        options: [
          { id: "acme/web", label: "acme/web", hint: "Default" },
          { id: "acme/api", label: "acme/api" },
        ],
      },
    });
    // Nothing to pick from, or no question: no pick.
    expect(parseActionResult({ pick: { title: "x", options: [] } })).toEqual(
      {},
    );
    expect(
      parseActionResult({ pick: { options: [{ id: "a", label: "a" }] } }),
    ).toEqual({});
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: `${i}`,
      label: `${i}`,
    }));
    expect(
      parseActionResult({ pick: { title: "x", options: many } }).pick?.options,
    ).toHaveLength(20);
  });

  it("may ask Barynt to copy a text or open an https address (BARY-230)", () => {
    expect(
      parseActionResult({
        copy: "ada/web-42-cookie",
        open: "https://github.com/acme/web/compare/main...ada/web-42?expand=1",
      }),
    ).toEqual({
      copy: "ada/web-42-cookie",
      open: "https://github.com/acme/web/compare/main...ada/web-42?expand=1",
    });
    for (const open of [
      "http://github.com/x",
      "javascript:alert(1)",
      "https://user:pw@github.com/",
      `https://x.dev/${"a".repeat(2000)}`,
    ])
      expect(parseActionResult({ open })).toEqual({});
    expect(parseActionResult({ copy: "x".repeat(501) })).toEqual({});
    expect(parseActionResult({ copy: "" })).toEqual({});
  });

  it("comes back with its run's number", () => {
    expect(
      parseFrameMessage({
        type: "actionDone",
        seq: 7,
        ok: true,
        result: { message: "ok" },
      }),
    ).toEqual({
      type: "actionDone",
      seq: 7,
      ok: true,
      result: { message: "ok" },
    });
    expect(
      parseFrameMessage({
        type: "actionDone",
        seq: 7,
        ok: false,
        result: "e".repeat(900),
      }),
    ).toEqual({
      type: "actionDone",
      seq: 7,
      ok: false,
      result: "e".repeat(300),
    });
    expect(parseFrameMessage({ type: "actionDone", seq: "7" })).toBeNull();
  });

  it("shows only icons Barynt has", () => {
    expect(actionIcon("lucide:rocket")).toBe("lucide:rocket");
    expect(actionIcon("lucide:skull")).toBeNull();
    expect(actionIcon("mdi:rocket")).toBeNull();
    expect(actionIcon(undefined)).toBeNull();
  });
});

describe("actions in the manifest", () => {
  const manifest = (actions: unknown[]) =>
    validateManifest({
      id: "acme-ci",
      name: "Acme CI",
      version: "1.0.0",
      minBaryntVersion: "0.1.0",
      author: "Acme",
      description: { short: "CI." },
      license: "MIT",
      kind: "sandbox",
      levels: ["project"],
      capabilities: ["ui:action"],
      network: [],
      contributes: { actions },
    });

  it("say where they show and what to ask first", () => {
    expect(
      manifest([
        {
          id: "close",
          title: "Close merge request",
          where: ["issueMenu", "cardMenu"],
          confirm: "It's closed in GitLab.",
          danger: true,
        },
      ]).ok,
    ).toBe(true);
    expect(manifest([{ id: "x", title: "X", where: ["toolbar"] }]).ok).toBe(
      false,
    );
    // In no menu: only its issue panel starts it (BARY-238).
    expect(manifest([{ id: "x", title: "X", where: [] }]).ok).toBe(true);
  });

  it("may ask to fill in a form first, checked (BARY-238)", () => {
    const parsed = parseActionResult({
      form: {
        title: "Create branch",
        submitLabel: "Create",
        fields: [
          {
            id: "name",
            label: "Name",
            type: "text",
            value: "x",
            mono: true,
            required: true,
          },
          {
            id: "base",
            label: "From",
            type: "select",
            options: [{ id: "main", label: "main" }],
          },
          { id: "empty", label: "Nothing", type: "select", options: [] },
          { id: "1bad", label: "Bad id", type: "text" },
        ],
      },
    });
    expect(parsed.form?.fields.map((f) => f.id)).toEqual(["name", "base"]);
    expect(parsed.form?.fields[0]).toMatchObject({
      mono: true,
      required: true,
    });
    // A confirmation: no fields, in red.
    expect(
      parseActionResult({
        form: { title: "Delete?", fields: [], danger: true },
      }).form,
    ).toEqual({ title: "Delete?", fields: [], danger: true });
    expect(parseActionResult({ form: { fields: [] } })).toEqual({});
  });

  it("keeps a form's checks and what follows another field (BARY-238)", () => {
    const [name, base] =
      parseActionResult({
        form: {
          title: "Create branch",
          fields: [
            {
              id: "name",
              label: "Name",
              type: "text",
              invalid: [
                { pattern: "\\s", message: "No spaces" },
                // Doesn't compile: dropped, not run.
                { pattern: "(", message: "Broken" },
              ],
              taken: { values: ["main"], message: "Taken" },
              dependsOn: "repo",
              per: { "acme/web": { taken: ["main", "dev"] } },
            },
            {
              id: "base",
              label: "From",
              type: "select",
              // Options only per repository.
              dependsOn: "repo",
              per: {
                "acme/web": {
                  options: [{ id: "main", label: "main", hint: "Default" }],
                },
              },
            },
          ],
        },
      }).form?.fields ?? [];
    expect(name).toMatchObject({
      invalid: [{ pattern: "\\s", message: "No spaces" }],
      taken: { values: ["main"], message: "Taken" },
      dependsOn: "repo",
      per: { "acme/web": { taken: ["main", "dev"] } },
    });
    expect(name.invalid).toHaveLength(1);
    expect(base.per?.["acme/web"]?.options).toEqual([
      { id: "main", label: "main", hint: "Default" },
    ]);
  });
});
