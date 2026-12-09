/**
 * What an issue print holds: the parts after the details, each on or off.
 * Chosen in the print preview and kept in this browser, so ⌘P prints the
 * same way.
 */

export const PRINT_SECTIONS = [
  "description",
  "related",
  "attachments",
  "comments",
  "activity",
] as const;
export type PrintSection = (typeof PRINT_SECTIONS)[number];

export interface PrintOptions {
  sections: Record<PrintSection, boolean>;
}

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  sections: {
    description: true,
    related: true,
    attachments: true,
    comments: true,
    activity: true,
  },
};

const STORAGE_KEY = "barynt:issue-print";

/** Reads stored options; anything missing or unknown falls back to the
 *  default, so an older or broken entry never breaks a print. */
export function parsePrintOptions(raw: string | null): PrintOptions {
  if (!raw) return DEFAULT_PRINT_OPTIONS;
  let stored: unknown;
  try {
    stored = JSON.parse(raw);
  } catch {
    return DEFAULT_PRINT_OPTIONS;
  }
  if (!stored || typeof stored !== "object") return DEFAULT_PRINT_OPTIONS;
  const { sections } = stored as Partial<Record<keyof PrintOptions, unknown>>;
  const storedSections =
    sections && typeof sections === "object"
      ? (sections as Record<string, unknown>)
      : {};
  return {
    sections: Object.fromEntries(
      PRINT_SECTIONS.map((section) => [
        section,
        typeof storedSections[section] === "boolean"
          ? storedSections[section]
          : DEFAULT_PRINT_OPTIONS.sections[section],
      ]),
    ) as Record<PrintSection, boolean>,
  };
}

export function loadPrintOptions(): PrintOptions {
  try {
    return parsePrintOptions(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_PRINT_OPTIONS;
  }
}

export function savePrintOptions(options: PrintOptions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(options));
  } catch {
    // Private mode or full storage: the print still runs, just unsaved.
  }
}

/** A text as a CSS string literal, for `content:` in the page margins. */
export function cssString(text: string) {
  return `"${text.replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]+/g, " ")}"`;
}
