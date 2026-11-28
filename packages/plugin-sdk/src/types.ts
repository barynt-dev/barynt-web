// What a plugin gets from Barynt and sends to it — the shapes of the host
// bridge's methods (`docs/dev/plugins-host-api.md`). Kept to the fields a plugin
// is likely to use; the objects carry more.

/** Where a plugin's frame runs. */
/** Where a plugin's settings are: the person's own, the project's (the
 *  frame's), or the workspace's. */
export type SettingsLevel = "personal" | "project" | "workspace";

/** The small editing surface the host places over a plugin field. */
export type EditorBounds = {
  x: number;
  y: number;
  width: number;
  clipTop: number;
  clipBottom: number;
};
export type EditorReferenceSide = "old" | "new";
export type EditorReferenceRange = { from: number; to: number };
export type EditorReferenceChoice = {
  id: string;
  label: string;
  sides: EditorReferenceSide[];
};
export type EditorReferences = {
  choices: EditorReferenceChoice[];
  selected?: string;
  side?: EditorReferenceSide;
  line?: number;
  more?: boolean;
};
export type EditorReferenceSelection = {
  id: string;
  side: EditorReferenceSide;
  lines?: EditorReferenceRange;
};

export type EditorCommand =
  | { kind: "focus" | "end" }
  | { kind: "set" | "insert" | "code"; value: string }
  | { kind: "disabled"; value: boolean }
  | { kind: "references"; value: EditorReferences }
  | { kind: "referenceResult"; value: string | null };

export type EditorNotice =
  | { kind: "ready" | "escape" }
  | { kind: "change"; value: string }
  | { kind: "slash"; id: string }
  | { kind: "height"; value: number }
  | { kind: "referencePick"; selection: EditorReferenceSelection }
  | { kind: "referenceMore" };

export interface EditorConnection {
  position(bounds: EditorBounds | null): void;
  command(command: EditorCommand): void;
  close(): void;
}

export type EditorSlashCommand = {
  id: string;
  label: string;
  keywords?: string[];
};

export type MountMarkdownEditor = (
  options: {
    label: string;
    placeholder?: string;
    value: string;
    slashCommands?: EditorSlashCommand[];
  },
  callback: (notice: EditorNotice) => void,
) => EditorConnection;

/** The supported widths of a plugin window. */
export type ModalSize = "sm" | "md" | "lg" | "xl" | "full";

/** The supported height override of a plugin window. */
export type ModalHeight = "full";

/** A window of Barynt's over the page, with a frame of the plugin in it
 *  (`openModal`) — as wide as `size` says, on a phone a sheet. */
export interface ModalOptions {
  /** Which of your views it shows — `context.modal.view` there. */
  view: string;
  /** Its title, in Barynt's head over it. */
  title: string;
  /** What that view needs — JSON, up to 8 KB: `context.modal.data`. */
  data?: unknown;
  /** `sm` 420px, `md` 560px (default), `lg` 760px, `xl` 1120px, or
   *  `full` for the available width. */
  size?: ModalSize;
  /** Use the available viewport height instead of growing with the content. */
  height?: ModalHeight;
}

/** A file to save (`download`): its name, and what's in it — text, or
 *  base64 for anything else. Up to 20 MB. */
export interface DownloadFile {
  name: string;
  /** Its media type — `text/plain` by default. */
  type?: string;
  text?: string;
  base64?: string;
}

export interface Context {
  /** Which of its views or pages this frame is for. */
  slot: {
    kind:
      | "projectView"
      | "page"
      | "widget"
      | "block"
      | "issuePanel"
      | "badges"
      | "actions"
      | "settings";
    id: string;
  };
  /** In an issue panel: the issue it's about — `api.issues.get(issueId)`. */
  issueId?: string;
  /** In an issue panel opened from a board's badge: the part of it the
   *  badge asked for (its `section`) — unfold that one. */
  focus?: string;
  /** In a window a frame of the plugin opened (`openModal`): which of its
   *  views to show, and what it passed along. */
  modal?: { view: string; data?: unknown };
  workspaceId: string;
  /** `null` for a workspace's plugin. */
  projectId: string | null;
  /** The person's language, e.g. `de`. */
  locale: string;
  /** A building block's own settings, as the widget's builder set them. */
  config?: Record<string, string | number | boolean>;
}

/**
 * What a building block shows, for Barynt to draw like its own blocks
 * (`registerBlock`). Texts are cut to 200 characters, lists and bars to 20,
 * links to `http(s)`, colours to a `#hex` or a `var(--token)`.
 */
export type BlockData =
  | {
      kind: "kpi";
      value: string | number;
      label: string;
      trend?: { text: string; good?: boolean };
    }
  | {
      kind: "list";
      items: { title: string; meta?: string; href?: string }[];
      /** Shown when there are no items. */
      empty?: string;
    }
  | { kind: "bars"; bars: { label: string; value: number; color?: string }[] }
  | { kind: "progress"; value: number; max?: number; label?: string };

/** An issue a board shows, as `registerBadges` gets it: always id and
 *  reference; with `issues:read` confirmed, what the card shows too. */
export interface BadgeIssue {
  id: string;
  /** `PREFIX-123`. */
  ref: string;
  title?: string;
  priority?: number;
  dueDate?: string | null;
  /** When it was created, ISO. */
  created?: string;
}

/** The icons a badge may carry — Barynt's own, nothing is loaded. */
export type BadgeIcon =
  | "clock"
  | "timer"
  | "calendar"
  | "check"
  | "circle-check"
  | "circle-x"
  | "triangle-alert"
  | "info"
  | "flag"
  | "star"
  | "bug"
  | "zap"
  | "lock"
  | "eye"
  | "link"
  | "user"
  | "message-square"
  | "git-pull-request"
  | "git-merge"
  | "git-branch"
  | "rocket"
  | "play"
  | "pencil"
  | "trash"
  | "rows-2"
  | "columns-2"
  | "package";

export type BadgeTone =
  | "neutral"
  | "primary"
  | "purple"
  | "info"
  | "success"
  | "warning"
  | "danger";

/** A step of a row's pipeline — a build, a review, a check. */
export type StepState =
  | "success"
  | "running"
  | "warning"
  | "danger"
  | "pending";

/** What a row across the card is made of, in the order you choose — Barynt
 *  draws each part. Two ways, mixed as you like: **building blocks** for
 *  the usual things (`steps`, `status`, `progress`, `sparkline`, `date`,
 *  `label`, `avatar`, `chip`, `link`), and **free layout** — `group`s of
 *  `text`, `icon`, `dot`, `image` — for anything else. Up to 24 parts,
 *  groups 3 deep, two lines at most (`break`). */
export type RowPart =
  | {
      type: "group";
      direction?: "row" | "column";
      /** Space between children, a step of Barynt's scale (0–3). */
      gap?: 0 | 1 | 2 | 3;
      align?: "start" | "center" | "end";
      justify?: "start" | "between" | "end";
      /** Takes the room left in its line. */
      grow?: boolean;
      padding?: 0 | 1 | 2;
      background?: BadgeTone | "subtle";
      border?: boolean;
      radius?: "sm" | "md" | "pill";
      children: RowPart[];
    }
  | { type: "icon"; icon: BadgeIcon; tone?: BadgeTone }
  | {
      type: "text";
      /** Up to 40 characters. */
      text: string;
      tone?: BadgeTone | "subtle";
      size?: "xs" | "sm" | "base";
      /** In the monospace font — a number, a hash. */
      mono?: boolean;
      strong?: boolean;
      italic?: boolean;
    }
  | { type: "dot"; tone?: BadgeTone }
  | {
      type: "image";
      /** `data:image/png|jpeg|webp;base64,…`, up to 24 kB — draw it on a
       *  canvas and `toDataURL()`. No SVG, no address. */
      src: string;
      alt: string;
      /** Up to 64 × 32 px. */
      width: number;
      height: number;
      rounded?: boolean;
    }
  | { type: "chip"; text: string; tone?: BadgeTone }
  | {
      type: "label";
      name: string;
      /** A palette name (`"teal"`) or a `#hex`. */
      color: string;
    }
  | { type: "avatar"; name: string }
  | { type: "steps"; steps: StepState[] }
  | { type: "progress"; value: number; max: number }
  | { type: "sparkline"; values: number[]; tone?: BadgeTone }
  /** Shown in the person's language: "in 3 days", "13 Nov". */
  | { type: "date"; date: string; format?: "relative" | "short" }
  /** `https` only; opens in a new tab, not the issue. */
  | { type: "link"; text: string; href: string }
  | { type: "status"; status: "success" | "danger" | "warning" | "pending" }
  /** Pushes what follows to its line's right end. */
  | { type: "spacer" }
  /** A thin upright line between what's before and after it. */
  | { type: "divider" }
  /** Starts the row's second line. */
  | { type: "break" };

/** On a card or row: a small chip (up to 3 per issue, `text` up to 24
 *  characters) — or, `kind: "row"`, a line across the card made of `parts`
 *  (up to 2 per issue). */
export interface Badge {
  /** Which of your `contributes.issueBadges` — what people can hide. */
  badge: string;
  kind?: "chip" | "row";
  /** A chip's text. A row's summary — shown where there's no room for the
   *  row (the list) and read out; without it, the row's texts. */
  text?: string;
  icon?: BadgeIcon;
  tone?: BadgeTone;
  /** Up to 120 characters. */
  tooltip?: string;
  /** A row's parts, left to right. */
  parts?: RowPart[];
  /** A row's click opens the issue at this one of your `issuePanels` —
   *  where you can draw whatever you like. */
  panel?: string;
  /** …and asks the panel to show this part of it: its `context.focus`. */
  section?: string;
}

/** What an action answers — all of it optional. */
export interface ActionResult {
  /** Shown as a toast, up to 120 characters. */
  message?: string;
  tone?: BadgeTone;
  /** Load the page's data again — the action changed something. */
  refresh?: boolean;
  /** Open this one of your issue panels in the issue. */
  openPanel?: string;
  /** Opens a dialog rendered by one of this plugin’s issue panels. */
  dialog?: ModalOptions & { panel: string };
  /** Text Barynt puts on the clipboard, up to 500 characters — your frame
   *  can't, it's hidden. */
  copy?: string;
  /** An `https` address Barynt opens in a new tab. */
  open?: string;
  /** Ask first: Barynt shows these options (up to 20) and runs the action
   *  again with the one picked as `context.choice`. */
  pick?: {
    title: string;
    options: { id: string; label: string; hint?: string }[];
    /** Before each option, as `lucide:<BadgeIcon>`. */
    icon?: string;
  };
  /** Ask to fill in a form first: Barynt shows it as a window and runs the
   *  action again with what was filled in as `context.values` (`choice`
   *  kept). Without fields and with `danger`, it's a confirmation. */
  form?: ActionForm;
}

/** A form an action asks to fill in (up to 8 fields). */
export interface ActionForm {
  title: string;
  description?: string;
  fields: {
    id: string;
    label: string;
    type: "text" | "select";
    value?: string;
    /** `select`: what to pick from — `hint` a note on the right
     *  ("Default"); past six, the menu has a search. */
    options?: { id: string; label: string; hint?: string }[];
    hint?: string;
    required?: boolean;
    /** Shown as code — a branch's name, say (a select's options too). */
    mono?: boolean;
    /** Checked as it's typed (a regular expression, `u` flag): a value
     *  matching one is wrong — its `message` shows under the field and
     *  the window doesn't go on. Check again when it runs. */
    invalid?: { pattern: string; message: string }[];
    /** Values it can't have — a name that's taken — and what to say. */
    taken?: { values: string[]; message: string };
    /** Another field — a select — this one follows: `per` that field's
     *  value, its options, what's taken and the value it starts with. */
    dependsOn?: string;
    per?: Record<
      string,
      {
        options?: { id: string; label: string; hint?: string }[];
        taken?: string[];
        value?: string;
      }
    >;
  }[];
  submitLabel?: string;
  /** It costs something: its button in red. */
  danger?: boolean;
}

/** The object Barynt hands a plugin's default export. */
export interface Host {
  call(method: string, params?: unknown): Promise<unknown>;
  readonly context: Context;
  readonly root: HTMLElement;
  /** Hands a building block's data to Barynt to draw. */
  show?(data: BlockData): void;
  /** What runs its actions. */
  serveActions?(
    handler: (
      actionId: string,
      context: {
        issueId: string | null;
        choice?: string;
        values?: Record<string, string>;
      },
    ) => ActionResult | undefined | Promise<ActionResult | undefined>,
  ): void;
  /** A message as Barynt's own toast. */
  toast?(text: string): void;
  /** A menu Barynt draws over the frame, at `anchor` (the button, in the
   *  frame's coordinates) — the picked item's id, `null` for none. */
  menu?(
    items: {
      id: string;
      label: string;
      icon?: string;
      danger?: boolean;
      selected?: boolean;
    }[],
    anchor: { x: number; y: number; width: number; height: number },
  ): Promise<string | null>;
  richTextMarkdown?: MountMarkdownEditor;
  /** An issue panel starts one of its plugin's actions for its issue. */
  startAction?(actionId: string, context?: { choice?: string }): void;
  /** Opens its own settings page in Barynt, on a level — at a part of it
   *  (its settings section's `context.focus`). */
  openSettings?(level: SettingsLevel, focus?: string): void;
  /** Scrolls Barynt's page to this far down the frame (px). */
  reveal?(top: number): void;
  /** Opens a window of Barynt's with another frame of the plugin in it. */
  openModal?(options: ModalOptions): void;
  /** Closes the window this frame is in. */
  closeModal?(): void;
  /** A back arrow in the head of the window this frame is in — `null`:
   *  none. */
  modalBack?(handler: (() => void) | null): void;
  /** Sets the window width, or restores its opening size with `null`. */
  modalSize?(size: ModalSize | null): void;
  modalHeight?(height: ModalHeight | null): void;
  /** Saves a file through Barynt — the frame may not download itself. */
  download?(file: DownloadFile): void;
  /** What saves its settings page when Barynt's Save button is pressed. */
  serveSave?(handler: () => void | Promise<void>): void;
  /** Whether its settings page has changes to save. */
  unsaved?(on: boolean): void;
  /** What answers a board's batches of issues with badges. */
  serveBadges?(
    handler: (
      issues: BadgeIssue[],
    ) => Record<string, Badge[]> | Promise<Record<string, Badge[]>>,
  ): void;
}

export interface Person {
  id: string;
  name: string;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  /** `null` for a workspace-wide label. */
  projectId: string | null;
}

export type StatusCategory =
  | "backlog"
  | "unstarted"
  | "started"
  | "completed"
  | "canceled";

export interface Issue {
  id: string;
  /** `PREFIX-123`. */
  ref: string;
  title: string;
  status: string;
  statusCategory: StatusCategory | null;
  priority: number;
  type: string;
  labels: { id: string; name: string; color: string }[];
  assignee: Person | null;
  reporter: Person;
  project: { id: string; name: string };
  /** Markdown. */
  description: string;
  created: string;
  updated: string;
  closedAt: string | null;
  dueDate: string | null;
  storyPoints: number | null;
  /** Its custom fields' values, by field key — a field without a value has
   *  no entry; a choice comes as `{ id, label }`. */
  customFields?: Record<string, unknown>;
}

export interface Comment {
  id: string;
  issueId: string;
  /** Markdown. */
  body: string;
  created: string;
}

export interface Project {
  id: string;
  name: string;
}

export interface Member {
  id: string;
  name: string;
}

export interface CustomField {
  id: string;
  key: string;
  name: string;
  type: string;
}

/** Fields an issue can be created or changed with — as in Barynt's REST
 *  API (`POST /api/v1/projects/:id/issues`, `PATCH /api/v1/issues/:id`). */
export interface IssueInput {
  title?: string;
  /** Markdown. */
  description?: string;
  status?: string;
  priority?: number;
  /** A user id, `"me"` for the person whose page it is, or `null`. */
  assignee?: string | null;
  labels?: string[];
  type?: string;
  parentId?: string | null;
  dueDate?: string | null;
  storyPoints?: number | null;
  /** Needs `fields:write` too. */
  customFields?: Record<string, unknown>;
}

/** Any JSON value — what the plugin's storage keeps. */
export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json };

/** Each method of the host bridge: what it takes and what it gives. */
/** What a plugin keeps on an issue (BARY-216): written by its server
 *  (`PUT /api/v1/issues/{id}/plugin-data/{key}`), read by its frames. */
export interface IssueDataEntry {
  key: string;
  value: Json;
  updatedAt: string;
}

export interface Methods {
  "issues.list": [
    {
      projectId?: string;
      q?: string;
      status?: string;
      cursor?: string;
      take?: number;
    },
    { issues: Issue[]; nextCursor: string | null },
  ];
  "issues.get": [{ id: string }, Issue];
  "issues.create": [IssueInput & { title: string; projectId?: string }, Issue];
  "issues.update": [IssueInput & { id: string }, { id: string }];
  "comments.list": [{ issueId: string }, Comment[]];
  "comments.create": [
    { issueId: string; body: string; parentId?: string },
    Comment,
  ];
  "labels.list": [{ projectId?: string }, Label[]];
  "projects.list": [Record<string, never>, Project[]];
  "members.list": [{ projectId?: string }, Member[]];
  "fields.list": [{ projectId?: string }, CustomField[]];
  "issueData.list": [
    { issueId?: string; issueIds?: string[] },
    Record<string, IssueDataEntry[]>,
  ];
  "issueData.set": [{ issueId: string; key: string; value: Json }, null];
  "issueData.delete": [{ issueId: string; key: string }, null];
  "storage.get": [{ key: string; personal?: boolean }, Json];
  "storage.set": [{ key: string; value: Json; personal?: boolean }, null];
  "storage.delete": [{ key: string; personal?: boolean }, null];
  "storage.list": [{ personal?: boolean }, string[]];
  "settings.get": [Record<string, never>, Record<string, Json>];
  "me.get": [
    Record<string, never>,
    {
      id: string;
      name: string;
      /** May change the plugin's settings here — manage it. */
      canManage: boolean;
    },
  ];
  "settings.set": [{ values: Record<string, Json> }, null];
  "net.fetch": [
    {
      url: string;
      method?: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
      headers?: Record<string, string>;
      body?: string;
      /** Follow one redirect to another `https` address, sent there
       *  without any credential — a download GitHub hands to its storage. */
      follow?: boolean;
      /** `person`: with the person's own account, not the place's
       *  connection — for what only a person may do. */
      as?: "person";
    },
    {
      status: number;
      headers: Record<string, string>;
      /** The body, when it's text (JSON, XML, text/*). */
      text?: string;
      /** The body, base64, when it isn't. */
      base64?: string;
    },
  ];
}

export type Method = keyof Methods;

/** Why Barynt refused a request. */
export type ErrorCode =
  | "unknown_method"
  | "invalid_params"
  | "not_active"
  | "capability_not_confirmed"
  | "forbidden"
  | "not_found"
  | "storage_full"
  | "host_not_allowed"
  | "credential_missing"
  | "upstream_failed"
  | "timeout"
  | "too_many_requests";
