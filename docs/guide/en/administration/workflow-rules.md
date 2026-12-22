---
title: "Workflow rules"
description: "Decide which status changes are allowed, what an issue needs first, and what happens when it arrives."
sidebar:
  order: 3
---

Without rules, an issue can move from any status to any other. Under **Workspace Settings → Workflow** you can change that, one status at a time: lock a move back to the backlog, let only project admins close issues, ask for an assignee before work starts, or assign whoever moves an issue. This needs _Manage statuses, priorities, and issue types_, like the [statuses](workflow.md) themselves.

![The workflow page with blocks on top and one card per status](../../assets/en/workflow-rules.webp)

## Blocks

The page has two parts: the **blocks** on top and one **card per status** below, grouped by category. To add a rule, drag a block onto a status. On a phone, or without a mouse, tap the block and then the status. A block that needs a choice (which statuses, roles or fields) asks for it first. Click a rule on a card to change its choice, and the **×** to remove it.

| Block | Group | What it does on the status it sits on |
| --- | --- | --- |
| **Forward only** | Moves | From here only to statuses further along the board. |
| **No way back** | Moves | From here never back to a backlog or not-started status. |
| **Only from…** | Moves | Into this status only from the chosen statuses. |
| **From anywhere** | Moves | Into this status from any status, whatever the other move rules on the same level say. Useful for Canceled. |
| **Only roles…** | Conditions | Only people with one of the chosen project roles may move issues here. |
| **Required fields** | Conditions | An issue needs the chosen fields (assignee, story points, estimate, due date, labels) before it may move here. |
| **Sub-issues done** | Conditions | Every sub-issue has to be closed first. |
| **Assign the mover** | Automation | On arrival, whoever moved the issue gets it, if nobody is assigned. |
| **Parent follows** | Automation | On arrival, once all sub-issues of the parent are in this status's category, the parent moves here too. Only if the mover could move the parent by hand: they may edit it, and its project's rules allow the move. |

Open a card with the arrow next to its name to see **Moves on to**: every other status, as a chip. Tap one to lock the move from this status to it, tap it again to allow it. A dashed chip is locked by another rule (such as **No way back**) and changes with that rule.

People who can manage the workflow pass every **Only roles…** rule, so nobody locks themselves out.

## Templates

**Apply a template…** replaces the page's rules with a ready set. Templates go by category, so they fit your own statuses:

- **Free**: no rules.
- **With review**: Done only from the review status (the last In progress status), no way back from review, an assignee before work starts.
- **Step by step**: once started, never back to the backlog; canceling always works.
- **Approval**: only project admins close issues, with an assignee and every sub-issue done.

After a template, every rule can be changed like one added by hand.

## How it shows when working

- **Board**: while you drag a card, the columns it may not go to are striped. Dropping it there anyway leaves it where it was and says why.
- **Status pickers**: a locked status is greyed out, with the reason next to it ("not from In Review", "only Project Admin").
- **Required fields**: instead of an error, a small window asks for the missing fields and moves the issue with them.
- **API and MCP**: a refused change answers with `422` and the code `transition_not_allowed` or `missing_fields`. Send the missing fields in the same request.

Moving an issue to another project, imports and integrations don't check the rules: they map values, nobody picked a move.

## Rules in a project

A project has the same page under its settings. The workspace's rules apply there too and are marked **Workspace**. Rules added in the project apply only there, on top of the workspace's. They can only add restrictions: a project's **From anywhere** lifts the project's own move rules, not the workspace's. A template in a project only replaces the project's own rules.

> [!NOTE]
> Deleting a status removes the rules on it. The [audit log](audit.md) records every change to the rules.
