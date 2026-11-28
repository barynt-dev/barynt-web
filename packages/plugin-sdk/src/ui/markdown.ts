import MarkdownIt from "markdown-it";
import { type Child, el, type Field, kitText, styled } from "./core";
import { tabs } from "./data";
import type { IconName } from "./icons";
import { button, textArea } from "./inputs";

const parser = new MarkdownIt({ html: false, linkify: true, breaks: true });
// Keep previews local, including when the Markdown contains remote images.
parser.renderer.rules.image = (tokens, index) =>
  parser.utils.escapeHtml(tokens[index].content);

parser.core.ruler.after("inline", "task_list", (state) => {
  for (const [index, token] of state.tokens.entries()) {
    if (
      token.type !== "inline" ||
      state.tokens[index - 2]?.type !== "list_item_open"
    )
      continue;
    const first = token.children?.[0];
    if (first?.type !== "text") continue;
    const marker = /^\[([ xX])\](?=\s)/.exec(first.content);
    if (!marker) continue;
    const checkbox = new state.Token("task_checkbox", "input", 0);
    checkbox.meta = { checked: marker[1] !== " " };
    first.content = first.content.slice(marker[0].length);
    token.children?.unshift(checkbox);
  }
});
parser.renderer.rules.task_checkbox = (tokens, index) =>
  tokens[index].meta?.checked
    ? '<input type="checkbox" checked disabled>'
    : '<input type="checkbox" disabled>';

type MarkdownContext = { baseUrl?: string };

function render(target: HTMLElement, source: string, context: MarkdownContext) {
  const template = el("template");
  template.innerHTML = parser.render(source);
  for (const link of template.content.querySelectorAll("a")) {
    const href = link.getAttribute("href");
    try {
      if (!href) throw new Error("Missing URL");
      const url = new URL(href, context.baseUrl);
      if (!["https:", "http:", "mailto:"].includes(url.protocol))
        throw new Error("Unsupported URL");
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } catch {
      link.replaceWith(...link.childNodes);
    }
  }
  target.replaceChildren(template.content);
}

/** Formats Markdown supplied by a user without enabling embedded HTML. */
export function markdown(
  options: MarkdownContext & { text: string },
): HTMLElement {
  styled();
  const node = el("div", "bui-markdown");
  render(node, options.text, options);
  return node;
}

/** A Markdown field with a local preview and editable source. */
export function markdownEditor(
  options: MarkdownContext &
    Parameters<typeof textArea>[0] & {
      actions?: Child[];
      formatting?: "compact";
    },
): Field<string> & {
  select(start: number, end: number): void;
  insert(text: string): void;
} {
  const field = textArea(options);
  const input = field.el.querySelector("textarea");
  const preview = el("div", "bui-markdown bui-markdown-preview");
  const toolbar = el("div", "bui-markdown-toolbar");
  toolbar.setAttribute("role", "group");
  toolbar.setAttribute("aria-label", kitText("markdownFormatting"));
  const controls: HTMLButtonElement[] = [];
  const updatePreview = () => {
    if (field.value.trim()) render(preview, field.value, options);
    else preview.textContent = kitText("markdownEmpty");
  };
  const control = tabs({
    label: options.label,
    actions: options.actions,
    tabs: [
      {
        id: "write",
        label: kitText("markdownWrite"),
        content: el("div", undefined, toolbar, field.el),
      },
      { id: "preview", label: kitText("markdownPreview"), content: preview },
    ],
    onChange: (mode) => {
      if (mode === "preview") updatePreview();
    },
  });
  control.classList.add("bui-markdown-editor");
  const focus = () => {
    if (field.el.closest("[hidden]")) control.selectTab("write");
    field.focus();
  };
  function replaceRange(
    start: number,
    end: number,
    text: string,
    from = text.length,
    to = from,
  ) {
    if (!input || input.disabled) return;
    focus();
    input.setRangeText(text, start, end);
    input.setSelectionRange(start + from, start + to);
    options.onInput?.(input.value);
  }

  const wrap = (marker: string) => {
    if (!input) return;
    const { selectionStart: start, selectionEnd: end, value } = input;
    const selected = value.slice(start, end);
    if (
      start >= marker.length &&
      value.slice(start - marker.length, start) === marker &&
      value.slice(end, end + marker.length) === marker
    ) {
      replaceRange(
        start - marker.length,
        end + marker.length,
        selected,
        0,
        selected.length,
      );
    } else {
      replaceRange(
        start,
        end,
        `${marker}${selected}${marker}`,
        marker.length,
        marker.length + selected.length,
      );
    }
  };

  const prefixLines = (prefix: (index: number) => string) => {
    if (!input) return;
    const { selectionStart, selectionEnd, value } = input;
    const start =
      selectionStart === 0
        ? 0
        : value.lastIndexOf("\n", selectionStart - 1) + 1;
    const boundary = value.indexOf(
      "\n",
      selectionEnd > selectionStart && value[selectionEnd - 1] === "\n"
        ? selectionEnd - 1
        : selectionEnd,
    );
    const end = boundary === -1 ? value.length : boundary;
    const lines = value.slice(start, end).split("\n");
    const remove = lines.every((line, index) => line.startsWith(prefix(index)));
    const changed = lines
      .map((line, index) =>
        remove ? line.slice(prefix(index).length) : prefix(index) + line,
      )
      .join("\n");
    if (selectionStart === selectionEnd) {
      const offset = Math.max(
        0,
        selectionStart - start + (remove ? -1 : 1) * prefix(0).length,
      );
      replaceRange(start, end, changed, offset);
    } else {
      replaceRange(start, end, changed, 0, changed.length);
    }
  };

  const link = () => {
    if (!input) return;
    const { selectionStart: start, selectionEnd: end, value } = input;
    const label = value.slice(start, end).replace(/[\\[\]]/g, "\\$&");
    replaceRange(
      start,
      end,
      `[${label}](https://)`,
      label.length + 3,
      label.length + 11,
    );
  };

  const tool = (name: IconName, label: string, onClick: () => void) => {
    const node = button({
      label,
      icon: name,
      iconOnly: true,
      size: "sm",
      variant: "ghost",
      onClick,
    });
    controls.push(node);
    return node;
  };
  const compact = options.formatting === "compact";
  toolbar.append(
    el(
      "div",
      undefined,
      tool("bold", kitText("markdownBold"), () => wrap("**")),
      tool("italic", kitText("markdownItalic"), () => wrap("_")),
      !compact &&
        tool("strikethrough", kitText("markdownStrike"), () => wrap("~~")),
      tool("code", kitText("markdownCode"), () => wrap("`")),
    ),
    el(
      "div",
      undefined,
      !compact &&
        tool("heading", kitText("markdownHeading"), () =>
          prefixLines(() => "## "),
        ),
      tool("list", kitText("markdownList"), () => prefixLines(() => "- ")),
      !compact &&
        tool("list-ordered", kitText("markdownNumberedList"), () =>
          prefixLines((i) => `${i + 1}. `),
        ),
      !compact &&
        tool("list-checks", kitText("markdownChecklist"), () =>
          prefixLines(() => "- [ ] "),
        ),
      !compact &&
        tool("quote", kitText("markdownQuote"), () => prefixLines(() => "> ")),
    ),
    el("div", undefined, tool("link", kitText("markdownLink"), link)),
  );
  input?.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey)
      return;
    switch (event.key.toLowerCase()) {
      case "b":
        event.preventDefault();
        wrap("**");
        break;
      case "i":
        event.preventDefault();
        wrap("_");
        break;
      case "k":
        event.preventDefault();
        link();
        break;
    }
  });
  return {
    el: control,
    get value() {
      return field.value;
    },
    set value(value) {
      field.value = value;
      if (preview.isConnected && !preview.closest("[hidden]")) updatePreview();
    },
    get disabled() {
      return field.disabled;
    },
    set disabled(disabled) {
      field.disabled = disabled;
      for (const tool of controls) tool.disabled = disabled;
    },
    focus,
    insert(text) {
      if (input) replaceRange(input.selectionStart, input.selectionEnd, text);
    },
    select(start, end) {
      focus();
      input?.setSelectionRange(start, end);
    },
  };
}
