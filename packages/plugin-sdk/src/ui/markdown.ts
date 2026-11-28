import MarkdownIt from "markdown-it";
import { type Child, el, type Field, kitText, styled } from "./core";
import { tabs } from "./data";
import { textArea } from "./inputs";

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
    Parameters<typeof textArea>[0] & { actions?: Child[] },
): Field<string> & { select(start: number, end: number): void } {
  const field = textArea(options);
  const input = field.el.querySelector("textarea");
  const preview = el("div", "bui-markdown bui-markdown-preview");
  const updatePreview = () => {
    if (field.value.trim()) render(preview, field.value, options);
    else preview.textContent = kitText("markdownEmpty");
  };
  const control = tabs({
    label: options.label,
    actions: options.actions,
    tabs: [
      { id: "write", label: kitText("markdownWrite"), content: field.el },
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
    },
    focus,
    select(start, end) {
      focus();
      input?.setSelectionRange(start, end);
    },
  };
}
