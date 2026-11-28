# Plugin SDK

`@barynt/plugin-sdk` is how a sandboxed plugin talks to Barynt. You extend
its `Plugin` class, Barynt creates it and calls `onload()`; everything else
goes through the class.

> [!NOTE]
> The SDK lives in the Barynt repository (`packages/plugin-sdk`) and isn't on
> npm yet. Build it with `bun run build` there and depend on it with a
> `file:` path, as in [Your first plugin](plugins-first-plugin.md#1-the-project).
> It's bundled into your `main.js`; nothing is loaded at runtime.

```ts
import { Plugin } from "@barynt/plugin-sdk";

export default class Timeline extends Plugin {
  async onload() {
    const settings = await this.loadSettings<{ weeks: number }>();
    this.registerProjectView({
      id: "timeline",
      render: async (el) => {
        const { issues } = await this.api.issues.list({ take: 100 });
        draw(el, issues, settings.weeks);
      },
    });
  }
}
```

## Lifecycle

1. Someone opens a place the plugin fills — today, one of its project
   views. Barynt opens a **frame** for it: a sandbox of its own (see
   [Sandbox and limits](plugins-sandbox.md)).
2. Barynt creates your class (`new YourPlugin(host)`) and calls
   **`onload()`**. Set everything up there: register the views, start what
   needs starting. Errors you throw here show as the plugin's error, with a
   way to load it again.
3. The plugin runs as long as the frame is open.
4. When the frame goes away, Barynt calls **`onunload()`**. Everything you
   registered through a `register*` method is undone on its own afterwards.

There's one frame per view: two views of the same plugin are two
instances, each with its own `context`.

## The `Plugin` class

### `onload()`

```ts
abstract onload(): void | Promise<void>;
```

Required. Called once when the plugin starts. May be `async`; Barynt waits
for it before it counts the plugin as started (at most 10 seconds).

### `onunload()`

```ts
onunload(): void;
```

Optional. Called when the frame goes away. Only for what you set up yourself
without a `register*` method — the registered things are cleaned up after it
anyway.

### `api`

```ts
readonly api: Api;
```

Barynt's API, typed. See [The API object](#the-api-object) below and every
call in [Host API](plugins-host-api.md).

### `context`

```ts
readonly context: Context;
```

Where this instance runs:

| Field | Type | Meaning |
| --- | --- | --- |
| `slot` | `{ kind: "projectView" \| "page" \| "widget" \| "settings"; id: string }` | The place it fills: which of its views, pages or widgets, or its settings page. |
| `workspaceId` | `string` | The workspace. |
| `projectId` | `string \| null` | The project, or `null` for a workspace's plugin. |
| `locale` | `string` | The person's language, e.g. `de` or `en`. |

### `root`

```ts
readonly root: HTMLElement;
```

The element the frame shows. `registerProjectView` hands it to `render` too.

### `registerProjectView()`

```ts
registerProjectView(view: {
  id: string;
  render(el: HTMLElement, context: Context): void | Cleanup | Promise<void | Cleanup>;
}): void;
```

Registers one of the views from the manifest's `contributes.projectViews`.
Because each frame is for exactly one view, `render` is called right away
when this frame is for `id`, and never otherwise — so register all your
views in `onload()` and let the SDK pick. `render` may be `async` and may
return a function that undoes what it did; it runs on unload.

### `whenRendered()`

```ts
whenRendered(): Promise<void>;
```

Resolves once every view registered so far has rendered, and rejects with
the first error a `render` threw. `loadPlugin` in tests waits for it, so a
test sees the finished view; you rarely call it yourself.

### `registerPage()`

```ts
registerPage(page: { id: string; render(el, context) }): void;
```

The same for a page from `contributes.navItems`, opened from its entry in
the sidebar's "Plugins" section. A view and a page may share an `id`; each
frame is for one of them.

### `registerAction()`

```ts
registerAction(action: { id: string; run(context: { issueId, choice?, values? }): ActionResult | void }): void;
runAction(id: string, context?: { choice? }): void; // from an issue panel
openSettings(level: "personal" | "project" | "workspace", focus?: string): void;
reveal(el: HTMLElement): void; // scroll Barynt's page to a part of the frame
openModal(options: { view: string; title: string; data?: unknown; size?: ModalSize; height?: "full" }): void;
setModalSize(size: ModalSize | null): void;
setModalHeight(height: ModalHeight | null): void;
closeModal(): void; // from inside that window
```

An action from `contributes.actions`. When someone picks it, Barynt starts
a hidden frame of your plugin, runs `run` for the issue (`issueId`) and
shows what you return; the frame goes away again. It has 20 seconds.

```ts
this.registerAction({
  id: "comment-state",
  run: async ({ issueId }) => {
    const issue = await this.api.issues.get(issueId!);
    await this.api.comments.create(issue.id, `**Pipeline:** ${state(issue)}`);
    return { message: "Comment posted", tone: "success", refresh: true };
  },
});
```

| `ActionResult` | |
| --- | --- |
| `message` | a toast, up to 120 characters; without one Barynt says the action ran |
| `tone` | `neutral`, `primary`, `purple`, `info`, `success`, `warning`, `danger` |
| `refresh` | load the page's data again — you changed something |
| `openPanel` | open this one of your `issuePanels` in the issue |
| `dialog` | open a dialog on the same issue. Pass `{ panel, view, title, data?, size?, height? }`, where `panel` is a declared issue panel in this plugin |
| `copy` | text Barynt puts on the clipboard, up to 500 characters — the hidden frame can't |
| `open` | an `https` address Barynt opens in a new tab |
| `pick` | `{ title, options: [{ id, label, hint? }], icon? }` (up to 20; `icon` as `lucide:<BadgeIcon>`): ask first — Barynt shows the options and runs the action again with the one picked as `context.choice`; dismissed, nothing runs |

```ts
run: async ({ issueId, choice }) => {
  if (!choice && repos.length > 1)
    return { pick: { title: "Which repository?", options: repos.map((r) => ({ id: r, label: r })) } };
  await createBranch(issueId!, choice ?? repos[0]);
  return { message: "Branch created", tone: "success" };
},
```

Check `choice` against what you offered — it comes back from the frame
like any other input.

`form` — `{ title, description?, fields, submitLabel?, danger? }`, up to 8
fields `{ id, label, type: "text" | "select", value?, options?, hint?,
required?, mono? }` — has something filled in first: Barynt shows it as a
window and runs the action again with `context.values` (`choice` kept).
A `select` is Barynt's own dropdown: its `options` (`{ id, label, hint? }`,
up to 100) with `hint` on the right — "Default", say — and a search past
six; `mono` shows them as code, like a text field's value.

A field is checked as it's typed: `invalid: [{ pattern, message }]`
(regular expressions, `u` flag) and `taken: { values, message }` show their
message under it and hold the window back — check again in `run`. With
`dependsOn: "<a select's id>"` a field follows that select: `per[value]`
gives its `options`, what's `taken` and the `value` it starts with — the
branch to start from per repository, say. A select with one option shows
as a plain value.
Without fields and with `danger`, it's a confirmation (`values` is `{}`).

From an issue panel, `this.runAction(id, { choice })` starts one of your
actions for its issue, as if it were picked from the issue's menu — its
`pick`, `form` and answer show the same way, and `refresh` draws the panel
again. An action with `"where": []` in the manifest shows in no menu and is
only started like this — rename or delete for a row of the panel, say.

`this.openSettings(level)` opens your page in Barynt's plugin settings:
`personal` for what's the person's own (their account), `project` for the
frame's project, `workspace`. For a panel that can't show anything until
something is set — "Connect repository" there. In tests,
`host.openedSettings` lists the levels it opened.

`focus` (`a-z`, `0-9`, `-`, up to 40) names a part of that page: your
settings section gets it as `context.focus` and calls `this.reveal(el)`
for that part — Barynt scrolls its page there, waiting for the frame to
grow that far. A link "change it in the settings" from a panel lands on
the setting itself. In tests, `host.settingsFocus` holds the last one.

`this.openModal({ view, title, data?, size?, height? })` opens a window of
Barynt's over the page — a dialog, a bottom sheet on a phone — with
another frame of your plugin in it, for the same place (same `issueId`,
project and slot). Barynt draws its head with `title` and the ✕; your
frame reads `context.modal` (`{ view, data }`) and draws that view
instead of its usual one. For what doesn't fit a panel: an environment's
details and history, say. `view` is a plain name (`a-z`, `0-9`, `-`),
`data` JSON up to 8 KB; `size` is `sm` 420px, `md` 560px (default), `lg`
760px, `xl` 1120px, or `full` for the available width. Set `height: "full"` for a viewport-height dialog. Its frame fills the body and scrolls internally. On phones it fills the screen. Use
`this.setModalSize(size)` to resize the existing dialog and
`this.setModalSize(null)` to restore its opening size. Use
`this.setModalHeight("full")` for a view such as a file diff and
`this.setModalHeight(null)` to restore the opening height. From inside, `this.closeModal()` closes it, and `this.setBack(onBack)`
puts a back arrow in the window's head, left of its title — for a second
view inside it (a run's jobs, say); `setBack(null)` takes it away again.
In tests, `host.back` is what the arrow runs.

`this.download({ name, text | base64, type? })` saves a file through
Barynt — the frame is a sandbox that may not download itself: text, or
base64 for anything else, up to 20 MB, `text/plain` unless `type` says.
In tests, `host.downloads` lists them. In tests,
`host.openedModals` lists what it opened, `host.closedModals` counts the
closes.

What `run` throws shows as the plugin's error in a toast. In tests,
`createTestHost({ context: { slot: { kind: "actions", id: "actions" } } })`
and `host.runAction(id, { issueId, choice? })` run it as a menu would.

### `registerBadges()`

```ts
registerBadges(badges: { provide(issues: BadgeIssue[]): Record<string, Badge[]> }): void;
```

Badges on a project's board cards and list rows, for the badges in
`contributes.issueBadges`. Barynt runs one hidden frame per plugin and board
and calls `provide` with the issues it shows, in batches of up to 200 — and
again when they change. Return the chips by issue id; Barynt checks and
draws them.

```ts
this.registerBadges({
  provide: (issues) => {
    const out: Record<string, Badge[]> = {};
    for (const issue of issues) {
      if (!issue.dueDate) continue;
      const left = Math.round((Date.parse(issue.dueDate) - Date.now()) / 86_400_000);
      out[issue.id] = [{
        badge: "due",                       // one of your issueBadges
        text: left < 0 ? `${-left}d late` : `in ${left}d`,
        icon: "calendar",
        tone: left < 0 ? "danger" : "neutral",
        tooltip: "Due date",
      }];
    }
    return out;
  },
});
```

| `BadgeIssue` | |
| --- | --- |
| `id`, `ref` | always |
| `title`, `priority`, `dueDate`, `created` | with `issues:read` confirmed |

| `Badge` | |
| --- | --- |
| `badge` | which of your `issueBadges` — what "Display" hides |
| `text` | up to 24 characters |
| `icon` | `BadgeIcon`: `clock`, `timer`, `calendar`, `check`, `circle-check`, `circle-x`, `triangle-alert`, `info`, `flag`, `star`, `bug`, `zap`, `lock`, `eye`, `link`, `user`, `message-square`, `git-pull-request`, `git-merge`, `git-branch`, `rocket`, `package`, `pencil`, `trash`, `rows-2`, `columns-2` |
| `tone` | `neutral`, `primary`, `purple`, `info`, `success`, `warning`, `danger` |
| `tooltip` | up to 120 characters |

At most 3 chips per issue are taken; anything that isn't one of these is
dropped.

**A row across the card.** With `kind: "row"`, a badge is a line across
the board card, between the labels and the footer — a merge request, a
build, a deployment. **You decide what's in it**: `parts`, left to right,
in any order. Barynt draws every part — no frame per card, so a board with
hundreds of cards stays fast and nothing a plugin sends can run on the
page. In the list, where there's no room, a row shows as a chip: its first
icon and its `text` (or its texts). Up to 2 rows per issue, next to the 3
chips; each **at most two lines high**.

There are two ways to fill a row, and you can mix them:

- **Building blocks** for the usual things — a pipeline, a state, a date —
  one line each:

```ts
{
  badge: "review",
  kind: "row",
  tone: "warning",                        // tints the row
  panel: "review",                        // a click opens the issue at this panel
  parts: [
    { type: "icon", icon: "git-pull-request", tone: "success" },
    { type: "text", text: "#410", mono: true, tone: "subtle" },
    { type: "text", text: "Changes requested", tone: "warning", strong: true },
    { type: "spacer" },
    { type: "steps", steps: ["success", "success", "success"] },
    { type: "status", status: "success" },
  ],
}
```

- **Free layout** for anything else: `group`s — side by side or stacked,
  with gap, alignment, growth, padding, background, border and corners —
  of `text`, `icon`, `dot` and `image`, and a `break` for the second line:

```ts
{
  badge: "deploy",
  kind: "row",
  text: "Deploy to staging",              // what the list shows
  parts: [
    { type: "group", direction: "column", gap: 0, grow: true, children: [
      { type: "text", text: "Deploy to staging", strong: true },
      { type: "text", text: "build 1842 · 4 min", size: "xs", tone: "subtle", mono: true },
    ] },
    { type: "image", src: canvas.toDataURL("image/png"), alt: "Build times", width: 48, height: 24 },
    { type: "sparkline", values: [5, 7, 6, 9, 8, 11], tone: "success" },
    { type: "break" },                    // second line
    { type: "avatar", name: "Grace Hopper" },
    { type: "label", name: "staging", color: "teal" },
    { type: "date", date: deployedAt },
    { type: "spacer" },
    { type: "link", text: "Logs", href: "https://ci.example.com/builds/1842" },
  ],
}
```

| Free layout | |
| --- | --- |
| `{ type: "group", children, direction?, gap?, align?, justify?, grow?, padding?, background?, border?, radius? }` | `direction` `row` / `column`; `gap` 0–3 and `padding` 0–2 on Barynt's scale; `align` `start` / `center` / `end`; `justify` `start` / `between` / `end`; `background` a tone or `subtle`; `radius` `sm` / `md` / `pill` |
| `{ type: "text", text, tone?, size?, mono?, strong?, italic? }` | up to 40 characters; `size` `xs` / `sm` / `base`; `tone` also `subtle` |
| `{ type: "icon", icon, tone? }` | one of the badge icons |
| `{ type: "dot", tone? }` | a small dot |
| `{ type: "image", src, alt, width, height, rounded? }` | a `data:image/png`, `jpeg` or `webp` URL up to 24 kB — draw on a canvas and `toDataURL()`; up to 64 × 32 px; no SVG, no address |
| `{ type: "spacer" }` | pushes what follows to its line's right end |
| `{ type: "divider" }` | a thin upright line between what's before and after it |
| `{ type: "break" }` | starts the second line (once, at the top level) |

| Building blocks | |
| --- | --- |
| `{ type: "steps", steps }` | a pipeline: up to 8 of `success`, `running`, `warning`, `danger`, `pending` |
| `{ type: "status", status }` | a mark: `success`, `danger`, `warning`, `pending` |
| `{ type: "progress", value, max }` | a short bar |
| `{ type: "sparkline", values, tone? }` | a small line of 2–30 numbers |
| `{ type: "date", date, format? }` | in the person's language: `relative` ("in 3 days", default) or `short` ("13 Nov") |
| `{ type: "label", name, color }` | a label as Barynt shows one; `color` a palette name or `#hex` |
| `{ type: "avatar", name }` | a person's initials |
| `{ type: "chip", text, tone? }` | a small chip |
| `{ type: "link", text, href }` | `https` only; opens in a new tab, not the issue |

Limits: 24 parts in a row (groups and their children counted), groups 3
deep, one `break`. A part Barynt doesn't know, or one with a value it
won't take, is dropped; a row with nothing left to read isn't drawn.

**More than a card can hold?** Give the row a `panel` — one of your
`issuePanels`. A click on the row opens the issue at that panel, where you
draw whatever you like ([`registerIssuePanel()`](#registerissuepanel)).
With a `section` too, the panel's frame gets it as `context.focus` — unfold
that part of it (the GitHub plugin opens its pull requests).

The demo plugin **Demo Code Review** (`scripts/plugins/demo-plugins/code-review.ts`)
does all of this.

### `registerIssuePanel()`

```ts
registerIssuePanel(panel: { id: string; render(el, context) }): void;
```

A panel in an issue's detail, from `contributes.issuePanels` — in the side
panel, the dialog, the full page and the phone sheet. `context.issueId` is
the issue; read it with `api.issues.get()`. The frame grows to your
content's height on its own, so there's nothing to size.

```ts
this.registerIssuePanel({
  id: "schedule",
  render: async (el, { issueId }) => {
    const issue = await this.api.issues.get(issueId!);
    el.replaceChildren(keyValue({ items: [{ label: "Created", value: issue.created }] }));
  },
});
```

Opening another issue opens a new frame, with that issue's `issueId`.

A panel with `"placement": "sidebar"` in the manifest is drawn the same way;
the sidebar is narrow, so draw for about 300 px. The issue's custom fields
come with `api.issues.get()` as `customFields`, by field key — a panel can
build on what a project already keeps there:

```ts
this.registerIssuePanel({
  id: "development",
  render: async (el, { issueId }) => {
    const issue = await this.api.issues.get(issueId!);
    const branch = (issue.customFields?.branch as string) ?? `${issue.ref.toLowerCase()}-work`;
    el.replaceChildren(
      stack(
        copyField({ value: branch, icon: "git-branch", href: branchUrl }),
        card({ compact: true, tone: "warning", children: [
          sectionHeader({ title: "#410", icon: "git-pull-request", status: { text: "Changes requested", tone: "warning" } }),
          text({ text: "fix(theme): lighter muted token" }),
          row(diffStat({ added: 9, removed: 4 }), avatar({ name: "Ada Rahman", size: "sm" })),
        ] }),
        card({ compact: true, children: [
          sectionHeader({ title: "Pipeline", icon: "circle-check", status: { text: "Passed", tone: "success" } }),
          stepList({ steps: [{ label: "Build", state: "success", meta: "1m 12s" }, { label: "Test", state: "success", meta: "3m 40s" }] }),
        ] }),
        navList({ items: [{ icon: "git-commit-horizontal", count: 1, label: "Commit", href: commitsUrl }] }),
      ),
    );
  },
});
```

### `registerWidget()`

```ts
registerWidget(widget: { id: string; render(el, context) }): void;
```

A dashboard widget from `contributes.dashboardWidgets`. Its frame fills the
widget below Barynt's header, in the size someone picked (S to XL) — watch
`el` with a `ResizeObserver` to show more when there's room. For a widget of
Barynt's own blocks you need no code at all — see
[widget templates](plugins-manifest.md#widget-templates).

### `registerBlock()`

```ts
registerBlock(block: { id: string; data?(context): BlockData; render?(el, context) }): void;
showBlock(data: BlockData): void;
```

A [building block](plugins-manifest.md#building-blocks) from
`contributes.widgetBlocks`, which people put into their custom widgets. Barynt
opens a frame per block in a widget; `context.config` holds the settings
someone chose for it in the builder.

With `data` (`draw: "barynt"`, the default) your frame runs out of sight:
return what to show, and Barynt draws it like its own blocks. Call
`showBlock()` to show something new later — on a timer, say.

```ts
this.registerBlock({
  id: "due-soon",
  data: async ({ config }) => {
    const days = Number(config?.days ?? 7);
    const { issues } = await this.api.issues.list({ take: 100 });
    const soon = issues.filter((i) => i.dueDate && daysUntil(i.dueDate) <= days);
    return {
      kind: "list",
      items: soon.map((i) => ({ title: `${i.ref} ${i.title}`, meta: `in ${daysUntil(i.dueDate!)} d` })),
      empty: `Nothing due in the next ${days} days.`,
    };
  },
});
```

| `kind` | Fields |
| --- | --- |
| `kpi` | `value`, `label`, `trend?: { text, good? }` |
| `list` | `items: { title, meta?, href? }[]`, `empty?` |
| `bars` | `bars: { label, value, color? }[]` — `color` a `#hex` or `var(--token)` |
| `progress` | `value`, `max?` (100), `label?` |

Texts are cut to 200 characters, lists and bars to 20 entries, links to
`http(s)`; anything else is dropped. With `render` instead (`draw: "plugin"`),
you draw the block yourself, like a view — the [UI kit](#the-ui-kit) helps.

### `registerSettings()`

```ts
registerSettings(page: { render(el, context); save?(): void | Promise<void> }): void;
setUnsaved(unsaved: boolean): void;
```

Its own settings (`contributes.settingsPage`): with `true` a page shown
instead of Barynt's form, with `"section"` a part below it — see
[Manifest → Its own settings page](plugins-manifest.md#its-own-settings-page).
`context.slot.id` says which: `"settings"` or `"section"`. Read the values
with `loadSettings()`, save them with `api.settings.set(values)`.

**Barynt's Save button.** The page's header has the Save button, greyed out
until something changes. Give `registerSettings` a `save` and your page
uses it too: call `setUnsaved(true)` when something changed (`false` when
it's back as it was), and a click runs `save` — together with Barynt's
form, if the page has one. Throw to say it failed: the message is shown.
After it ran, there's nothing unsaved any more on its own. Without `save`,
the button stays Barynt's and you save the way you like.

```ts
let saved = "";
let draft = "";
this.registerSettings({
  render: async (el) => {
    const { channel } = await this.loadSettings<{ channel: string | null }>();
    saved = draft = channel ?? "";
    const field = textField({
      label: "Channel",
      value: draft,
      onInput: (value) => {
        draft = value;
        this.setUnsaved(draft !== saved);
      },
    });
    el.replaceChildren(field.el);
  },
  save: async () => {
    await this.api.settings.set({ channel: draft });
    saved = draft;
  },
});
```

In a test, `host.unsavedState` says what the page last reported (`null`
without `save`) and `host.save()` presses the button.

```ts
import { button, status, stack } from "@barynt/plugin-sdk/ui";

this.registerSettings({
  render: (el) => {
    const line = status();
    const check = button({
      label: "Check connection",
      onClick: async () => {
        const { gitlabProject } = await this.loadSettings<{ gitlabProject: string | null }>();
        const res = await this.api.net.fetch(`https://gitlab.com/api/v4/projects/${encodeURIComponent(gitlabProject ?? "")}`);
        line.set(res.ok ? "Connected." : `GitLab answered ${res.status}.`, res.ok ? "success" : "error");
      },
    });
    el.replaceChildren(stack(check, line.el));
  },
});
```

### `register()`

```ts
register(cleanup: () => void): void;
```

Runs `cleanup` when the plugin unloads. For anything that needs undoing —
an observer, a subscription, a timer you started without the SDK.

### `registerInterval()`

```ts
registerInterval(callback: () => void, ms: number): number;
```

`setInterval`, cleared on unload. Returns the interval's id.

### `registerDomEvent()`

```ts
registerDomEvent(target: HTMLElement | Window | Document, type: string, listener: (event) => void, options?): void;
```

`addEventListener`, removed on unload. Typed by event name
(`"click"` gives a `MouseEvent`).

### `loadSettings()`

```ts
loadSettings<T extends Record<string, Json>>(): Promise<T>;
```

The plugin's [settings](plugins-manifest.md#settings) in this place, each with the
saved value or the manifest's `default` (`null` when it has neither).
Settings are per place: a project's values for a project view.

### Cleaning up

Everything registered is undone in reverse order — last registered, first
undone — after your own `onunload()`, even if that throws. A cleanup that
throws doesn't stop the others.

## The API object

`this.api` groups the [Host API](plugins-host-api.md) by what it's about. Every
method returns a `Promise` and rejects with a [`BaryntError`](#errors).

| Call | Host API method |
| --- | --- |
| `api.issues.list(params?)` | `issues.list` |
| `api.issues.get(id)` | `issues.get` |
| `api.issues.create(input)` | `issues.create` |
| `api.issues.update(id, patch)` | `issues.update` |
| `api.comments.list(issueId)` | `comments.list` |
| `api.comments.create(issueId, body, parentId?)` | `comments.create` |
| `api.labels.list(params?)` | `labels.list` |
| `api.projects.list()` | `projects.list` |
| `api.members.list(params?)` | `members.list` |
| `api.fields.list(params?)` | `fields.list` |
| `api.issueData.list(issueIds)` | `issueData.list` |
| `api.issueData.set(issueId, key, value)`, `api.issueData.delete(issueId, key)` | `issueData.set`, `issueData.delete` |
| `api.storage.get<T>(key)` | `storage.get` |
| `api.storage.set(key, value)` | `storage.set` |
| `api.storage.delete(key)` | `storage.delete` |
| `api.storage.list()` | `storage.list` |
| `api.settings.get()` | `settings.get` (what `loadSettings()` uses) |
| `api.me.get()` | `me.get`: who's using it, and `canManage` — whether they may manage it here |
| `api.settings.set(values)` | `settings.set`: saves its settings, for someone with `plugin.enable` there |
| `api.net.fetch(url, init?)` | `net.fetch`: a request to one of the manifest's hosts; returns a `NetResponse` with `status`, `ok`, `headers`, `text`, `base64` and `json()`. `follow: true` follows one redirect to another `https` address, sent there without any credential (a download GitHub hands to its storage); `as: "person"` sends it with the person's own account rather than the place's connection — for what only a person may do, approving a deployment |

```ts
const issue = await this.api.issues.create({ title: "Follow up", priority: 2 });
await this.api.comments.create(issue.id, "Created from the timeline.");
await this.api.storage.set("lastRun", new Date().toISOString());
```

## Errors

When Barynt refuses a request, the promise rejects with a `BaryntError`:

```ts
import { BaryntError } from "@barynt/plugin-sdk";

try {
  await this.api.issues.update(id, { status: "done" });
} catch (error) {
  if (error instanceof BaryntError && error.code === "capability_not_confirmed") {
    showHint("Ask an admin to confirm “Create and change issues”.");
  } else throw error;
}
```

`error.code` is one of the codes in
[Host API → Errors](plugins-host-api.md#errors). An error you don't catch ends up as
the plugin's error in Barynt.

## Translations

What a plugin draws in its frame — a panel's headings, a toast, an action's
message — follows the person's language with `translator()`. English is the
base and the fallback; another language lists only what it translates:

```ts
// src/i18n.ts
import { translator } from "@barynt/plugin-sdk";

export const t = translator({
  en: {
    createBranch: "Create branch",
    created: "Branch {name} created in {repo}.",
    repos_one: "{count} repository",
    repos_other: "{count} repositories",
  },
  de: {
    createBranch: "Branch erstellen",
    created: "Branch {name} in {repo} erstellt.",
    repos_one: "{count} Repository",
    repos_other: "{count} Repositories",
  },
});

// anywhere
button({ label: t("createBranch") });
toast(t("created", { name, repo }));
t("repos", { count: 3 }); // "3 Repositories"
```

- `{name}` takes the value of that name.
- With `count`, the key's plural form comes first: `key_one`, `key_other`
  (`zero`, `two`, `few`, `many` too), picked by `Intl.PluralRules` for the
  language.
- A key the language doesn't have comes from English; one neither has shows
  as the key. TypeScript checks that the other languages only use English's
  keys.
- The language is read when a text is asked for: the plugin sets the frame's
  `<html lang>` from [`context.locale`](#context) as it starts, and
  `currentLocale()` reads it — so `t` can live at a module's top. Pass a
  language as the second argument to fix one.
- The [UI kit](#the-ui-kit)'s own words ("Search", "Close", "Copy", "Nothing
  here." …) follow the same language.

Titles, labels and settings in the manifest are translated there, under
[`locales`](plugins-manifest.md#translations) — Barynt shows those itself.

## The UI kit

`@barynt/plugin-sdk/ui` has Barynt's components for your frame — the pieces
Barynt's own pages are made of — so a plugin looks like Barynt without
rebuilding it. They're plain DOM, no framework: each function returns an
element (an input returns a field with its element in `el`) to put wherever
you like, next to your own. They're drawn with the
[design tokens](#design-tokens), light and dark like Barynt, keyboard- and
screen-reader-friendly. Their styles go into the frame once, the first time
you use one.

```ts
import { badge, button, card, stack, table, textField, toast, user } from "@barynt/plugin-sdk/ui";

const project = textField({ label: "GitLab project", placeholder: "acme/web", onEnter: () => save() });
const save = async () => {
  await this.api.settings.set({ gitlabProject: project.value.trim() });
  toast("Saved", { tone: "success" });
};
el.replaceChildren(
  stack(
    card({ title: "Connection", children: [project.el, button({ label: "Save", variant: "primary", onClick: save })] }),
    table({
      columns: [{ key: "title", label: "Title" }, { key: "author", label: "Author" }, { key: "state", label: "State" }],
      rows: mrs.map((mr) => ({ title: mr.title, author: user({ name: mr.author }), state: badge({ text: "Open", tone: "primary" }) })),
    }),
  ),
);
```

> [!TIP]
> The demo plugin **Demo UI Kit** (`scripts/plugins/demo-plugins/ui-kit.ts`)
> shows every component and token on one page — the quickest way to see
> what there is.

**Safe by default.** Text always goes in as text, never as HTML — a title
like `<img onerror=…>` shows as those characters. A `link` or a list's
`href` only takes `http(s)` and `mailto`; anything else stays plain text. A
`color` only takes a palette name (`"teal"`), a `#hex` or a token — nothing
else reaches a style.

### Inputs

Each returns a field: `el`, `value`, `disabled`, `focus()`. All take
`label` and `hint`; the label is tied to the control.

| Function | What | Options |
| --- | --- | --- |
| `textField()` | one line | `value`, `placeholder`, `type` (`text`, `url`, `email`, `number`, `password`, `search`), `onInput`, `onEnter`, `leadingIcon`, `trailing`. Use the last two to place an icon and actions within a single focus border. |
| `textArea()` | several lines | `value`, `placeholder`, `rows`, `onInput` |
| `dateField()` | a date, `YYYY-MM-DD` | `value`, `min`, `max`, `onChange` |
| `select()` | one of many, as a dropdown | `options: { value, label }[]`, `value`, `onChange` |
| `radioGroup()` | one of a few, all in view | `options: { value, label, hint? }[]`, `value`, `onChange` |
| `segmentedControl()` | one of a few, side by side (arrow keys) | `options`, `value`, `onChange` |
| `multiSelect()` | any number, as chips | `options`, `value: string[]`, `onChange` |
| `pickMenu()` | a button that opens a searchable menu to pick one from — to add to a list | `label`, `icon`, `options: { value, label, hint?, aside? }[]`, `placeholder`, `empty`, `onPick`; returns `{ el, setOptions(), disabled, open(), close() }` — arrow keys, Enter, Escape |
| `toggle()` | on or off — a switch | `checked`, `onChange` |
| `checkbox()` | on or off — a box | `checked`, `onChange` |
| `swatchPicker()` | a colour of the palette | `value`, `colors`, `onChange` |
| `button()` | an action | `label`, `variant` (`primary`, `secondary`, `ghost`, `danger`), `size` (`sm`), `icon`, `iconOnly`, `onClick` — disabled while a returned promise runs |

The sandbox doesn't submit forms, so there's no `form()`: a field's
`onEnter` and a button's `onClick` do the saving.

### Text and layout

| Function | What |
| --- | --- |
| `heading({ text, level? })` | `h1`–`h4`, sized like Barynt's |
| `text({ text, tone?, size?, weight?, mono?, inline? })` | a paragraph; `tone` `subtle`, `primary`, `success`, `warning`, `danger` |
| `link({ text, href })` | a link out, in a new tab — or `link({ text, onClick })`, a link that acts in Barynt (opens settings, a window) |
| `stack(...children)`, `row(...children)` | under each other / next to each other, with room between |
| `grid({ children, minWidth? })` | as many columns as fit, each at least `minWidth` (`12rem`) |
| `card({ title?, description?, children?, actions?, tone?, compact?, more?, onClick? })` | a framed section with text or an element as its `description`; `onClick` makes the whole card open something (its buttons and links still do theirs); `tone` colours its edge, `compact` takes less room (a sidebar); `more: { label, content, aside?, open?, onToggle? }` adds a foot that folds — details only needed now and then, `aside` before its label (a size), `onToggle(open)` to load them when they open; with `onOpen` instead of `content` the foot is a button that opens them elsewhere (a window, `openModal`) |
| `divider()` | a line |
| `icon(name, { size?, label? })` | one of the built-in icons (`IconName`: `check`, `x`, `plus`, `search`, `calendar`, `git-pull-request` … — `ICONS` lists them); no network needed |

### Small things and feedback

| Function | What |
| --- | --- |
| `badge({ text, tone?, icon? })` | a short state: `neutral`, `primary`, `purple`, `info`, `success`, `warning`, `danger`; `icon` before the text (`lock`, `globe` …) |
| `tag({ text, color?, onRemove? })` | a coloured tag, removable |
| `labelChip({ name, color? })` | a label as Barynt shows one |
| `avatar({ name, color?, size? })`, `user({ name, color?, meta? })` | initials; a person with a line about them |
| `userNote({ name, color?, tag?, status?, text? })` | what someone said — a review, a remark: avatar and name (cut off when long, whole on hover), a small `tag` ("Bot"), `status: { text, tone }` as a badge that moves under the name when room is short, and `text` on one line under it that a click opens in full |
| `statusDot({ label, category })` | a status by its category: `backlog`, `unstarted`, `started`, `completed`, `canceled` |
| `tooltip(element, text)` | shows on hover and focus, read out by screen readers |
| `notice({ text, title?, tone?, action?, compact? })` | a message in the page — `danger` is announced at once; `compact` makes it one quiet line with the `action` (a `link`) at its end, for inside a card |
| `toast(text, { tone?, duration? })` | a short message — in Barynt its own toast, elsewhere in the corner of the frame |
| `status()` | a line that says how it went: `set(text, tone?)`, `clear()` |
| `spinner({ label? })`, `skeleton({ lines? })` | while something loads |
| `emptyState({ title, text?, icon?, action? })` | where there's nothing yet |
| `sectionHeader({ title, icon?, count?, meta?, status?, size?, actions?, fold? })` | a head over a card or section: icon, title — with `count` a badge right by it, none for 0 — on the right a note or a state in its tone, then `actions` (a "+" button, say); `size: "sm"` is a quiet one, like the field names in an issue's sidebar. With `fold: { content, open?, onToggle? }` it holds its content too, and a click on the head folds it away — `onToggle(open)` to keep that, e.g. in `storage` |
| `copyField({ value, icon?, href?, label?, menu?, actions? })` | a value to copy — a branch, a hash: a click on it copies it and says so, with `href` a button to open it, `menu` (`MenuItem`s) a "…" after that, and `actions` — `{ icon, label, danger?, onClick }` — more icon buttons |
| `showMore({ label, content, open?, onToggle? })` | "Show 2 more": a small centred toggle in the tertiary colour that folds content away below it, closed to start with |
| `menuButton({ items, label?, icon?, text? })` | a "…" button with a menu: `{ label, icon?, danger?, onClick }` each. In Barynt it's Barynt's own menu, drawn over the frame so a small frame doesn't cut it off. Pass `text` for a labeled trigger and call `setText` to show the current choice. An `items` callback is evaluated on each open |
| (fields) | every field takes `hideLabel: true` — its label for screen readers only, for a field in a table's cell whose column says what it is |
| `pipeline({ stations, label?, layout? })` | stops from left to right — environments a change went through, a rollout's regions: `{ label, icon?, state, status?, meta?, onClick?, link?, selected?, segments?, count? }` with `stepList`'s states (`pending` is drawn dashed: not reached). `onClick` makes the stop a button, `link` puts a link out in its corner, `segments` splits its bar (regions, services), `count` sits beside its label; more than fit scroll sideways in the default card layout. `layout: "list"` stacks the stops and labels external links |
| `logView({ lines \| sections, maxHeight?, maxStepsHeight?, start?, label?, fold?, tools?, bulkFold?, actions? })` | a build's or a job's output: numbered lines `{ text, parts?, tone?, heading?, time? }` in a box that scrolls (`maxHeight: "none"`: as tall as it is, in a window), errors (`tone: "danger"`) and warnings marked. `sections` (`{ title, state?, meta?, lines, open? }`) splits it by a job's steps, as GitHub and GitLab do: each step a head with its state, name and duration, its own lines numbered from 1, the failed ones open, a step drawn when first opened. Set `maxStepsHeight` in pixels to scroll the step list and keep the search bar in place when navigating hits. `parts` are styled runs (`{ text, color?, bold?, dim?, italic?, underline? }`, a terminal's eight colours); `parseAnsi(text)` makes them from ANSI escapes. `fold` folds the lines after each `heading`; `tools` adds a bar to search all of it (Enter / Shift+Enter, opening the step a hit is in), show the `time`s and fold or unfold all. Set `bulkFold: false` to omit the bulk fold buttons. `actions` go at the end. Up to 50,000 lines a box |
| `stageBar({ stages })` | the way through a few stations as a bar of segments — `{ label, state }` with `stepList`'s states — where something stands and what holds it up |
| `stepList({ steps })` | steps with their state (`success`, `running`, `warning`, `danger`, `pending`) and, on the right, a note — a pipeline |
| `navigationGroup({ label, content, count?, icon?, open?, onToggle? })` | Collapsible navigation group with caller-provided rows. |
| `navList({ items })` | rows that lead somewhere: `{ label, icon?, count?, meta?, trailing?, href? \| onClick? }` with a › at the end. An optional `group: { items, open?, onToggle? }` expands nested rows inline |
| `pathChange({ before, after, beforeLabel, afterLabel })` | Displays the common directory once, with an arrow and emphasis on changed path segments. |
| `diffStat({ added, removed })` | "+9 −4" |
| `splitPane({ sidebar, content })` | Places navigation or filters beside a detail pane and stacks the two on a narrow frame. |
| `codeDiff({ label, hunks, split?, sides?, revision?, query?, lineAction?, annotation?, annotationWidth? })` | Scrollable text changes with old and new line numbers, in one column or side by side. `parseUnifiedDiff(patch)` reads a single file's unified patch. Use `alignFileDiff(hunks, before, after)` to fill unchanged lines around verified patch hunks and `codeFileLines(contents, side)` for a single revision, `sides` for the split headings with optional `oldDetail` and `newDetail` paths, and `query` for literal highlights. `jumpChange(direction)` and `jumpMatch(direction)` scroll within the viewer. `lineAction` adds controls and `annotation` adds content below a line. Use `annotationWidth: "full"` to span both panes in split view. |

### Data and numbers

| Function | What |
| --- | --- |
| `table({ columns, rows, caption?, empty? })` | rows under headings; a cell is text or an element; `align: "end"` for numbers; scrolls sideways when narrow |
| `keyValue({ items })` | labels and values side by side |
| `tabs({ tabs, value?, label?, actions?, onChange? })` | tabs (arrow keys); a tab's `content` can be a function, drawn when first opened. Optional actions sit beside the tab list. The returned element's `selectTab(id)` activates and focuses a tab from another control. |
| `accordion({ items })` | sections that open and close, with optional non-interactive `trailing` content in each heading |
| `kpi({ value, label, trend? })` | a big number; `trend: { text, good? }` |
| `list({ items, empty?, variant? })` | rows of `{ title, note?, meta?, href?, onClick?, icon?, tone?, lead?, aside?, onRemove?, removeLabel? }` — one line each, or two with `note` under the title; `lead` puts elements (an id, a hash) before the title, `aside` (badges) on the right, `onRemove` a ✕ at the end; with `href` the whole row opens it, with `onClick` it's a button; `tone` colours the icon. `variant: "cards"` draws each row as an outlined card |
| `barChart({ bars, max? })` | horizontal bars of `{ label, value, color? }` |
| `progressBar({ value, max?, label?, tone? })`, `progressRing({ value, max?, label?, size? })` | how far along |

### Overlays

| Function | What |
| --- | --- |
| `markdown({ text, baseUrl? })` | formats Markdown in the frame with embedded HTML disabled. An optional base URL resolves relative links |
| `richTextMarkdownEditor({ label, value?, placeholder?, actions?, onInput?, onEscape?, slashCommands? })` | uses the same rich editor as Barynt Web inside a plugin surface. Read or write Markdown through `value`. Call `show()` when the field opens and `insert(text)` to insert Markdown at the cursor. The slash menu offers portable Markdown commands and can include plugin actions defined as `{ id, label, keywords?, run }`. Use `openReferences({ options, resolve, loadMore?, onBusy? })` for a searchable file or line picker at the editor cursor. It returns `false` if the host editor is unavailable. |
| `markdownEditor({ label, value?, rows?, baseUrl?, actions?, formatting?, onInput? })` | a Markdown text area with a formatting toolbar, local preview, and optional actions beside its tabs. Use `formatting: "compact"` for smaller editors, `select(start, end)` to focus and select a source range, and `insert(text)` to replace the selection at the cursor |
| `popover({ anchor, label, content, onClose? })` | opens non-modal content next to its trigger. Use `close(true)` to close it and return focus to the trigger. Escape and outside clicks also close it |
| `dialog({ title, content?, actions?, size?, onClose? })` | a dialog over the frame with `open()` and `close()`. Use `size: "wide"` for more room. Escape and ✕ close it |
| `confirm({ title, text?, confirmLabel?, cancelLabel?, danger? })` | asks first, resolves `true` or `false` — the sandbox blocks the browser's own `confirm()` |

## Design tokens

Barynt's colours, sizes and spaces, under stable names, light or dark as
Barynt is right now — see
[Sandbox → Looking like Barynt](plugins-sandbox.md#looking-like-barynt) for
the list. From code:

```ts
import { onThemeChange, theme, token, tokenValue } from "@barynt/plugin-sdk";

el.style.gap = token("space.3");                 // "var(--barynt-space-3)"
ctx.strokeStyle = tokenValue("color.primary");   // the colour itself, for a canvas
this.register(onThemeChange(() => redraw()));    // light ↔ dark
if (theme() === "dark") …
```

| Function | Gives |
| --- | --- |
| `token(name)` | `var(--barynt-…)` — for a style; follows the theme on its own |
| `tokenVariable(name)` | the variable's name, `--barynt-…` |
| `tokenValue(name)` | its value right now — read again after a theme change |
| `theme()` | `"light"` or `"dark"` (also `<html data-theme>`) |
| `onThemeChange(callback)` | runs on a switch; returns what stops it |
| `TOKEN_NAMES` | every name, for tooling |

`TokenName` is the type of a name, so your editor completes them.

## Types

The SDK exports the types of everything it hands you: `Issue`, `Comment`,
`Label`, `Project`, `Member`, `CustomField`, `IssueInput`, `NetResponse`, `Context`,
`Json`, `ErrorCode`, and `Methods` — each Host API method's params and
result.

```ts
import type { Issue } from "@barynt/plugin-sdk";
```

## Without the SDK

The SDK is a thin layer. A plugin can also export any class: Barynt calls
`new YourClass(host)` and `onload()`, and `host` has `call(method, params)`,
`context` and `root`. The SDK adds the types, the cleanup and the errors —
there's little reason to go without it.

## A plugin's server

`@barynt/plugin-sdk/service` is for the other half of a plugin: its own
server, where Barynt sends the events it subscribed to
([`service`](plugins-manifest.md#its-server) in the manifest). It runs on the
maker's server — Node 18+, Bun, Deno or an edge runtime — never in Barynt.

```ts
import { createService } from "@barynt/plugin-sdk/service";

const service = createService({ store: myInstallations });

service.on("issue.status_changed", async (event, { barynt, app }) => {
  // For the person who changed it: what they may see, cut to the plugin's.
  const issue = await barynt.issues.get(event.data.id);
  // As the plugin's own app, "CI Bridge (App)".
  await app.comments.create(issue.id, "Deploy started");
});

export default { fetch: service.fetch };
```

- **`fetch(request)`** is the whole endpoint. It takes `app.installed` (and
  keeps the installation's secret, app token and Barynt's address in
  `store`), checks every message's `X-Barynt-Signature` against its
  installation's secret and its timestamp (5 minutes), skips an
  `X-Barynt-Delivery` it already handled, runs the handlers and answers 204 —
  500 when a handler throws, so Barynt tries again. `app.uninstalled` removes
  the installation.
- **`on(event, handler)`** — an event name, or `"*"` for all. The handler
  gets the event (envelope, `data`, `changes`, `acting`) and `barynt` (acting
  for the person when Barynt sent a token, else the app), `app` and the
  `installation`.
- **The clients** call the [REST API](../guide/en/integrations/api.md):
  `issues.get/update`, `comments.list/create`, `issueData.list/set/delete`
  (what the plugin keeps on an issue, up to 16 KB a key), and
  `request(method, path, body)` for everything else. A refusal throws `BaryntApiError` with its
  `status`.
- **`store`** keeps installations; in memory by default — give it your
  database's (`get`/`set`/`delete`), or a restart forgets them until the
  plugin is switched on again.
- **`simulate(event, installation)`** runs the handlers without a signature,
  for tests.

The demo "Chat Notifications" (`scripts/plugins/demo-server.ts`,
`/services/notify`) is a complete one.

