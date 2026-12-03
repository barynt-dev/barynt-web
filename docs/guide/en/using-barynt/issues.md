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

Every field of an issue is a **widget**, as on a [dashboard](dashboards.md). There are two kinds: **properties** (type, status, priority, assignee, labels, the planning fields, and project, creator, created and updated) and **content** (title, description, sub-issues, relationships, attachments, comments, activity). The main column and the sidebar are each a grid of widgets.

Click **Customize** in the issue header to change the arrangement. The bar above it is the dashboard's: **Add widget**, the note that changes only apply once saved, **Cancel** and the save buttons. While arranging, every widget keeps its normal size: ✕ hangs on the corner, and you pick the size at the bottom edge when the pointer is over a widget. Widgets that would be hidden without content (blockers, parent, links, progress, due date) show an **Example** with a note on when they appear; the **Example values** switch in the bar turns that off. Or **press and hold** a widget for about a second, with the mouse or a finger: on free space, a header or a tab. Buttons, links, list rows and text you can edit, the issue's title included, don't react to it. While you arrange, the fields themselves can't be edited. In this mode you can:

- **Move a widget:** drag it anywhere, within its column or into the other one. A dashed slot shows where it lands. With the keyboard, focus a widget: `↑`/`↓` move it within its area, `←`/`→` into another one. On a touch screen, start the drag sideways; swiping up or down scrolls.
- **Change its size** with the switch at its bottom: **Half** (half the width of its area) or **Full** (the whole row), in the main column and the sidebar alike. Properties keep a fixed height; content grows with what it holds. A half-width title leaves room for properties beside it; dividers are always full. Sizes picked earlier carry over: XS and S as half, L as full.
- **Adjust it:** click a widget to give it your own title, a style as on the dashboard (**Default** without a card, **Tint**, **Gradient**, **Full**) and colours: the **Accent** colours the whole widget; after that **Background** (where the widget has one), **Title**, **Icon** and **Text** can each get their own. Picking an accent again resets those. The palette also offers **On surface**, the neutral text colour. A gradient has a thin edge, a **Start colour** and an **End colour**, each with its own **Opacity**. The opacity slider sits under the colours of **Background** (or **Start colour** / **End colour**); the end's appears once it has a colour. For the issue's title, **Title** colours the title itself. A second click on a part's colour takes it back. A group passes its colours on to its properties, and a tab group can colour its tab names. The same panel moves it one step or removes it.
- **What a size does:** a half-width property has its name above the value, in the main column with the value large; a full-width one puts name and value on one line (labels keep their name above). A due date also says how far off it is, and is marked **Overdue** once it has passed on an open issue. Narrow widgets stack the details and drop the identifiers in lists.
- **Hide and restore:** the `×` on a widget hides it; **Add widget** in the edit bar brings it back. Only the title can't be hidden; comments and activity behave like any other widget and come back with **Add widget**.
- **Standard or card:** every widget except the title, dividers and tabs has a **Style** in its settings: **Standard** (icon and name above the content) or **Card** (a tile with the icon and the name, the content below on a background of your choice). Description, attachments, comments, labels, sub-issues and relationships show more in their card's head (see below); every other widget, properties and **Notice**, **Links** or **Number** included, gets the plain card. A property inside a group stays standard: there the group is the frame.
- **Properties** (type, status, priority, assignee, due date, story points, estimate and labels) at half width have one fixed height, whatever their style, so they line up as tiles: two side by side, rows of them in the sidebar. At full width they grow with what they hold. Their **Card** is a tile with the icon, the name small and the value beside it, all on one line, without the value's own symbol or avatar. For type, status, priority and assignee, **… in the tile** puts that symbol (or the avatar) large in the tile instead of the field's icon; at half width and in a property group, labels show as many as fit in two rows (one in a group, so its rows stay low) with **+N** for the rest, without ×: a click anywhere on the widget opens the label picker, where labels are added and removed. At full width they keep their × and **+ Label**. Type, status, priority and due date can also take on **the colour of their value** (a passed due date turns red): it replaces the accent, and the widget gets a tint unless you have picked a background. Properties don't fold.
- **Folding:** every card (and the blockers card) folds its content away behind its head: with the arrow at the right or by clicking the head. **Add** or the pencil there opens the card first. An empty card has nothing to fold and shows no arrow. A standard widget folds the same way: with the arrow beside its name or by clicking the name. Properties keep their fixed height and show no arrow. After a reload everything is open again.
- **Labels:** labels show tinted (a soft ground in the label colour). While customizing, choose **Style** **Standard** or **Card** (with symbol, name and count, foldable), **Look** **Tinted**, **Filled** (the colour itself) or **Outline**, **Symbol** **None**, **Dot** or **Tag symbol**, **Shape** **Round** or **Square**, and **Label size** **Small**, **Medium** or **Large**. More than five labels fold behind **+N**; a click shows them all. To add one, a dashed **+ Label** closes the row (**+ Add label** while there are none).
- **Description:** under **Style** choose **Standard** or **Card**: tile and name with a pencil to edit, the text on a ground of its own.
- **Attachments:** under **Style** choose **Standard** or **Card**: tile, name and the number of files, with the files (or the drop box) on a ground of their own.
- **Comments:** each comment has **React**, **Reply** and a **⋯** menu (edit, copy link, delete) beside its name; on a phone or tablet only the menu, with **Reply** under the text. Replies sit on one level, joined to the answered comment by a line. An answer to a reply quotes it in that person's colour, or just says **↩ Name** when it stands right above; pointing at it lights up the original. Other people's answers to your comments are marked **Reply to you**, and the reply field takes the colour of the person you are answering. A closed thread says who answered, how often and when last; an open one shows the last two and offers the earlier ones. The comment field rests as one line until you click it; on a phone it stays at the bottom, and a reply is written there. In the widget's settings, **Style** is **Standard** or **Card**, and independently of that **Comment view** is **Threads**, **Cards** (each comment with its replies in a card of its own) or **Timeline** (every comment and reply and every change by time on one line, with a marker per day and a filter; a reply quotes what it answers and is written in the comment field below). **Replies** sets how many replies a thread shows by itself, and long comments are cut after a few lines unless you switch that off. On a phone or tablet, hold a comment (or tap **⋯**) for a sheet with reactions and every action. Whether the oldest or newest comments come first is your own setting: the button beside the heading, or **Comment order** under Account → Navigation. The comment field stays below the comments either way.
- **Activity:** what changed on the issue, by whom and when. Under **Style** it is **Standard** or **Card**, and independently of that **List** shows two lines per change, **Timeline** puts them along a line by day (Today, Yesterday, then the date), and **Compact** gives each one line. **Time** shows how long ago (the default), the date, or both; the exact time is always in the tooltip. Runs of the same change by the same person within ten minutes fold into one line — for labels what changed in the end, for the status, priority and other values from where to where, with the number of changes. Adding or removing different things (relations, sub-issues, attachments) always stays one line each. With **Filter by kind of change** on, chips above the list narrow it to status, assignment, labels, planning, links or content. The newest eight show; **Show older** brings the rest.
- **Project, creator, created, updated:** where the issue comes from and when it changed, each a property of its own (they used to share the **Details** widget; a layout that has it gets the four in its place, with its look). They are shown, never edited: no click opens a picker. Like every property they come as **Standard** or **Card** and go into groups and tabs.
- **A divider:** its line is drawn in the quiet outline colour until you pick an **Accent** (a second click on it takes it back). **Line** picks its style (**Solid**, **Dashed**, **Dotted**, **Double**, **Thick**, **Fading**, **Three dots** or **None**, which leaves only the room and the heading). **Spacing** sets the room around it: **Tight** (the default), **Normal** or **Wide**.
- **The title:** click it while customizing and switch on **Path** (project, parent issue and identifier above the title; a click on the identifier copies it) or **Sub-issue progress** (a bar below it with how many are done; not shown on an issue without sub-issues).
- **Parent:** the issue this one belongs to, as a widget of its own like the blockers: a **Card**, a one-line **Banner** (the default in new layouts) or a **List**, with the background and colours as there. The **List view** (for the card and the list) comes as **Modern** (a row of its own for each issue) or **Classic** (one framed list), as for sub-issues; so do the **Blockers**. An issue without a parent hides the widget outside customizing. The **×** unlinks it. Relationships no longer show it; a layout saved earlier gets the widget through **Add widget**.
- **Widgets about the issue:** **Blockers** (open issues that block it, and those it blocks itself; as a **card** with all of them, a one-line **banner** or a **list** under icon and title like the other widgets, switched in the widget's settings. For the banner, **Warn about** sets whether it shows **Both directions** (the default) or **Only “blocked by”**, so it stays quiet about issues this one blocks. The **background** (Default, Tint, Gradient, Full) applies to the card or banner itself; without an accent they are orange for "blocked by" and red for "blocks"), **Progress** (sub-issues), **Time left** (until the due date), **Time in status**, **People** and **Issue family** (the parent issue and its siblings). With nothing to show, a widget is hidden outside customizing; in a tab it says there is nothing. It isn't offered while the project has the field it is about switched off.
- **How progress looks:** in the widget's settings choose the **Shape** (**Bar**, **Segments** with one part per sub-issue, or **Ring**), the **Thickness** (Thin, Normal, Thick) and whether the **big figure** shows the count (3/5) or percent. **Show the count per status** turns the line with Done, In progress and Open on or off. Once everything is done, the widget says so. The bar's colour follows the widget's accent or background colour by itself (dark on a full background); under **Colours** › **Bar** pick one of its own or switch on **Colour like the status** (green done, amber in progress).
- **How time left looks:** the same settings as progress, with **Bar** or **Ring**. Under **Colours** › **Bar**, **Colour as a traffic light** makes it green with time to spare, amber from two days before the due date or once 80 % of the time is gone, red when overdue; without a colour of its own it is red when overdue anyway. The **big figure** shows the days, or how much of the time since the issue was created is gone; below it, **Created** and **Due** if you like. Once the issue is done, the widget shows a check instead of a countdown.
- **How time in status looks:** the same settings as progress. The **Shape** is **Bar** (each status's share, the longest first), **Timeline** (the stints in order) or **Ring**; the **big figure** shows the **Total** or the time in the **Current status** (the total once the issue is done). The current status stands out in the list below. Without a colour on the widget each status has its own; with an accent or a colour of its own under **Colours** › **Bar** they become shades of it, the longest strongest. **In the statuses' colours** always keeps the statuses' own.
- **How people looks:** the **Shape** is **List** (a row per person with their roles), **Avatars** (a stack with the number of people; the assignee ringed) or **Tiles**. Add the **Picture size** (Small, Normal, Large), **Show roles** and **Also who changed something** (with the number of changes). Assignee and creator come first, then whoever did the most. The “Assigned” role follows the widget's colour; under **Colours** › **Assignee** pick one of its own.
- **How the issue list looks:** under **Issues** choose **Alike** or **Latest in the project**. For alike ones, **In common with this issue** sets what they have to share – **Label**, **Assignee**, **Created by**, **Type**, **Priority**, **Status**, several at once too (then all of them; for labels at least one). The top of the widget says what it compares by, with this issue's values (“Like NIM-2: Label Bug, Feature · Type Bug”); with labels each row shows as dots which it shares, and those with the most come first. Add **How many** (3, 6, 10), **List view** and **Done issues too**. If the issue itself lacks a value (no label, nobody assigned), the widget says so.
- **How sub-issues and relationships look:** click the widget while customizing and choose under **Style** **Standard** or **Card**, and independently of that under **List view** **Modern** (each issue a row of its own, the default) or **Classic** (one framed list). The card shows the name, a summary (with a progress bar for sub-issues) and the list on a background of your choice.
- **Your own content:** **Notice**, **Issue list** (open issues with the same label, assignee or reporter, or the latest ones), **Links**, **Embed** (a website or image, `https` only) and a **Number** about the project. Click the widget while customizing to set its content; a notice, links and an embed open their settings as soon as you add them. A widget without content stays hidden outside customizing. It belongs to the layout: saved as the project default, everyone sees it on every issue of the project.
- **Notice:** a text, headline and button every issue of the project carries, shown like the blockers: as a **banner** (the default), a **card** or plain **standard** text. Pick a **tone** (info, warning, critical, good, neutral) for its colour and symbol, or choose another symbol. Like every widget it is saved with the layout, so as the project default everyone sees it.
- **When a notice shows:** under **When does it show?** choose **Always**, or **Only if …** and add conditions: the issue's status, priority, type, assignee, reporter or a label (any of the values you pick), or facts such as overdue, due within 3 days, no due date, no assignee, blocked, is or has sub-issues, no description, no estimate. **Not** turns a condition around. With several conditions, **All** or **Any one** decides. Further options: a notice can be closed with × (remembered per issue and browser; it comes back when its text changes), hidden on closed issues, hidden from a date on, and carry a button with an address. While you customize, a notice that doesn't apply stays visible, dimmed, with the reason. Notes from older layouts keep working.
- **Links:** up to 12 addresses, each with a name (without one the link shows its domain). Under each row you see at once whether it is a valid web address (`https` or `http` only, `figma.com` becomes `https://figma.com/`, duplicates are flagged, anything else isn't stored). Pick **Tiles**, **List** or **Chips**, show the address under the name, and switch the **website icons** on or off: the browser loads each icon straight from the linked site (no third-party service), and a site without one shows a globe. Links open in a new tab. The widget can't check that a page is online.
- **Styling a note (older layouts):** the text is Markdown: `**bold**`, `- ` for a list, `- [ ] ` or `- [x] ` for a task, `# ` for a heading, and addresses become links. Under **Style** pick **Text**, **Hint** (a tinted box with a symbol such as info, tip or warning) or **Quote**, under **Text size** small, normal or large. The box, the line, the symbol and the links follow the widget's accent colour.
- **Add structure:** **Add widget** opens a gallery like the dashboard's: the widgets and a search on the left, a preview in every size on the right. A click on a preview adds the widget like that. It also offers a **Divider** (a line, with its title as a heading; up to twelve, in the main column or the sidebar), a **Property group** (pick the properties) and **Tabs** (pick at least two content widgets). A new divider sits at the end of the main column; drag it into place.
- **Group properties:** hold one property over another until the preview appears, then let go. Both now share one widget; drop more properties into it. A group can also carry an icon in front of its title. While arranging, a line above the group carries its name, and the **Ungroup** button floats on its corner. Drag the name to move the whole group; click it (or anywhere else on the group that isn't one of its properties, or **Group settings** in a property's panel) for the settings: style (**Standard**, or **Card**: the background around the properties, which stand on it — a property with a background of its own becomes a tile in it; a head appears only if you give the group a title or an icon), title, icon, size, arrangement, columns (side by side: at most 2, 3 or 4), row height (one under the other: **Compact**, **Normal** or **Spacious**), names shown or hidden, dividers, background and accent. In the version without a side column (phone, tablet, side panel) a group has two settings of its own: **Fold on phone** (**Off**, **Open** or **Closed** to start with) turns its head into a button that folds the properties away, even when the group has no title (it then reads “Properties”), and **Pin on phone** shows, once the group has scrolled away, a line with its type, status, priority and assignee below the issue's header. Both are off while arranging. Under **Properties** the settings list the group's properties in order (a click on a name opens that property's own settings): move one with the arrows, take it out with × (it stays on the page, right after the group; the last one stays, **Ungroup** takes the group apart), and **Add property** puts in any property the project shows that isn't in the group yet, from elsewhere on the page or removed. A property in a group keeps a **background** of its own (Tint, Gradient, Full, set in its own panel): its tile takes it, in its own colour or else the group's.
- **Put content in tabs:** hold one content widget over another until the tab preview appears. Drop any widget on a tab bar to give it a tab of its own there, or onto an open tab to add it. Drag a tab sideways to reorder it (`Alt` + `←`/`→`), onto another tab bar to move it there, or out of the bar to turn it back into widgets; you can just as well drag a widget out of a tab's content. A tab without a widget goes away, and once only one is left the bar goes too and it is an ordinary widget again. Double-click a tab, or press `F2`, to rename it.
- **Counts on tabs:** comments, sub-issues (done/total) and relationships show their number as a badge. In a tab you add sub-issues and relationships with the last row of the list, or with the dashed button while it is empty. A bar that scrolls fades on the side where there is more.
- **Move a tab group:** while customizing, drag it by its bar (a free spot between or beside the tabs) or its edge to move the whole group, every tab with it, to another place in the main column. A tab itself still moves only that tab.
- **Arrange a tab group's tabs:** its settings start with **Tabs**, a card per tab: type over its name (and, while **Symbols in tabs** is on, pick its symbol in front of it, or go back to the widget's own), move it with the arrows, and see its widgets as chips (a click on a name opens that widget's own settings). **+ Widget** puts another widget from the page into that tab (a tab can hold several), × takes one out into the main column right after the group, and **New tab** turns any widget into a tab of its own. A bar keeps at least two tabs; to take it apart, drag the tabs out of it.
- **Ungroup tabs:** the button on a tab group's corner puts the widgets of its tabs into the main column, in tab order, where the group stood. This includes **Comments** and **Activity**: while arranging they are a tab group like any other, which you can move, style or ungroup.
- **Style a tab group:** as with a widget, while customizing, click anywhere on the group that is not a tab or one of its widgets to open the settings. They offer the tab style (underline, pills, segmented), tab width, tab icons (on by itself when comments, activity or the issue's origin and times are among them), tab names, background and accent, and for tabs in the main column also their size.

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
