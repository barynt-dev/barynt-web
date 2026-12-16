import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { SWITCH_COLORS, Switch } from "@/components/ui/atoms/Switch/Switch";

const render = (props: Partial<Parameters<typeof Switch>[0]> = {}) =>
  renderToStaticMarkup(
    <Switch checked={false} onChange={() => {}} label="Mail" {...props} />,
  );

describe("Switch", () => {
  it("is a real checkbox announced as a switch, with its label", () => {
    const html = render({ checked: true, id: "s1" });
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('id="s1"');
    expect(html).toContain("Mail");
  });

  it("uses the primary accent unless told otherwise", () => {
    expect(render()).not.toContain("data-color");
    expect(render({ color: "primary" })).not.toContain("data-color");
  });

  it("marks every other accent for the styles", () => {
    for (const color of SWITCH_COLORS.filter((c) => c !== "primary")) {
      expect(render({ color })).toContain(`data-color="${color}"`);
    }
  });

  it("marks a disabled switch and disables the checkbox", () => {
    const html = render({ disabled: true });
    expect(html).toContain("data-disabled");
    expect(html).toContain("disabled");
  });
});
