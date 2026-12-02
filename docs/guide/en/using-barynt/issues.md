---
title: "Issues in detail"
description: "Create an issue, describe it, assign it, move it along and talk about it: everything you do with one piece of work."
sidebar:
  order: 1
---

An **issue** is one piece of work: a task, a bug, an idea. Everything else in Barynt, from boards to dashboards, is just a way of looking at issues. This page is about the issue itself.

![An issue with its properties, sub-issues and discussion](../../assets/en/issue-detail.webp)

## Creating an issue

There are several ways, all leading to the same small dialog:

- Press **`C`** anywhere in the app (as long as you are not typing in a field).
- Click **New issue** at the top of the sidebar.
- Click the **+** at the top of a column on the board, which pre-selects that status.
- Press `⌘K` / `Ctrl+K` and choose _Create new issue_.

Only the **title** is required. Everything else can be filled in now or later. `⌘↵` / `Ctrl+Enter` creates the issue.

![The new-issue dialog](../../assets/en/new-issue.webp)

> [!TIP]
> Issues also arrive from the outside: through the [REST API](../integrations/api.md) or from an AI assistant through [MCP](../integrations/mcp.md). The issue then shows where it came from ("Created via MCP").

## The issue page

Click an issue anywhere (board, list, inbox, search) and it opens. By default it opens in a **side panel** next to your list, so you do not lose your place. Press `E` to switch between side panel and dialog, `O` to open it as a full page. You can choose what a click does under _Personal settings → Navigation_, see [Account and personal settings](account.md).

The page has two parts:

- **On the left**, the story: title, description, sub-issues, relationships, attachments, and below them the **Comments** and **Activity** tabs.
- **On the right**, the properties.

### Properties

| Property | What it is for |
| --- | --- |
| **Type** | The kind of work: Feature, Bug, Improvement, Task or Chore. |
| **Status** | Where it stands: Backlog, Todo, In Progress, In Review, Done or Canceled. |
| **Priority** | How urgent: No priority, Low, Medium, High or Urgent. |
| **Assignee** | The one person responsible. |
| **Labels** | Any number of tags, from the project or the workspace. |
| **Project, creator, dates** | Where it lives, who wrote it, when it was created and last changed. |

Click a property to change it, or hover the issue and use the single-key shortcuts: `S` status, `P` priority, `A` assignee, `I` assign to me, `L` labels.

### Planning fields

Three optional fields help with planning. They are off by default and can be switched on per project under _Project settings → Fields_, see [Project settings](../administration/project-settings.md).

- **Due date** is a calendar day. It powers the _overdue_ numbers on the dashboard and the due-date filters.
- **Story points** is a whole number, typically 1, 2, 3, 5, 8 or 13, for teams that estimate in points.
- **Time estimate** is a duration. You can type it in hours, days, weeks, months or years, and Barynt remembers the unit you used.

You can use one, both or neither. There is no conversion between them.

### Arranging the page

Every field of an issue is a **widget**, as on a [dashboard](dashboards.md). There are two kinds: **properties** (type, status, priority, assignee, labels, the planning fields and the details) and **content** (title, description, sub-issues, relationships, attachments, comments, activity). The main column and the sidebar are each a grid of widgets.

Click **Customize view** in the issue header to change the arrangement, or **press and hold** a widget for about a second, with the mouse or a finger: on free space, a header or a tab. Buttons, links, list rows and text you can edit, the issue's title included, don't react to it. While you arrange, the fields themselves can't be edited. In this mode you can:

- **Move a widget:** drag it anywhere, within its column or into the other one. A dashed slot shows where it lands. With the keyboard, focus a widget: `↑`/`↓` move it within its area, `←`/`→` into another one. On a touch screen, start the drag sideways; swiping up or down scrolls.
- **Change its size** with the switch at its bottom. **XS** is one column, **S** two, **M** four, **L** six, **W** the whole row. The main column has eight columns, the sidebar four. Properties offer S, M and W and keep a fixed height; content offers M, L and W and grows with what it holds. The title comes in M, L and W, so properties can sit beside it. Type, status, priority, assignee, due date and story points also come in **XS**: a small tile with just the icon and value. An XS widget has no switch; click it to change its size.
- **Adjust it:** click a widget to give it your own title, a style as on the dashboard (**Default** without a card, **Tint**, **Gradient**, **Full**) and colours: the **Accent** colours the whole widget; after that **Background** (where the widget has one), **Title**, **Icon** and **Text** can each get their own. Picking an accent again resets those. The palette also offers **On surface**, the neutral text colour. A gradient has a thin edge, a **Start colour** and an **End colour**, each with its own **Opacity**. The opacity slider sits under the colours of **Background** (or **Start colour** / **End colour**); the end's appears once it has a colour. For the issue's title, **Title** colours the title itself. A second click on a part's colour takes it back. A group passes its colours on to its properties, and a tab group can colour its tab names. The same panel moves it one step or removes it.
- **What a size does:** a property in **S** has its name above the value, in **M** shows the value large, in **W** puts name and value on one line. A due date also says how far off it is, and is marked **Overdue** once it has passed on an open issue. Narrow widgets stack the details and drop the identifiers in lists.
- **Hide and restore:** the `×` on a widget hides it; **Add widget** in the edit bar brings it back. Title, comments and activity can't be hidden.
- **Folding cards:** every card (description, attachments, comments, details, sub-issues, relationships and the blockers card) folds its content away behind its head: with the arrow at the right or by clicking the head. **Add** or the pencil there opens the card first. An empty card has nothing to fold and shows no arrow. After a reload it is open again.
- **Labels:** labels show tinted (a soft ground in the label colour). While customizing, choose **Style** **Standard** or **Card** (with symbol, name and count, foldable), **Look** **Tinted**, **Filled** (the colour itself) or **Outline**, **Symbol** **None**, **Dot** or **Tag symbol**, **Shape** **Round** or **Square**, and **Label size** **Small**, **Medium** or **Large**. More than five labels fold behind **+N**; a click shows them all. To add one, a dashed **+ Label** closes the row (**+ Add label** while there are none).
- **Description:** under **Style** choose **Standard** or **Card**: tile and name with a pencil to edit, the text on a ground of its own.
- **Attachments:** under **Style** choose **Standard** or **Card**: tile, name and the number of files, with the files (or the drop box) on a ground of their own.
- **Comments:** each comment has **React**, **Reply** and a **⋯** menu (edit, copy link, delete) beside its name; on a phone or tablet only the menu, with **Reply** under the text. Replies sit on one level, joined to the answered comment by a line. An answer to a reply quotes it in that person's colour, or just says **↩ Name** when it stands right above; pointing at it lights up the original. Other people's answers to your comments are marked **Reply to you**, and the reply field takes the colour of the person you are answering. A closed thread says who answered, how often and when last; an open one shows the last two and offers the earlier ones. The comment field rests as one line until you click it; on a phone it stays at the bottom, and a reply is written there. In the widget's settings, **Style** is **Standard** or **Card**, and independently of that **Comment view** is **Threads**, **Cards** (each comment with its replies in a card of its own) or **Timeline** (every comment and reply and every change by time on one line, with a marker per day and a filter; a reply quotes what it answers and is written in the comment field below). **Replies** sets how many replies a thread shows by itself, and long comments are cut after a few lines unless you switch that off. On a phone or tablet, hold a comment (or tap **⋯**) for a sheet with reactions and every action. Whether the oldest or newest comments come first is your own setting: the button beside the heading, or **Comment order** under Account → Navigation. The comment field stays below the comments either way.
- **Details:** under **Style** choose **Standard** (the plain rows) or **Card**: the name and the issue's identifier on a background of your choice, each detail in a row of its own — like the sub-issues' card.
- **A divider:** its line is drawn in the quiet outline colour until you pick an **Accent** (a second click on it takes it back). **Line** picks its style (**Solid**, **Dashed**, **Dotted**, **Double**, **Thick**, **Fading**, **Three dots** or **None**, which leaves only the room and the heading). **Spacing** sets the room around it: **Tight** (the default), **Normal** or **Wide**.
- **The title:** click it while customizing and switch on **Path** (project, parent issue and identifier above the title; a click on the identifier copies it) or **Sub-issue progress** (a bar below it with how many are done; not shown on an issue without sub-issues).
- **Parent:** the issue this one belongs to, as a widget of its own like the blockers: a **Card**, a one-line **Banner** (the default in new layouts) or a **List**, with the background and colours as there. The **List view** (for the card and the list) comes as **Modern** (a row of its own for each issue) or **Classic** (one framed list), as for sub-issues; so do the **Blockers**. An issue without a parent hides the widget outside customizing. The **×** unlinks it. Relationships no longer show it; a layout saved earlier gets the widget through **Add widget**.
- **Widgets about the issue:** **Blockers** (open issues that block it, and those it blocks itself; as a **card** with all of them, a one-line **banner** or a **list** under icon and title like the other widgets, switched in the widget's settings. For the banner, **Warn about** sets whether it shows **Both directions** (the default) or **Only “blocked by”**, so it stays quiet about issues this one blocks. The **background** (Default, Tint, Gradient, Full) applies to the card or banner itself; without an accent they are orange for "blocked by" and red for "blocks"), **Progress** (sub-issues), **Time left** (until the due date), **Time in status**, **People** and **Issue family** (the parent issue and its siblings). With nothing to show, a widget is hidden outside customizing; in a tab it says there is nothing. It isn't offered while the project has the field it is about switched off.
- **How sub-issues and relationships look:** click the widget while customizing and choose under **Style** **Standard** or **Card**, and independently of that under **List view** **Modern** (each issue a row of its own, the default) or **Classic** (one framed list). The card shows the name, a summary (with a progress bar for sub-issues) and the list on a background of your choice.
- **Your own content:** **Note**, **Issue list** (open issues with the same label, assignee or reporter, or the latest ones), **Links**, **Embed** (a website or image, `https` only) and a **Number** about the project. Click the widget while customizing to set its content. It belongs to the layout: saved as the project default, everyone sees it on every issue of the project.
- **Add structure:** **Add widget** opens a gallery like the dashboard's: the widgets and a search on the left, a preview in every size on the right. A click on a preview adds the widget like that. It also offers a **Divider** (a line, with its title as a heading; up to twelve, in the main column or the sidebar), a **Property group** (pick the properties) and **Tabs** (pick at least two content widgets). A new divider sits at the end of the main column; drag it into place.
- **Group properties:** hold one property over another until the preview appears, then let go. Both now share one widget; drop more properties into it. A group can also carry an icon in front of its title. While arranging, a line above the group carries its name and **Ungroup**. Drag the name to move the whole group; click it (or anywhere else on the group that isn't one of its properties, or **Group settings** in a property's panel) for the settings: style (**Standard**, or **Card**: the background around, each property a tile on it; a head appears only if you give the group a title or an icon), title, icon, size, arrangement, columns (side by side: at most 2, 3 or 4), names shown or hidden, dividers, background and accent.
- **Put content in tabs:** hold one content widget over another until the tab preview appears. Drop any widget on a tab bar to give it a tab of its own there, or onto an open tab to add it. Drag a tab sideways to reorder it (`Alt` + `←`/`→`), onto another tab bar to move it there, or out of the bar to turn it back into widgets; you can just as well drag a widget out of a tab's content. A tab without a widget goes away, and once only one is left the bar goes too and it is an ordinary widget again. Double-click a tab, or press `F2`, to rename it.
- **Counts on tabs:** comments, sub-issues (done/total) and relationships show their number as a badge. In a tab you add sub-issues and relationships with the last row of the list, or with the dashed button while it is empty. A bar that scrolls fades on the side where there is more.
- **Style a tab group:** as with a widget, while customizing, click anywhere on the group that is not a tab or one of its widgets to open the settings. They offer the tab style (underline, pills, segmented), tab width, tab icons (on by itself when comments, activity or details are among them), tab names, background and accent, and for tabs in the main column also their size.

A layout always applies to **every issue of a project**, never to a single one. There are **two versions**: one **with a side column** (the issue page on a desktop, the large dialog) and one **without** (phones, tablets and the side panel). On the page and in the dialog you pick **Desktop** or **Phone** while arranging: **Phone** shows a phone-wide preview where you set up that version. In the side panel, on a tablet and on a phone you arrange only the version without a side column. Saving keeps every version you changed. Until the version without a side column has one of its own, they look like the other. **Save for me** keeps it for you only, **Cancel** goes back to the last saved state. `Esc` does the same as Cancel and asks first if something would be lost. Closing the panel discards unsaved changes. Project admins can set it for the whole project with **Save as project default**, without changing anything first; workspace owners and admins as the default for the workspace. Your own layout wins over the project's, and the project's over the workspace's. Whoever saves a default follows it from then on. In the side panel and on a phone there is no sidebar; its widgets sit right below the title. Fields switched off for the project (_Project settings → Fields_) stay hidden whatever the layout says.

## Moving an issue along

Change the status in the properties, with `S`, or by dragging the card on the [board](boards.md). When an issue becomes **Done** or **Canceled**, Barynt remembers when. That is what the dashboard uses to measure how much your team finishes and how long things take. Moving it back into work clears that moment again.

## Talking about it

Below the description is the discussion. Write a comment, mention a colleague with `@`, or refer to another issue with `#`. Replies and emoji reactions keep long threads readable. The assignee and the creator are told about new comments, anyone you mention gets a notification, and so does the author of a comment you reply to. See [Inbox and notifications](my-work.md).

The **Activity** tab is the other half of the story. It lists every change on this issue: who changed the status, the assignee, the labels, and when. Nothing here can be edited, so you can rely on it.

More about writing well in [Writing and formatting](editor.md).

## Breaking down and linking

- **Sub-issues** split a big issue into smaller steps, each with its own assignee and status.
- **Relationships** say how issues depend on each other: _blocks_, _is blocked by_, _relates to_, _is a duplicate of_.
- **Attachments** hold files and links.

All three are covered in [Sub-issues, relations and attachments](relations.md).

## Sharing and deleting

The **…** menu at the top of the issue offers:

- **Share**, which creates a read-only public link for people without an account, see [Sharing an issue](sharing.md).
- **Delete issue**, which removes it for good. Sub-issues are not deleted with it: they move up one level.

Copy the issue number with `⌘.` / `Ctrl+.`, or a link to it with `⌘⇧,` / `Ctrl+Shift+,`.

## Who may do what

What you can change depends on your role in the project:

- A **Contributor** (the usual role) can create issues, edit and delete **their own** (created by them or assigned to them), assign issues, and comment on everything they can see.
- A **Project admin** can edit and delete any issue.
- A **Viewer** can read and comment.

Details are in [Roles and permissions](../administration/roles.md).
