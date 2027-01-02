---
title: "Install Barynt as an app"
description: "Put Barynt on the home screen of your phone, tablet or computer: it opens in its own window, without the browser's bar."
sidebar:
  order: 12
---

Barynt can be **installed** like an app. It then has its own icon, opens in its own window without the browser's address bar, and shows up among your apps. It is still the same Barynt: nothing to download from a store, and every update of your instance reaches it at once.

> [!NOTE]
> Installing needs **HTTPS**. An instance opened over plain `http://` (say `http://192.168.1.20:3000`) can only be added as a shortcut, which opens an ordinary browser tab. See [Installation](../getting-started/install.md) for a setup with HTTPS.

## The hint in Barynt

The second time you open Barynt in a browser on a phone or tablet, an **Add Barynt to your home screen** card appears at the bottom of dashboards, lists and boards — not on an issue's page, where it would cover the comments. Barynt tells an iPhone/iPad from Android:

- **Android (Chrome, Edge):** **Add** opens the browser's own install dialog.
- **iPhone and iPad** (and browsers without a dialog of their own): **How to** opens the steps for your device, with the same symbols the browser shows and matched to the iOS version: from iOS 26 on, **Share** on an iPhone sits behind `⋯` at the bottom right, before that right in the bottom bar, and at the top on an iPad. In Safari an arrow points at the button to start with. Below the steps you see what Barynt recognised (e.g. "Recognised: iOS 26 · Safari").
- **Inside another app's browser** (Instagram, Slack, LinkedIn …) nothing can be installed. The card then tells you how to open Barynt in Safari or Chrome and offers **Copy link**.

The **×** on the card hides it for good in this browser. The menu under your name → **Install app** brings the steps back at any time. Inside the installed app neither the card nor the menu entry shows.

## Android (Chrome)

1. Open Barynt in Chrome and sign in.
2. Menu (`⋮`) → **Add to home screen** → **Install**. Chrome may also offer **Install app** by itself.
3. Barynt appears on the home screen and among your apps.

If Chrome only offers **Create shortcut**, the instance isn't reached over HTTPS.

## iPhone and iPad (Safari)

1. Open Barynt in Safari.
2. Tap **Share** (on newer iOS behind `⋯`) → **Add to Home Screen** → **Add**.
3. Open Barynt from its new icon.

On an iPhone or iPad the app keeps its own sign-in, separate from Safari. If you sign in with a magic link, the link from the email may open in Safari instead: type the **code** from the same email into the app instead, or use a passkey.

## Computer (Chrome, Edge)

Click the install icon at the right of the address bar, or Menu → **Cast, save and share** → **Install page as app** (Edge: **Apps** → **Install this site as an app**).

## In the app

Without the browser's bar, the **back arrow** on an issue page takes you back to where you opened it (see [Issues](issues.md)); on Android the system's back works too. Links to other websites open in the browser. To remove the app, remove it like any other app.
