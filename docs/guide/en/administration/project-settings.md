---
title: "Project settings"
description: "Everything you can adjust for one project: its details and visibility, who is in, its statuses, priorities, types and labels, which fields issues have, and its activity log."
sidebar:
  order: 7
---

Open a project and click **Settings** (or the _Project_ tab at the top of any settings page). The left-hand menu has ten entries. Most need the **Project Admin** role, see [Roles and permissions](roles.md).

![The general project settings](../../assets/en/project-settings.webp)

## General

- **Picture, name and color** identify the project in the sidebar, on tabs and on the board. The **description** is one line for the overview.
- **Identifier** is the prefix of every issue number, like `NIM` in `NIM-12`. Choose it carefully: it is part of the numbers people quote.
- **Project path** is the part of the address that belongs to the project, like `/project/web-app`. It does not change when you rename the project, so shared links keep working.
- **Visibility:** **Public** (every workspace member is added automatically) or **Private** (only people added by hand). Switching to private takes access from nobody who is already in. Remove people you no longer want under _Members_.

At the bottom, the **Danger zone** deletes the project with all its issues, for good. Barynt tells you how many issues that is and asks you to confirm.

## Members

Everybody who is in the project, with their **role** and status.

![The members of a project](../../assets/en/project-members.webp)

- **Add member** opens a dialog with two tabs: **From workspace** (pick existing members, with a search box) and **By email** (invite someone new, see [Members and invitations](members.md)).
- Change a person's **role** with the dropdown on their row. A role marked _inherited from the workspace_ is the starting value from their workspace role. One marked _via team_ comes from a [team](teams.md). Set a role here to override it for that person.
- **Revoke project role** removes someone from the project. They stay in the workspace.

## Invitations

Open invitations to this project, and the project's **invite link**: pick a role (for people from outside, _Guest_) and how long it is valid, then generate the link.

## Roles and permissions

The roles that exist **only in this project**, next to the shared defaults and the workspace's project roles. Use it to create a role for a special case. How roles work is in [Roles and permissions](roles.md).

## Statuses, priorities and types

Three pages, **Statuses**, **Priorities** and **Issue types**, list what issues in this project can get. They need _Manage statuses, priorities, and issue types_ in the project, which the Project Admin role has.

![A project's statuses](../../assets/en/project-workflow.webp)

- Values marked **Workspace** come from the workspace and are changed there, see [Statuses, priorities and types](workflow.md). The switch on their row decides whether this project **uses** the value. A value it doesn't use is no longer offered in the pickers. Issues that already have it keep it, and the board shows its column only as long as such issues are left.
- **New status** (and so on) creates a value that exists **only in this project**. It works like a workspace value: edit, drag into order, delete with **Move to**. On the board a project's own status sits within its category, after the workspace's.
- A project always keeps one open and one Done status and at least one type, so you can't switch off the last of them. **No priority** can't be switched off.

Views across projects, like the workspace board, show another project's own values only where issues use them, with the project's name next to the value ("Security Review · Platform"). An issue moved into a project that doesn't offer its values gets new ones, see [Issues](../using-barynt/issues.md).

The project's **Workflow** page adds rules for status changes on top of the workspace's, see [Workflow rules](workflow-rules.md#rules-in-a-project).

## Labels

Labels group issues across status and priority. There are two kinds, shown on two tabs:

- **Project labels** belong to this project and exist only here. Create them with **New label**, pick a color, and see how many issues use each. Deleting one removes it from all issues of the project, for good.
- **Workspace labels** come from the workspace. Here you can **hide** the ones this project does not want, and show them again later.

## Fields

Not every team wants every field. Switch them on and off for this project:

| Field | Default |
| --- | :---: |
| Priority | on |
| Attachments | on |
| Labels | on |
| Relationships | on |
| Due date | off |
| Story points | off |
| Time estimate | off |

A switched-off field disappears for everyone from the issue page, the list, the board cards, the filter menu and print. Data already entered is kept, so you can switch it back on later.

Where a field sits on the issue page is set in the issue's layout (**Customize** in an issue's header). You can switch a field off and back on right there too, without opening this page: in its widget's settings or under **Add widget**. See [Issues in detail](../using-barynt/issues.md#arranging-the-page).

## Custom fields

The project's own custom fields, next to the ones every project gets from the workspace (listed for reference; those are changed in the workspace settings). They work the same way, see [Custom fields](workspace.md#custom-fields). Under **Fields** each custom field that applies here has its own switch, so the project can turn off a workspace field it does not need.

## Activity

A log of what happened in this project: issues created and deleted, status and assignee changes, members added and removed, role changes, visibility changes. It needs the permission _View the audit log_ in the project. See [Audit log](audit.md).
