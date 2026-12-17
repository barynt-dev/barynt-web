---
title: "Webhooks"
description: "Let Barynt tell other systems when something happens: a signed message to an address of your choice, the moment an issue, comment or shared view changes."
sidebar:
  order: 3
---

With a **webhook**, Barynt calls **you**. Whenever something you care about happens in the workspace, it sends a message to an address you choose. That is how you post new bugs into a chat channel, start a build when an issue moves to _In Review_, or keep another system up to date without checking again and again.

![The webhooks of a workspace](../../assets/en/webhooks.webp)

## Examples of what teams do with it

- **Chat notifications:** a message in your team channel for every new _Urgent_ bug.
- **Automation:** when an issue is created with the label `Customer`, open a ticket in the support system.
- **Reporting:** copy every change into a data warehouse.
- **Syncing** a spreadsheet, a status page or a customer portal.

Some of these need a developer, or a tool like Zapier, Make or n8n that can receive a webhook. The settings page itself needs no code.

## Setting one up

Open **Workspace settings → Webhooks** (you need the permission to manage webhooks, which owners, admins and managers have) and click **New webhook**. For a webhook of your own, see [Personal webhooks](#personal-webhooks).

![Creating a webhook](../../assets/en/webhook-dialog.webp)

The dialog has two steps.

1. **Destination and scope:** The **endpoint URL** is the address that should receive the messages, for example `https://example.com/webhooks/barynt`. It must start with `https://` or `http://` and name a real host (a domain such as `hooks.example.com`, `localhost` or an IP address); a user name or password in the address isn't allowed. The dialog checks this as you leave the field. Use HTTPS, because the messages carry the content of your issues.
   Below it you choose the **projects**: **All projects**, including ones created later, or **Picked projects**. You can only pick projects you can see yourself, and only someone who sees every project, such as an owner or admin, can pick all of them. **Next** takes you to the second step.
2. **Select events:** Choose the **events**, grouped into issues, comments and views. A group's checkbox picks all of its events, a click on its name opens or closes it. The search finds an event quickly, **Only new** picks every "created" event and **Everything** picks all. At least one. The bottom line says what is still missing, and once everything fits, how many events and which projects you picked. A click on the address at the top (**Edit**), or **Back**, returns to the first step.
3. Click **Create webhook**. The dialog closes and the page shows **“Webhook created – save your signing secret”** with the **secret**. It is shown only this once: copy it now. If copying doesn't work, the secret is selected so you can copy it by hand. The receiver needs it to check that a message really came from your Barynt.

The list shows each webhook as a card with the events it listens to, the **projects** it reports on (click them to change the selection), its **last delivery** and a switch to turn it **on or off**. A webhook that has never delivered anything says so ("No delivery attempts yet"). **Deleting** one stops it immediately.

The last delivery is the receiver's HTTP status in the usual colours: green for success (`2xx`), blue for a redirect (`3xx`; Barynt does not follow it, use the final address), amber when the receiver refused the message (`4xx`), red when it failed (`5xx`) or no answer came at all ("Failed"). Point at the status, or tap it, to read what the code means. When a delivery was refused or failed, clicking the status unfolds **what went wrong** and what to check; for a connection error it also shows the raw error, such as `fetch failed (ECONNREFUSED)`.

A webhook's address and events cannot be edited afterwards; its projects can. To change them, create a new webhook and delete the old one. The same goes for a **new secret**, for example after it leaked: delete the webhook and create it again.

Webhooks belong to **one workspace** and only report events of that workspace. A project's issues, comments and shared views all count, whoever changed them and wherever: in the app, through the [REST API](api.md) or by an AI assistant through [MCP](mcp.md).

### What a webhook may see

A webhook reports events from the **projects picked for it** and nothing else; a shared view of the whole workspace counts for every webhook. Whoever picks may only pick projects they can see themselves, so a manager who is not in a private project cannot send its events anywhere. An issue's parent, sub-issues and relations in a project outside the selection are left out of the message (`null` or missing from the list).

A webhook belongs to the workspace, not to the person who set it up: it keeps working when they leave. Picked projects you cannot see show only as a number ("+1 project you can't see"); when you change the selection, they stay picked.

After an update, every existing webhook gets the projects its creator can see at that moment, or **All projects** if that is every one. A webhook whose creator has already left gets none and is turned off. Each one that lost something is noted once in the [audit log](../administration/audit.md) ("Webhook limited to its creator's projects" or "Webhook turned off: its creator is gone"), and the server's log lists them when it starts (`barynt logs`); on an install from source, `bun run webhooks:audit` does the same. Until the server has started once, such a webhook shows "Moves to a project selection at the next server start".

## Personal webhooks

A workspace webhook is shared configuration for the whole team. For your **own** automation, such as a Zapier flow when an issue is assigned to you, set up a **personal webhook** under **Account → Developer → Webhooks**. Every member can, except guests (the permission `webhook.personal`, see [Roles and permissions](../administration/roles.md)).

It works like a workspace webhook, with the same address, events, secret, status and switch, but it differs in what it reports:

- It delivers **exactly what you can see**, checked again for every message. Join a project and its events start arriving; lose access to it and they stop. There are no projects to pick.
- Under **Scope** you choose **All events** or **My issues**. **My issues** narrows it to issues that are assigned to you, that you created or watch, or that mention you. Events of shared views never count as yours. You choose this when you create it and can change it by clicking the filter on its card.
- If you leave the workspace or your account is deactivated, it delivers nothing more, and the same goes when your role no longer allows personal webhooks. If your account is deleted, it is deleted too.
- It only sends to **public addresses**: not to `localhost` or a private network such as `10.x` or `192.168.x`, so nobody can make the server reach internal services. If your automations run inside your own network, whoever runs Barynt can allow it with `WEBHOOK_ALLOW_PRIVATE_NETWORKS=true` (see [Configuration](../getting-started/config.md)).
- You can have up to ten per workspace.

Personal webhooks belong to one workspace, like the account page you open them from: switch the workspace to set one up for another.

Workspace admins (anyone who may manage webhooks) see a list of the members' personal webhooks under **Workspace settings → Webhooks**: whose each one is, how many events it listens to, its filter and its last status. They never see its address or secret. They can **block** one: it then delivers nothing and shows "Blocked" to its owner, who can delete it but not turn it back on until an admin unblocks it. Creating, deleting, blocking and unblocking are noted in the [audit log](../administration/audit.md).

## Events

| Event | When |
| --- | --- |
| `issue.created` | An issue is created. |
| `issue.updated` | An issue changes. The message carries the **whole current issue**, not just the difference. |
| `issue.deleted` | An issue is deleted. The message is a short snapshot (id, reference, project, title). |
| `comment.created` | A comment is written (also a reply). Editing or deleting a comment sends nothing. |
| `view.created`, `view.updated`, `view.deleted` | A **shared** view changes. Private views never trigger anything. |

Every event with a complete example message is on the page [Webhook events](../api-reference/webhook-events.md).

## What a message looks like

Barynt sends an HTTP `POST` with these headers and a JSON body:

| Header | Content |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-Barynt-Timestamp` | When the message was sent, in milliseconds since 1970. |
| `X-Barynt-Signature` | The signature of the message, made with your secret. |

```json
{
  "event": "issue.created",
  "timestamp": 1772870400000,
  "data": {
    "id": "i_4k2n1x",
    "ref": "WEB-42",
    "title": "Fix broken checkout flow",
    "status": "backlog",
    "priority": 2,
    "type": "feature",
    "labels": [{ "id": "l_9f2a1b", "name": "frontend" }],
    "assignee": null,
    "reporter": { "id": "u_1a2b3c", "name": "Alex Kim" },
    "project": { "id": "proj_9f8e7d", "name": "Website Relaunch" }
  }
}
```

`event` says what happened, `timestamp` when, and `data` carries the issue, comment or view in the same shape as in the [REST API](../api-reference/issues.md).

## Checking that a message is genuine

Anybody who knows the receiving address could send fake messages to it. That is why every delivery is **signed**. The receiver computes the same signature and compares:

```text
signature = hex( HMAC-SHA256( secret, timestamp + "." + rawBody ) )
```

Use the **raw body exactly as received**, before any JSON parsing, and the `X-Barynt-Timestamp` header. The signature is hex-encoded, without a prefix. In Node.js:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function isGenuine(secret, timestamp, rawBody, signature) {
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`) // timestamp, a dot, the raw body
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
```

In Python:

```python
import hmac, hashlib

def is_genuine(secret: str, timestamp: str, raw_body: bytes, signature: str) -> bool:
    expected = hmac.new(secret.encode(), f"{timestamp}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
```

Also reject messages whose timestamp is older than a few minutes (say five). That stops someone replaying an old message: because the timestamp is part of what is signed, they cannot simply change it.

A complete little receiver, with Express:

```js
import express from "express";

const app = express();
app.post("/webhooks/barynt", express.raw({ type: "application/json" }), (req, res) => {
  const timestamp = req.get("X-Barynt-Timestamp");
  const signature = req.get("X-Barynt-Signature");
  const fresh = Math.abs(Date.now() - Number(timestamp)) < 5 * 60 * 1000;
  if (!fresh || !isGenuine(process.env.BARYNT_WEBHOOK_SECRET, timestamp, req.body.toString(), signature)) {
    return res.sendStatus(401);
  }
  const { event, data } = JSON.parse(req.body);
  console.log(event, data.ref ?? data.id);
  res.sendStatus(204); // answer quickly, do the slow work afterwards
});
app.listen(3000);
```

## Delivery: what to expect

- **One attempt only.** Barynt sends each message once, waits **ten seconds** for an answer and does **not retry**. Any answer counts as delivered, whatever its status; Barynt only records the status. If your receiver is down or too slow, it misses that message. Receivers should answer quickly with a `2xx` and do slow work afterwards.
- **The last result is shown** in the webhook's list: the HTTP status of the last attempt, or the error (for example a timeout or a refused connection). Only the last attempt is kept, there is no delivery history.
- **No order guarantee.** Two quick changes can arrive in either order. Use the time in the data (for an issue, `updated`) to tell which is newer, and treat `timestamp` as the time of sending.
- **At most once, not exactly once.** A message is not sent twice, but one can be lost. For things that must not be missed, reconcile now and then through the [REST API](api.md) (for example once a night).
- **Your server must be reachable** from the Barynt server. A receiver on your laptop is not, unless you use a tunnelling tool such as ngrok while testing. When Barynt runs inside your company network, so must the receiver, or be reachable from there.

## Trying it out

1. Create a temporary receiver address at a service such as webhook.site, or run the Express example above behind a tunnel.
2. Create a webhook for that address with all events.
3. Create or change an issue in Barynt. The message arrives within a second.
4. Look at the **last delivery** in the list: `200` or `204` means it was received.

## When nothing arrives

| What you see | Likely cause |
| --- | --- |
| "No delivery attempts yet" | Nothing has happened yet that the webhook listens to, or it is turned off, or it belongs to another workspace. |
| Events from one project never arrive | The project is not in the webhook's selection: click the projects on its card to add it, see [What a webhook may see](#what-a-webhook-may-see). |
| A personal webhook shows "Blocked" | A workspace admin blocked it, see [Personal webhooks](#personal-webhooks). |
| An error such as `fetch failed` or `The operation was aborted` | The receiver was not reachable or took longer than ten seconds. Check the address, the firewall and TLS certificates. |
| A status of `4xx`/`5xx` | The receiver was reached but rejected the message. Look at its log: most often the signature check, because the body was changed before checking. |
| Signatures never match | The body was parsed and re-serialised before checking, the wrong secret was used, or the timestamp was left out of the signed string. |

More in [Troubleshooting](../administration/troubleshooting.md).

## Good to know

- A message carries the content of the issue, such as its title and description. Treat the receiving address with care and use **HTTPS**.
- The secret is shown once and stored so Barynt can sign each message. Keep it in the receiver's configuration, not in code that is shared.
