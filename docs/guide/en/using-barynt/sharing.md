---
title: "Sharing an issue"
description: "Show an issue to someone without an account, or hand it directly to a colleague: a read-only public link, an email, or a message inside Barynt."
sidebar:
  order: 10
---

Sometimes the person who needs to see an issue is not in your workspace: a client who reported a bug, a freelancer, a manager from another department. Barynt has three ways to share, from open to private.

## A public link

Public links work only in public projects. Suspending the workspace or archiving the issue or project blocks access. Moving the issue to another project permanently revokes the link.

Open the issue, click **Share** (the share icon in its topbar) and switch on **Public access** under **Public link**. Barynt gives you an address that anyone can open in a browser, **without signing in**.

![The share dialog of an issue](../../assets/en/share-modal.webp)

What the person sees is a clean, **read-only** page with the issue's title, description, assignee, status, type, priority, details (project, creator, created, updated) and the comments. Which of these show, and whether labels, the planning fields or custom fields join them, the project decides per widget: **Show on the public page** under **More options** in the widget's settings (see [Arranging the page](issues.md#arranging-the-page)). It applies once the layout is saved as the project's or the workspace's default. They do **not** see attachments, other issues or the rest of your workspace, and they cannot comment or change anything. A note at the bottom invites them to join if they would like to take part. It looks like the issue page in Barynt (property tiles, description, comments and the other widgets as cards) and follows the visitor's system theme, light or dark; the sun or moon at the top switches it.

![What the recipient sees](../../assets/en/share-public.webp)

- The link works for **30 days**, then it stops by itself. The page shows the date.
- You can **turn sharing off** at any time. The link is dead from that moment. Creating a new link gives a new address, and the old one stays dead.
- Only one link exists per issue.
- Creating and turning off a link are both written to the audit log, so you can always see who shared what.

> [!WARNING]
> Anyone who has the link can read the issue, so treat it like a password-protected document without the password. Do not put it in a public place. If an issue contains confidential details, share it with a person instead.

Creating the link needs the permission _Create and revoke the public read link for an issue_. Contributors, project admins and the roles above them have it, viewers do not.

## With a colleague

In the same panel, choose **Share with people…**, pick the person and add an optional message. They get an **Issue shared** notification in their inbox (and by email, if they have turned that on). It is a gentle way of saying "please have a look at this", without assigning it.

## By email

Choose **Email** among the channels below the public link, type an address and send. The recipient gets an email with the link to the issue's public page. If the issue has no public link yet, Barynt creates one for this. So everything above about the public link applies here too. This needs a mail server, see [Email](../administration/email.md).

## Which one to use

| You want to… | Use |
| --- | --- |
| Show an issue to someone outside, once | **Public link**, then turn it off |
| Get a teammate's attention without assigning | **Share with people** |
| Let an external person take part over time | [Invite them to the project as a guest](../administration/members.md) |
