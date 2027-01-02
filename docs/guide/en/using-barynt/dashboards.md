---
title: "Dashboards"
description: "Numbers and charts that answer: what is open, what is late, who is busy, and are we getting faster? Arrange them yourself."
sidebar:
  order: 7
  badge: New
---

A **dashboard** turns the issues of a project, or of the whole workspace, into a picture. It is made of **widgets**: small tiles with a number, a chart or a list. You decide which ones you want and where they sit.

![The dashboard of a project](../../assets/en/dashboard.webp)

## Where to find it

- **Workspace dashboard:** _Dashboard_ at the top of the sidebar. It covers all projects you can see.
- **Project dashboard:** the _Dashboard_ tab (or sidebar entry) inside a project.

## Reading a dashboard

Two switches at the top control everything on the page:

- **Time range:** 7 days, 30 days, 90 days or 12 months. The trend arrows always compare with the period before.
- **Scope:** **All** shows the whole project or workspace, **Mine** only your own issues. Seeing _All_ needs a permission (_See the dashboard numbers of the whole project_). Without it (the usual situation for team members), you see your own numbers, and the page says so.

### What the standard widgets tell you

| Widget | The question it answers |
| --- | --- |
| **About** | What is this project, who is in, how many issues are open? |
| **Open, In progress, Overdue, Closed** | The four numbers a lead checks first, each with its trend against the previous period. |
| **Status** | How is the work spread across Backlog, Todo, In Progress, Done? |
| **Created and closed** | What came in and what got done, per day, week or month. Where the blue bars outrun the green, the backlog is growing. |
| **Needs attention** | What is at risk: overdue, urgent and unassigned, urgent, or in progress but untouched for two weeks. By default only what concerns you: assigned to you, reported by you, or urgent without anyone on it in a project you are a member of. **Show: All** in the widget's filter window lists every such issue the dashboard covers (the dashboard's **Mine** still narrows it to yours). Its title opens the whole issue list (sub-issues included, as the widget counts them) with the same filter, and **Show all** below appears when not everything fits. The Issue list widget does the same. |
| **Workload** | Who has how much open, split into in progress and not yet started. |
| **Progress bar** | How much of a chosen set is done, for example everything labelled `Release 2.4`. |
| **Projects** | Every project with its open issues, one click away (workspace dashboard). |

## More widgets

Click **Customize**, then **Add widget** (on a tablet or phone, the floating plus button). A window opens on the left and **stays open** after adding; the dashboard moves aside and stays bright and usable (below 900px the window comes up from below). A widget's settings also stand beside it without dimming the dashboard. A click beside them doesn't close them (**Done**, ✕ and `Esc` do); a click on another widget shows its settings. Every widget is a card with its name and a preview. A click opens it in detail in the same window: a big preview, the description, every size to pick from and the settings that matter most (title, what it shows, background, all colours), which the preview shows at once; **More options** holds the filter and elements; **Add** puts it at the end and goes back to the cards, a counter shows how many came along. With a mouse you can also **drag** a card, the big preview in the detail or one of the sizes (in that size) **onto the dashboard**: the dimming goes, a dashed area the widget's size shows where it lands (before the widget under the pointer, after it from its right half on), and letting go puts it there; from the detail with everything you set. Letting go over the window, or `Esc`, cancels. The search field is active at once: typing filters, **↓** jumps to the cards, the arrow keys move over them, **Enter** opens the card, **Esc** steps back and then closes the window. The tabs above pick a group. Drag the panel's edge to change its width; a widget's settings always have the same width (on an issue too), whichever of the two you drag, and the browser remembers it. Your own widgets are under **Custom widgets**; you edit, remove or build them there (**New widget**), all in the same window.

| Group | Widgets |
| --- | --- |
| **Numbers** | Number (open, in progress, overdue, closed, cycle time and more), Progress bar |
| **Charts** | Distribution (ring or bars by status, priority, type, assignee, label or project), Created and closed, Progress (burn-up), Cycle time, Cumulative flow, Time in status, Workload, Matrix (two properties against each other, as a heat map), Age of open issues |
| **Lists** | Needs attention, Issue list (any filter), Activity |
| **Overview** | About, Members, Teams, Labels, Projects, Links, Shortcuts |
| **Free-form** | Note (goals, text, links), Embed (a website or an image), Custom widget |

Most widgets can have their **own filter** on top of the dashboard's, so one tile can show "bugs only" while another shows everything.

Custom fields work in widgets too: filter by them, group a distribution or a matrix by a choice, a person or a yes/no field, split a time series by one, or add up a number field instead of counting issues (for example the total deal value per customer). A click on a part opens the board filtered to that value.

## Making it yours

Click **Customize** at the top right, or press and hold a widget for about a second. You can now:

- **Drag** a widget to a new place.
- Change its **size** with the small buttons beneath it: **S**, **M**, **L**, **T** (tall), **XL** or **W** (full width).
- Click a widget and, under **Colours**, pick the **Accent**, which colours the whole widget. Then colour its **Background** (where it has one), **Title**, **Icon** and **Text** one by one; picking an accent again resets them. The palette also offers **On surface**, the neutral text colour. A gradient has a thin edge, a **Start colour** and an **End colour**, each with its own **Opacity**. The opacity slider sits under the colours of **Background** (or **Start colour** / **End colour**); the end's appears once it has a colour. A second click on a part's colour takes it back.
- **Remove** it with the **×** in its corner: with a mouse it appears when the pointer is over the widget, on a touch screen it is always there.
- **Add** more with _Add widget_. On a tablet or phone this is the floating plus button.
- **Step back** and **forward** with **↶** and **↷** in the middle of the bar, or with `⌘Z` and `⇧⌘Z`.
- Check how the arrangement looks on a narrow screen with **Wide** and **Compact**. It is the same arrangement, shown at a phone's width.

> [!NOTE]
> On a phone the arrows and the size switch are not shown on the widget, only the × to remove it. Tap the widget for the rest: its settings have **Size**, the arrows to move it, and **Remove** too.

When you are done, you choose how to save. The button shows the most common way, the others sit behind the arrow beside it; an **Unsaved** marker shows that something is open:

| Button | What it does |
| --- | --- |
| **Save for me** | Your own arrangement. Everyone else keeps the default. |
| **Save for everyone** | Makes this the default for everyone who has not changed their own. Needs the permission _Set the default dashboard layout_, which workspace owners, admins, managers and project admins have. |
| **Save as new view** | Keeps this dashboard, with its filter, as a [view](views.md) of its own, for example "Mobile team dashboard". |
| **Cancel** | Goes back to the last saved state. |

![The dashboard in edit mode](../../assets/en/dashboard-edit.webp)

## Your own widgets

Cannot find what you need? Build a **custom widget** from building blocks: numbers, progress bars, distributions, time series, matrices and issue lists, each with its own filter. Start from a template (_Sprint status_ is a popular one), name it, and tick **Share in the workspace** if everyone should find it in their gallery. Only you can change a widget you shared. Widgets already placed on dashboards stay when the custom one is deleted.

![The widget gallery](../../assets/en/widget-gallery.webp)

## Good to know

- **Cycle time** is the time from creating an issue to closing it, shown as median, P75 and P95. Only closed issues count.
- A _closed_ issue is one whose status became _Done_ or _Canceled_. Reopening it takes it out of the closed numbers again.
- Everything on a dashboard respects permissions: you only ever see issues from projects you can see.
