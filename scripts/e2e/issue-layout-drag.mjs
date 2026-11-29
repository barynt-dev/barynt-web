// Run with Bun against a running dev server and the local Nimbus demo seed.
// Install Playwright and its Chromium browser first. PLAYWRIGHT_MODULE can
// point to an existing Playwright installation. E2E_SCREENSHOT is optional.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { encode } from "next-auth/jwt";
import pg from "pg";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? "playwright");
const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const projectPath = "/de/nimbus/project/platform";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
let browser;

try {
  const {
    rows: [owner],
  } = await pool.query(
    'SELECT id, email, "firstName", "lastName", color FROM "User" WHERE email = $1',
    ["owner@nimbus.io"],
  );
  assert(owner, "Seed the Nimbus demo account before running this test");

  browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1480, height: 960 },
    reducedMotion: "reduce",
  });
  const token = await encode({
    secret: process.env.AUTH_SECRET,
    salt: "authjs.session-token",
    token: { ...owner, sub: owner.id },
    maxAge: 300,
  });
  const { version } = require("../../package.json");
  await context.addCookies([
    { name: "authjs.session-token", value: token, url: base },
    { name: "barynt_seen_release", value: version, url: base },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(new URL(projectPath, base).href);

  async function grab(locator) {
    await locator.scrollIntoViewIfNeeded();
    const rect = await locator.boundingBox();
    assert(rect);
    const x = rect.x + rect.width * 0.35;
    const y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 16, y + 20, { steps: 6 });
  }

  async function cancel(preview) {
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await preview.waitFor({ state: "detached" });
  }

  const boardCard = page.locator("[data-issue-id]").filter({
    hasText: "Audit log for permission changes",
  });
  const boardPreview = page
    .locator('body > [aria-hidden="true"][inert]')
    .filter({
      hasText: "Audit log for permission changes",
    });
  await grab(
    boardCard.getByText("Audit log for permission changes", { exact: true }),
  );
  await boardPreview.waitFor();
  const boardStyle = await boardPreview.evaluate((element) => {
    const { opacity, rotate, boxShadow } = getComputedStyle(element);
    return { opacity, rotate, boxShadow };
  });
  await cancel(boardPreview);

  await page.goto(new URL(`${projectPath}?issue=PLT-5`, base).href);
  const dialog = page.getByRole("dialog");
  const expand = page.getByRole("button", { name: "Groß anzeigen" });
  await page.getByRole("heading", { name: "Beschreibung" }).waitFor();
  if (await expand.count()) await expand.click();
  await dialog.getByRole("button", { name: "Als Seitenpanel" }).waitFor();

  const description = dialog.locator('[data-layout-field="description"]');
  const heading = description.getByRole("heading", { name: "Beschreibung" });
  const aside = dialog.locator('[data-layout-region="sidebar"]');
  const status = aside.locator('[data-layout-field="status"]');
  const issuePreview = page.locator(
    'body > [data-layout-field="description"][aria-hidden="true"]',
  );
  const reset = dialog.getByRole("button", {
    name: "Zurücksetzen",
    exact: true,
  });

  const sourceHeight = await description.evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  await grab(heading);
  await issuePreview.waitFor();
  await page.waitForFunction(
    () => {
      const ghost = document.querySelector(
        'body > [data-layout-field="description"][inert]',
      );
      if (!ghost) return false;
      // A fixed clone can be "visible" to Playwright while the dialog paints
      // over it. Check actual paint order at a point inside both surfaces.
      ghost.inert = false;
      ghost.style.pointerEvents = "auto";
      const box = ghost.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      ghost.style.pointerEvents = "none";
      ghost.inert = true;
      return ghost.contains(hit);
    },
    undefined,
    { timeout: 3_000 },
  );

  assert.deepEqual(
    await issuePreview.evaluate((element) => {
      const { opacity, rotate, boxShadow } = getComputedStyle(element);
      return { opacity, rotate, boxShadow };
    }),
    boardStyle,
  );
  assert.equal(
    await description.isVisible(),
    false,
    "The field is represented by its drag preview",
  );
  await dialog.locator("[data-layout-placeholder]").waitFor();

  const rect = await status.boundingBox();
  assert(rect);
  const dialogTop = (await dialog.boundingBox())?.y;
  const main = dialog.locator('[data-layout-list][data-layout-region="main"]');
  const mainRect = await main.boundingBox();
  assert(mainRect);
  await page.mouse.move(
    mainRect.x + mainRect.width / 2,
    rect.y + rect.height / 4,
    {
      steps: 8,
    },
  );
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 4, {
    steps: 12,
  });
  const slot = aside.locator("[data-layout-placeholder]");
  await slot.waitFor();
  assert.equal(
    (await dialog.boundingBox())?.y,
    dialogTop,
    "The dialog stays in place while the field crosses columns",
  );
  assert.deepEqual(
    await slot.evaluate((element) => ({
      border: getComputedStyle(element).borderTopStyle,
      next: element.nextElementSibling?.getAttribute("data-layout-field"),
    })),
    { border: "dashed", next: "status" },
  );
  assert.equal((await slot.boundingBox())?.height, sourceHeight);
  assert.equal(
    await aside.evaluate((element) => getComputedStyle(element).outlineStyle),
    "none",
  );
  const slotBox = await slot.boundingBox();
  assert(slotBox);
  await page.mouse.move(slotBox.x + slotBox.width / 2, slotBox.y - 2, {
    steps: 4,
  });
  assert.equal(
    await slot.getAttribute("data-layout-before"),
    "status",
    "The gap above the slot retains the same destination",
  );
  if (process.env.E2E_SCREENSHOT)
    await page.screenshot({ path: process.env.E2E_SCREENSHOT });
  await page.mouse.up();
  await issuePreview.waitFor({ state: "detached" });
  await reset.waitFor();
  const order = await aside
    .locator("[data-layout-field]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-layout-field")),
    );
  assert.equal(order.indexOf("description") + 1, order.indexOf("status"));
  await reset.click();
  await dialog
    .locator('[data-layout-region="main"] [data-layout-field="description"]')
    .waitFor();

  await grab(heading);
  await issuePreview.waitFor();
  const sidebar = aside.locator("xpath=ancestor::aside");
  const sidebarBox = await sidebar.boundingBox();
  assert(sidebarBox);
  await page.mouse.move(
    sidebarBox.x + sidebarBox.width / 2,
    sidebarBox.y + sidebarBox.height - 65,
    { steps: 12 },
  );
  await aside
    .locator("[data-layout-placeholder]:not([data-layout-before])")
    .waitFor();
  await page.mouse.up();
  await reset.waitFor();
  assert.equal(
    await aside
      .locator("[data-layout-field]")
      .last()
      .getAttribute("data-layout-field"),
    "description",
  );
  await reset.click();

  await grab(heading);
  await issuePreview.waitFor();
  await cancel(issuePreview);
  assert.equal(await reset.count(), 0, "Cancelling does not change the layout");
  for (const [key, title] of [
    ["type", "Typ"],
    ["status", "Status"],
    ["priority", "Priorität"],
    ["assignee", "Zuständig"],
  ]) {
    const field = aside.locator(`[data-layout-field="${key}"]`);
    await field.getByText(title, { exact: true }).hover();
    const picker = field.locator("button[data-field-nav]");
    const remove = field.getByRole("button", { name: `${title} entfernen` });
    const [pickerBox, removeBox] = await Promise.all([
      picker.boundingBox(),
      remove.boundingBox(),
    ]);
    assert(pickerBox && removeBox);
    assert(
      removeBox.x - (pickerBox.x + pickerBox.width) >= 3,
      "The value picker and remove button have separate click targets",
    );
    await picker.click({ trial: true });
    await remove.click({ trial: true });
  }
  const subTasks = dialog.locator('[data-layout-field="subIssues"]');
  const relationships = dialog.locator('[data-layout-field="relations"]');
  await subTasks.getByRole("heading", { name: "Unteraufgaben" }).waitFor();
  await relationships.getByRole("heading", { name: "Beziehungen" }).waitFor();
  for (const [field, title, addLabel] of [
    [subTasks, "Unteraufgaben", "Unteraufgabe hinzufügen"],
    [relationships, "Beziehungen", "Beziehung hinzufügen"],
    [
      aside.locator('[data-layout-field="labels"]'),
      "Labels",
      "Label hinzufügen",
    ],
  ]) {
    await field.getByText(title, { exact: true }).hover();
    const add = field.getByRole("button", { name: addLabel });
    const remove = field.getByRole("button", { name: `${title} entfernen` });
    const [addBox, removeBox] = await Promise.all([
      add.boundingBox(),
      remove.boundingBox(),
    ]);
    assert(addBox && removeBox);
    assert.equal(addBox.width, 28);
    assert.equal(addBox.height, 28);
    assert.equal(removeBox.width, addBox.width);
    assert.equal(removeBox.height, addBox.height);
    assert(
      Math.abs(addBox.y - removeBox.y) < 1,
      "The two buttons share a center line",
    );
    assert(
      removeBox.x - (addBox.x + addBox.width) >= 3,
      "The buttons have separate click targets",
    );
    if (title === "Labels") {
      assert(
        sidebarBox.x + sidebarBox.width - (removeBox.x + removeBox.width) >= 8,
        "The remove button has breathing room at the sidebar edge",
      );
    }
    await add.click({ trial: true });
    await remove.click({ trial: true });
  }
  const activity = dialog.getByRole("button", {
    name: "Aktivität",
    exact: true,
  });
  await grab(subTasks.getByRole("heading", { name: "Unteraufgaben" }));
  const activityBox = await activity.boundingBox();
  assert(activityBox);
  await page.mouse.move(
    activityBox.x + activityBox.width / 2,
    activityBox.y + activityBox.height / 2,
  );
  await page.mouse.up();
  await reset.waitFor();
  assert.equal(await activity.getAttribute("aria-current"), "true");
  await dialog
    .locator(
      '[data-layout-list][data-layout-region="activity"] [data-layout-field="subIssues"]',
    )
    .waitFor();
  await main.locator('[data-layout-field="relations"]').waitFor();
  await subTasks.getByRole("heading", { name: "Unteraufgaben" }).hover();
  await subTasks
    .getByRole("button", { name: "Unteraufgaben entfernen" })
    .click();
  await subTasks.waitFor({ state: "detached" });
  await relationships.waitFor();
  await reset.click();
  await main.locator('[data-layout-field="subIssues"]').waitFor();

  const commentsTab = dialog.getByRole("button", {
    name: "Kommentare",
    exact: true,
  });
  const commentField = dialog.locator('[data-layout-field="comments"]');
  const activityField = dialog.locator('[data-layout-field="activity"]');
  const activityGroup = dialog.locator(
    '[data-layout-list][data-layout-region="activity"]',
  );
  await commentsTab.click();
  const composer = commentField.locator('[contenteditable="true"]');
  await composer.fill("E2E comment draft");
  await activity.click();
  await activityField.waitFor();
  assert.equal(
    await composer.count(),
    0,
    "Inactive groups do not show the composer",
  );
  await commentsTab.click();
  assert.equal(await composer.textContent(), "E2E comment draft");

  assert.equal(
    await commentField
      .getByRole("button", { name: "Kommentare entfernen" })
      .count(),
    0,
  );
  await grab(commentField.getByRole("heading", { name: "Kommentare" }));
  const activityTarget = await activity.boundingBox();
  assert(activityTarget);
  await page.mouse.move(
    activityTarget.x + activityTarget.width / 2,
    activityTarget.y + activityTarget.height / 2,
  );
  await page.mouse.up();
  await reset.waitFor();
  await activity.click();
  await activityGroup
    .locator('[data-layout-field="comments"] [contenteditable="true"]')
    .waitFor();
  await activityGroup.locator('[data-layout-field="activity"]').waitFor();
  assert.equal(
    await activityField
      .getByRole("button", { name: "Aktivität entfernen" })
      .count(),
    0,
  );
  await reset.click();
  await commentsTab.click();
  await dialog
    .locator('[data-layout-region="comments"] [data-layout-field="comments"]')
    .waitFor();

  const attachments = main.locator('[data-layout-field="attachments"]');
  await grab(attachments.getByRole("heading", { name: "Anhänge" }));
  const newTabTarget = dialog.locator("[data-layout-new-tab]");
  await newTabTarget.waitFor();
  const newTabBox = await newTabTarget.boundingBox();
  assert(newTabBox);
  await page.mouse.move(
    newTabBox.x + newTabBox.width / 2,
    newTabBox.y + newTabBox.height / 2,
  );
  assert.equal(await newTabTarget.getAttribute("data-layout-over"), "true");
  const attachmentsGroup = dialog.locator(
    '[data-layout-list][data-layout-region="tab:attachments"]',
  );
  const tabSlot = attachmentsGroup.locator(
    "[data-layout-tab-placeholder][data-layout-placeholder]",
  );
  await tabSlot.waitFor();
  assert.deepEqual(
    await tabSlot.evaluate((element) => {
      const { borderTopStyle, backgroundColor } = getComputedStyle(element);
      return { borderTopStyle, hasBlueTint: backgroundColor.includes("oklab") };
    }),
    { borderTopStyle: "dashed", hasBlueTint: true },
  );
  await page.mouse.up();
  const attachmentsTab = dialog.getByRole("button", {
    name: "Anhänge",
    exact: true,
  });
  await attachmentsGroup.locator('[data-layout-field="attachments"]').waitFor();
  assert.equal(await attachmentsTab.getAttribute("aria-current"), "true");

  await commentsTab.click();
  await grab(relationships.getByRole("heading", { name: "Beziehungen" }));
  const actualTab = await attachmentsTab.boundingBox();
  assert(actualTab);
  await page.mouse.move(
    actualTab.x + actualTab.width / 2,
    actualTab.y + actualTab.height / 2,
  );
  await tabSlot.waitFor();
  assert.equal(await tabSlot.getAttribute("data-layout-before"), null);
  const tabFieldBox = await attachmentsGroup
    .locator('[data-layout-field="attachments"]')
    .boundingBox();
  assert(tabFieldBox);
  await page.mouse.move(
    tabFieldBox.x + tabFieldBox.width / 2,
    tabFieldBox.y + 5,
  );
  await attachmentsGroup
    .locator('[data-layout-placeholder][data-layout-before="attachments"]')
    .waitFor();
  await page.mouse.up();
  await attachmentsGroup.locator('[data-layout-field="relations"]').waitFor();
  assert.equal(
    await attachmentsGroup
      .locator("[data-layout-field]")
      .first()
      .getAttribute("data-layout-field"),
    "relations",
  );
  assert.equal(await attachmentsTab.getAttribute("aria-current"), "true");
  await reset.click();
  await attachmentsTab.waitFor({ state: "detached" });
  console.log(
    "Passed: modal drag, protected discussion fields, and adding content to existing and new tabs.",
  );
} finally {
  await browser?.close();
  await pool.end();
}
