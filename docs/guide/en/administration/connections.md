---
title: "Outgoing connections"
description: "Every connection your Barynt server and its users' browsers make to other machines, when it happens and how to switch it off."
sidebar:
  order: 14
---

Barynt sends **no telemetry**: no usage statistics, no crash reports, nothing about your people or your issues goes to us. This page lists every connection that does leave your server, so you can check that claim and close each one. It is for the person who runs the server.

## At a glance

| Connection | From | To | When | Switch it off |
| --- | --- | --- | --- | --- |
| [Update check](#update-check) | Server | `api.github.com` | On its own, at most every 6 hours | `UPDATE_CHECK=false` |
| [Link previews](#link-previews) | Server | The linked site | When someone adds or views a link | `LINK_PREVIEW=false` |
| [Email](#email) | Server | Your mail server | When mail is sent | Leave `SMTP_HOST` empty |
| [Object storage](#object-storage) | Server and browser | Your S3 storage | Uploads, avatars, attachments | Cannot be off; use the bundled storage |
| [Company login](#company-login-sso) | Server and browser | Your identity provider | At sign-in | Remove the `AUTH_<PROVIDER>_*` settings |
| [Webhooks](#webhooks) | Server | The addresses you entered | When an event happens | Delete or turn off the webhook |
| [Embeds](#embeds-and-linked-images) | Browser | The embedded site | When a dashboard or issue shows it | Remove the widget |

Only the update check happens **on its own**. Everything else happens because someone configured it or added a link.

## Update check

At most every six hours, your server asks the GitHub API whether a newer Barynt version exists, and shows the answer to [platform administrators](platform.md) only. GitHub sees your server's IP address, nothing about your people or issues, and we receive nothing from it. With `BARYNT_CHANNEL=beta` the check includes beta versions.

To switch it off:

```bash
barynt config UPDATE_CHECK=false
```

The update card then stays hidden. Look for new versions on the [releases page](https://github.com/barynt-dev/barynt-web/releases) instead.

## Link previews

When someone adds a link, Barynt's **server** fetches a little from the linked site, so the **browser never contacts it** and the site never learns who looked at the link:

- the site's icon (`/favicon.ico`) for links in descriptions and comments, link attachments, the issue widget **Links** and link fields,
- the page title for a link field,
- for an **Embed** widget on a dashboard, whether the page allows being shown inside Barynt.

Only public addresses on the default ports are fetched, never anything in your own network, and only for signed-in people. A shared page without sign-in shows the link symbol instead of icons.

To switch all of it off:

```bash
barynt config LINK_PREVIEW=false
```

Links then show the site's name and the link symbol; an embed is shown without the check (if the site refuses, its frame stays empty).

## Email

Barynt sends mail only through the SMTP server you set with `SMTP_HOST`. Without it, Barynt sends no email at all and everything still works inside the app. See [Email](email.md).

## Object storage

Avatars and attachments live in S3-compatible storage. The server talks to it, and so does every browser: uploads and downloads go straight to the storage through short-lived signed addresses. With the installer this is the bundled storage on your own server, so nothing leaves it. If you point Barynt at an external provider (`S3_ENDPOINT`), files go there. See [Object storage](storage.md).

## Company login (SSO)

A company login only exists if you set it up with `AUTH_<PROVIDER>_ID` and `AUTH_<PROVIDER>_SECRET`, or `AUTH_OIDC_*`. At sign-in, the browser is sent to your identity provider and the server exchanges the result with it. Remove the settings to turn it off. Passkeys need no outside service. See [Sign-in and SSO](sso.md).

## Webhooks

A webhook sends a message to an address someone entered in the workspace settings, every time a matching event happens. The message carries issue content, such as the title and description. There are none until someone creates one; turn one off or delete it in the workspace settings. Who may create them is decided by the permission `webhook.manage`, see [Roles and permissions](roles.md) and [Webhooks](../integrations/webhooks.md). Members can also set up [personal webhooks](../integrations/webhooks.md#personal-webhooks) (permission `webhook.personal`). All webhooks require HTTPS and a public address. For internal receivers, `WEBHOOK_ALLOWED_ORIGINS` accepts a comma-separated list of exact HTTPS origins such as `https://hooks.internal:8443`. All webhook authors can reach every path on these origins.

## Embeds and linked images

An **Embed** widget on a dashboard or issue shows another website or an image inside Barynt. That content is loaded by the **browser** of everyone who views the widget, straight from that site, which sees their IP address like on any visit. The same holds for a link attachment that points at an image. Remove the widget or the attachment if that is not wanted.

## Not part of the app

- **Fonts and icons** ship with Barynt. The app loads nothing from font or icon services.
- **Installing and updating.** The `barynt` command downloads the installer and its files from GitHub and the image from `ghcr.io` when you install or run `barynt upgrade`. It does nothing on its own.

## Closing everything

To be sure no connection leaves the server, set:

```bash
barynt config UPDATE_CHECK=false LINK_PREVIEW=false
```

and use the bundled storage, no `SMTP_HOST`, no company login and no webhooks. You can additionally block outgoing traffic of the Barynt container in your firewall; the app keeps working.
