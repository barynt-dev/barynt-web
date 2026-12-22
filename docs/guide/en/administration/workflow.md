---
title: "Statuses, priorities and types"
description: "Add, rename, recolour, reorder and delete the statuses, priorities and issue types of your workspace."
sidebar:
  order: 2
---

Every workspace starts with the usual statuses (Backlog, Todo, In Progress, In Review, Done, Canceled), priorities (No priority, Low, Medium, High, Urgent) and issue types (Feature, Bug, Improvement, Task, Chore). Each has its own page under **Workspace Settings**: **Statuses**, **Priorities** and **Issue types**, next to Labels. This needs _Manage statuses, priorities, and issue types_, which owners, admins and managers have, see [Roles and permissions](roles.md).

![The statuses settings page](../../assets/en/workflow.webp)

The changes apply right away to every project of the workspace that uses the value. A project can also switch off workspace values it doesn't need and add values of its own, see [Project settings](project-settings.md#statuses-priorities-and-types). Anyone who has a board or list open meanwhile gets a note to load the new state.

Which status changes are allowed, and what an issue needs first, is set on the **Workflow** page, see [Workflow rules](workflow-rules.md).

## Statuses

Statuses are grouped by their **category**, which decides what a status means:

| Category | Meaning |
| --- | --- |
| **Backlog** | Open, not planned yet. New issues start in the first backlog status, unless another status is marked as the default. |
| **Not started** | Open and planned, but nobody is working on it. |
| **In progress** | Open, being worked on. With two or more, the last one counts as "In review" on dashboards. |
| **Done** | Closed and finished. Moving an issue here closes it. |
| **Canceled** | Closed without being done. Doesn't count as finished work. |

Click **New status**, give it a name and pick its category, colour and icon (**Automatic** uses the category's icon). The **short name** is shown where space is tight. Two switches decide whether the status gets its own **column on the board** and whether it is the **default** for new issues.

A new status goes to the end of its category. To change the order, drag a row by its handle (or focus the handle and use `Space`, the arrow keys and `Space` again). Dropping it into another category's group moves it to that category. Issues follow: if a status moves from an open category to Done or Canceled, its issues are closed, and the other way round they are reopened.

A workspace always keeps at least one open status and one Done status, so issues can still be started and finished.

## Priorities

Priorities are listed from the lowest to the highest. **No priority** always stays at the bottom and can be renamed and recoloured, but not moved or deleted. Mark a priority as **Urgent** to have dashboards count its issues as urgent; the highest priority that isn't urgent also counts towards "Needs attention".

A new priority goes on top. When you drag priorities into a new order, every issue keeps the priority it had, and so do saved views and dashboard filters.

## Issue types

Types have a name, a colour and an icon. Drag them into the order the pickers should show. A workspace keeps at least one type.

## Keys

Each value gets a **key** from its name when it is created, such as `in_qa` for "In QA". The key never changes, even when you rename the value. The [API](../integrations/api.md) and [MCP](../integrations/mcp.md) name statuses and types by their key, so scripts keep working after a rename.

Priorities are named by their **level** instead (the number shown next to the key when you edit one; 0 is "No priority"). Reordering priorities changes their levels, so a script that uses a fixed number should look up the current levels first (`list_priorities`, or the workspace's priorities in the API).

## Deleting a value

Click the bin on a row. A value no issue uses is deleted after a confirmation. If issues use it, choose under **Move to** where they go instead: those issues, and every saved view, dashboard widget and issue layout rule that names the value, move to your choice. Issues of a deleted priority move to **No priority** unless you pick another one.

> [!NOTE]
> Deleting can't be undone. The [audit log](audit.md) records who created, changed, reordered or deleted values.
