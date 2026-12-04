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
  const dirty = dialog.locator('[class*="issueLayoutBadge"]');
  const customize = () =>
    dialog.getByRole("button", { name: "Ansicht anpassen" }).click();
  const leaveEdit = () =>
    dialog.getByRole("button", { name: "Abbrechen", exact: true }).click();
  async function resetLayout() {
    await leaveEdit();
    await customize();
  }

  // Outside edit mode the fields are just fields: nothing to drag or remove.
  await description.waitFor();
  assert.equal(await dialog.locator("[data-layout-cover]").count(), 0);
  assert.equal(
    await dialog.getByRole("button", { name: "Status entfernen" }).count(),
    0,
  );
  await status.locator("button[data-field-nav]").click({ trial: true });
  await grab(description);
  assert.equal(await issuePreview.count(), 0);
  await page.mouse.up();
  await customize();

  const sourceHeight = await description.evaluate(
    (element) => element.getBoundingClientRect().height,
  );
  await grab(description);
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
    { border: "dashed", next: "type" },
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
    "type",
    "The gap above the slot retains the same destination",
  );
  if (process.env.E2E_SCREENSHOT)
    await page.screenshot({ path: process.env.E2E_SCREENSHOT });
  await page.mouse.up();
  await issuePreview.waitFor({ state: "detached" });
  await dirty.waitFor();
  const order = await aside
    .locator("[data-layout-field]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-layout-field")),
    );
  assert.equal(order.indexOf("description") + 1, order.indexOf("type"));
  await resetLayout();
  await dialog
    .locator('[data-layout-region="main"] [data-layout-field="description"]')
    .waitFor();

  await grab(description);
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
  await dirty.waitFor();
  assert.equal(
    await aside
      .locator("[data-layout-field]")
      .last()
      .getAttribute("data-layout-field"),
    "description",
  );
  await resetLayout();

  await grab(description);
  await issuePreview.waitFor();
  await cancel(issuePreview);
  assert.equal(await dirty.count(), 0, "Cancelling does not change the layout");
  const subTasks = dialog.locator('[data-layout-field="subIssues"]');
  const relationships = dialog.locator('[data-layout-field="relations"]');
  await subTasks.getByRole("heading", { name: "Unteraufgaben" }).waitFor();
  await relationships.getByRole("heading", { name: "Beziehungen" }).waitFor();

  // Widgets take fixed sizes from the switch under them.
  assert.equal(await status.getAttribute("data-size"), "S");
  const narrow = (await status.boundingBox())?.width ?? 0;
  await status.getByRole("radio", { name: "M", exact: true }).click();
  await dirty.waitFor();
  assert.equal(await status.getAttribute("data-size"), "M");
  assert(((await status.boundingBox())?.width ?? 0) > narrow * 1.8);
  await status.getByRole("radio", { name: "S", exact: true }).click();
  await dirty.waitFor({ state: "detached" });

  // A click on a widget opens its settings.
  await status
    .getByRole("button", { name: "Einstellungen für Status" })
    .click();
  const settings = page.getByRole("dialog").last();
  await settings.getByRole("textbox", { name: "Titel" }).fill("Stand");
  await settings.getByRole("button", { name: "Getönt" }).click();
  await settings.locator('button[data-accent="teal"]:not([data-bg])').click();
  await settings.getByRole("button", { name: "Fertig" }).last().click();
  await page
    .getByRole("button", { name: "Fertig" })
    .first()
    .waitFor({ state: "detached" });
  await status.locator("header").getByText("Stand", { exact: true }).waitFor();
  assert.equal(await status.getAttribute("data-accent"), "teal");
  assert.equal(await status.getAttribute("data-bg"), "tint");
  await resetLayout();
  await status.locator("header").getByText("Status", { exact: true }).waitFor();

  // The arrow keys move a focused widget.
  const asideFields = () =>
    aside
      .locator("[data-layout-field]")
      .evaluateAll((rows) => rows.map((row) => row.dataset.layoutField));
  await status
    .getByRole("button", { name: "Einstellungen für Status" })
    .press("ArrowUp");
  assert.deepEqual((await asideFields()).slice(0, 2), ["status", "type"]);
  await resetLayout();

  // XS is a bare tile; its settings are the way back.
  await status.getByRole("radio", { name: "XS", exact: true }).click();
  assert.equal(await status.getAttribute("data-compact"), "true");
  assert.equal(await status.getByRole("radio").count(), 0);
  await resetLayout();

  // Bare unless a widget brings a background of its own.
  assert.equal(
    await status.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    ),
    "rgba(0, 0, 0, 0)",
  );

  // Shortcuts stay silent while arranging.
  for (const key of ["s", "p", "a", "l"]) await page.keyboard.press(key);
  assert.equal(await page.locator("[data-popover-content]").count(), 0);

  // A keyboard move into another area takes the focus along.
  const cover = dialog.getByRole("button", {
    name: "Einstellungen für Status",
  });
  await cover.press("ArrowLeft");
  await main.locator('[data-layout-field="status"]').waitFor();
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute("aria-label") ===
      "Einstellungen für Status",
  );

  // Esc asks before it throws changes away, and never closes the panel.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Weiter bearbeiten" }).click();
  await dirty.waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await dialog.getByRole("button", { name: "Ansicht anpassen" }).waitFor();
  await aside.locator('[data-layout-field="status"]').waitFor();
  await customize();
  const activity = dialog.getByRole("button", {
    name: "Aktivität",
    exact: true,
  });
  await activity.click();
  const activeContent = dialog.locator(
    '[data-layout-list][data-layout-region="activity"]',
  );
  await grab(subTasks);
  await activeContent.scrollIntoViewIfNeeded();
  const activityBox = await activeContent.boundingBox();
  assert(activityBox);
  await page.mouse.move(
    activityBox.x + activityBox.width / 2,
    activityBox.y + 5,
  );
  await page.mouse.up();
  await dirty.waitFor();
  assert.equal(await activity.getAttribute("aria-current"), "true");
  await dialog
    .locator(
      '[data-layout-list][data-layout-region="activity"] [data-layout-field="subIssues"]',
    )
    .waitFor();
  await main.locator('[data-layout-field="relations"]').waitFor();
  await subTasks
    .getByRole("button", { name: "Unteraufgaben entfernen" })
    .click();
  await subTasks.waitFor({ state: "detached" });
  await relationships.waitFor();
  await resetLayout();
  await main.locator('[data-layout-field="subIssues"]').waitFor();

  const commentsTab = dialog.getByRole("button", {
    name: "Kommentare",
    exact: true,
  });
  const commentField = dialog.locator('[data-layout-field="comments"]');
  const activityField = dialog.locator('[data-layout-field="activity"]');
  await leaveEdit();
  await commentsTab.click();
  const composer = commentField.locator('[contenteditable="true"]');
  await composer.fill("E2E comment draft");
  await customize();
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
  await grab(commentField);
  const activityTarget = dialog.locator(
    '[data-layout-sortable][data-layout-region="activity"]',
  );
  const activityTargetBox = await activityTarget.boundingBox();
  assert(activityTargetBox);
  await page.mouse.move(
    activityTargetBox.x + activityTargetBox.width - 5,
    activityTargetBox.y + activityTargetBox.height / 2,
  );
  await page.mouse.up();
  await dirty.waitFor();
  await dialog
    .locator(
      '[data-layout-list][data-layout-region="tab:comments:2"] [data-layout-field="comments"] [contenteditable="true"]',
    )
    .waitFor();
  assert.equal(
    await activityField
      .getByRole("button", { name: "Aktivität entfernen" })
      .count(),
    0,
  );
  await resetLayout();
  await commentsTab.click();
  await dialog
    .locator('[data-layout-region="comments"] [data-layout-field="comments"]')
    .waitFor();

  const attachments = main.locator('[data-layout-field="attachments"]');
  await grab(attachments);
  await activityTarget.scrollIntoViewIfNeeded();
  const lastTab = await activityTarget.boundingBox();
  assert(lastTab);
  await page.mouse.move(lastTab.x + lastTab.width - 5, lastTab.y - 8);
  const lastSlot = dialog.locator('[data-layout-new-tab-slot="after"]');
  await lastSlot.waitFor();
  assert.equal(
    await lastSlot.evaluate(
      (element) => getComputedStyle(element).borderTopStyle,
    ),
    "dashed",
  );
  const lastSlotBox = await lastSlot.boundingBox();
  assert(
    lastSlotBox &&
      lastSlotBox.width >= 104 &&
      lastSlotBox.width > lastSlotBox.height,
  );
  await page.mouse.up();
  const attachmentsTab = dialog.getByRole("button", {
    name: "Anhänge",
    exact: true,
  });
  const attachmentsGroup = dialog.locator(
    '[data-layout-list][data-layout-region="tab:attachments"]',
  );
  await attachmentsGroup.locator('[data-layout-field="attachments"]').waitFor();
  assert.equal(await attachmentsTab.getAttribute("aria-current"), "true");

  // Clicks still select tabs, while a horizontal drag changes their order.
  await commentsTab.click();
  await grab(attachmentsTab);
  const commentsBox = await commentsTab.boundingBox();
  assert(commentsBox);
  await page.mouse.move(
    commentsBox.x + 4,
    commentsBox.y + commentsBox.height / 2,
    { steps: 12 },
  );
  const reorderSlot = dialog.locator(
    '[data-layout-tab-insert="before"][data-layout-slot-before="comments"]',
  );
  await reorderSlot.waitFor();
  const reorderSlotBox = await reorderSlot.boundingBox();
  assert(reorderSlotBox && reorderSlotBox.width > reorderSlotBox.height);
  assert.equal(
    await reorderSlot.evaluate(
      (element) => getComputedStyle(element).borderTopStyle,
    ),
    "dashed",
  );
  const tabBarBox = await commentsTab
    .locator("xpath=ancestor::nav")
    .boundingBox();
  assert(tabBarBox);
  await page.mouse.move(
    tabBarBox.x + tabBarBox.width - 12,
    reorderSlotBox.y + reorderSlotBox.height / 2,
    { steps: 8 },
  );
  await dialog.locator('[data-layout-tab-insert="after"]').waitFor();
  await page.mouse.move(
    reorderSlotBox.x + reorderSlotBox.width / 2,
    reorderSlotBox.y + reorderSlotBox.height / 2,
    { steps: 6 },
  );
  await reorderSlot.waitFor();
  await page.mouse.up();
  const sortedTabs = dialog.locator("[data-layout-sortable]");
  await sortedTabs
    .first()
    .getByRole("button", { name: "Anhänge", exact: true })
    .waitFor();
  assert.equal(await commentsTab.getAttribute("aria-current"), "true");

  await grab(relationships);
  const activitySlot = await activityTarget.boundingBox();
  assert(activitySlot);
  await page.mouse.move(
    activitySlot.x + 5,
    activitySlot.y + activitySlot.height + 8,
  );
  const middleSlot = dialog.locator(
    '[data-layout-new-tab-slot="before"][data-layout-slot-before="activity"]',
  );
  await middleSlot.waitFor();
  const middleSlotBox = await middleSlot.boundingBox();
  assert(middleSlotBox && middleSlotBox.width >= 104);
  await page.mouse.move(
    middleSlotBox.x + middleSlotBox.width / 2,
    middleSlotBox.y + middleSlotBox.height / 2,
  );
  await middleSlot.waitFor();
  await page.mouse.up();
  const tabIds = async () =>
    sortedTabs.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-layout-region")),
    );
  const relationshipsTab = dialog.getByRole("button", {
    name: "Beziehungen",
    exact: true,
  });
  await relationshipsTab.waitFor();
  assert.deepEqual(await tabIds(), [
    "tab:attachments",
    "comments",
    "tab:relations",
    "activity",
  ]);
  assert.equal(await relationshipsTab.getAttribute("aria-current"), "true");
  await relationships
    .getByRole("button", { name: "Beziehung hinzufügen" })
    .getByText("Beziehung hinzufügen")
    .waitFor();

  async function openAttachmentsWhileDragging() {
    await grab(subTasks);
    await attachmentsTab.scrollIntoViewIfNeeded();
    const header = await attachmentsTab.boundingBox();
    assert(header);
    await page.mouse.move(
      header.x + header.width / 2,
      header.y + header.height / 2,
    );
    await attachmentsTab
      .locator("xpath=parent::*[@data-layout-tab-opening]")
      .waitFor();
    await attachmentsGroup
      .locator('[data-layout-field="attachments"]')
      .waitFor();
    assert.equal(await attachmentsTab.getAttribute("aria-current"), "true");
  }
  await openAttachmentsWhileDragging();
  const subTaskPreview = page.locator(
    'body > [data-layout-field="subIssues"][aria-hidden="true"]',
  );
  await cancel(subTaskPreview);
  assert.equal(
    await relationshipsTab.getAttribute("aria-current"),
    "true",
    "Escape restores the previously selected tab",
  );
  await openAttachmentsWhileDragging();
  const attachmentsBody = attachmentsGroup.locator(
    '[data-layout-field="attachments"]',
  );
  await attachmentsBody.scrollIntoViewIfNeeded();
  const attachmentsBodyBox = await attachmentsBody.boundingBox();
  assert(attachmentsBodyBox);
  await page.mouse.move(
    attachmentsBodyBox.x + attachmentsBodyBox.width / 2,
    attachmentsBodyBox.y + 5,
  );
  await page.mouse.up();
  await attachmentsGroup.locator('[data-layout-field="subIssues"]').waitFor();
  assert.deepEqual(await tabIds(), [
    "tab:attachments",
    "comments",
    "tab:relations",
    "activity",
  ]);
  const pulledFields = await attachmentsGroup
    .locator("[data-layout-field]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-layout-field")),
    );
  await grab(attachmentsTab);
  await status.scrollIntoViewIfNeeded();
  const sidebarTarget = await status.boundingBox();
  assert(sidebarTarget);
  await page.mouse.move(
    sidebarTarget.x + sidebarTarget.width / 4,
    sidebarTarget.y + 5,
  );
  await aside
    .locator('[data-layout-placeholder][data-layout-before="status"]')
    .waitFor();
  await page.mouse.up();
  await attachmentsTab.waitFor({ state: "detached" });
  const asideOrder = await aside
    .locator("[data-layout-field]")
    .evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("data-layout-field")),
    );
  const statusIndex = asideOrder.indexOf("status");
  assert.deepEqual(
    asideOrder.slice(statusIndex - pulledFields.length, statusIndex),
    pulledFields,
  );

  await grab(relationshipsTab);
  await heading.scrollIntoViewIfNeeded();
  const mainTarget = await description.boundingBox();
  assert(mainTarget);
  await page.mouse.move(mainTarget.x + mainTarget.width / 2, mainTarget.y + 5);
  await main
    .locator('[data-layout-placeholder][data-layout-before="description"]')
    .waitFor();
  await page.mouse.up();
  await relationshipsTab.waitFor({ state: "detached" });
  assert.equal(
    await main
      .locator(
        '[data-layout-field="relations"] + [data-layout-field="description"]',
      )
      .count(),
    1,
  );
  await resetLayout();
  await attachmentsTab.waitFor({ state: "detached" });
  await sortedTabs
    .first()
    .getByRole("button", { name: "Kommentare", exact: true })
    .waitFor();
  const narrowBar = dialog.locator("nav:has(> [data-layout-sortable])");
  await narrowBar.evaluate((element) => {
    element.style.maxWidth = "140px";
    element.scrollLeft = 0;
  });
  await grab(commentsTab);
  const narrowBox = await narrowBar.boundingBox();
  assert(narrowBox);
  await page.mouse.move(
    narrowBox.x + narrowBox.width - 4,
    narrowBox.y + narrowBox.height / 2,
    { steps: 6 },
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll("nav")].some(
      (element) => element.style.maxWidth === "140px" && element.scrollLeft > 8,
    ),
  );
  const tabPreview = page.locator(
    'body > [data-layout-sortable][aria-hidden="true"]',
  );
  await cancel(tabPreview);
  await narrowBar.evaluate((element) => {
    element.style.maxWidth = "";
    element.scrollLeft = 0;
  });
  assert.equal(await dirty.count(), 0);

  await status.getByRole("button", { name: "Status entfernen" }).click();
  await status.waitFor({ state: "detached" });
  await dialog.getByRole("button", { name: "Widget hinzufügen" }).click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Status", exact: true })
    .click();
  // The gallery shows it first; the footer adds it.
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "S hinzufügen" })
    .last()
    .click();
  await status.waitFor();
  await dirty.waitFor({ state: "detached" });

  const title = main.locator('[data-layout-field="title"]');
  const titleEditor = title.getByRole("textbox", { name: "Titel" });
  await leaveEdit();
  await titleEditor.click();
  assert(
    await titleEditor.evaluate((element) => element === document.activeElement),
  );
  await titleEditor.press("Escape");
  await customize();
  assert.equal(
    await title.getByRole("button", { name: "Titel entfernen" }).count(),
    0,
  );
  await grab(title);
  const titleTarget = await status.boundingBox();
  assert(titleTarget);
  await page.mouse.move(
    titleTarget.x + titleTarget.width / 4,
    titleTarget.y + 5,
  );
  await aside
    .locator('[data-layout-placeholder][data-layout-before="status"]')
    .waitFor();
  await page.mouse.up();
  const movedTitle = aside
    .locator('[data-layout-field="title"]')
    .getByRole("textbox", { name: "Titel" });
  await movedTitle.waitFor();
  assert.equal(
    await movedTitle.inputValue(),
    "Audit log for permission changes",
  );
  await resetLayout();
  await titleEditor.waitFor({ state: "attached" });

  await activity.click();
  await activityField.waitFor();
  await grab(activityField);
  await heading.scrollIntoViewIfNeeded();
  const activityDestination = await description.boundingBox();
  assert(activityDestination);
  await page.mouse.move(
    activityDestination.x + activityDestination.width / 2,
    activityDestination.y + 5,
  );
  await main
    .locator('[data-layout-placeholder][data-layout-before="description"]')
    .waitFor();
  await page.mouse.up();
  await main.locator('[data-layout-field="activity"]').waitFor();
  const discussionGroup = dialog.locator(
    '[data-layout-tab-group="discussion"]',
  );
  await discussionGroup.locator('[data-layout-field="comments"]').waitFor();
  assert.equal(await discussionGroup.locator("nav").count(), 0);
  await resetLayout();
  await dirty.waitFor({ state: "detached" });

  await grab(description);
  const subTasksTarget = await subTasks.boundingBox();
  assert(subTasksTarget);
  const groupX = subTasksTarget.x + subTasksTarget.width / 2;
  await page.mouse.move(groupX, subTasksTarget.y + subTasksTarget.height / 2);
  const groupingTabs = subTasks.locator('[aria-hidden="true"][inert] > nav');
  await groupingTabs.waitFor();
  assert.deepEqual(await groupingTabs.locator("button").allTextContents(), [
    "Unteraufgaben",
    "Beschreibung",
  ]);
  assert.equal(
    (await subTasks.boundingBox())?.y,
    subTasksTarget.y,
    "The group target stays in place when the source becomes visible",
  );
  assert.equal(await description.evaluate((element) => element.inert), true);
  assert.deepEqual(
    await issuePreview.evaluate((element) => ({
      child: getComputedStyle(element.firstElementChild).visibility,
      label: getComputedStyle(element, "::after").content,
      shadow: getComputedStyle(element).boxShadow,
    })),
    { child: "hidden", label: "none", shadow: "none" },
  );
  if (process.env.E2E_GROUP_SCREENSHOT)
    await page.screenshot({ path: process.env.E2E_GROUP_SCREENSHOT });
  await page.mouse.move(groupX, subTasksTarget.y + 2);
  await groupingTabs.waitFor({ state: "detached" });
  assert.equal(
    await issuePreview.getAttribute("data-layout-group-ghost"),
    null,
  );
  await cancel(issuePreview);
  await description.waitFor();
  assert.equal(await dirty.count(), 0);

  await grab(subTasks);
  const hoverTarget = await description.boundingBox();
  assert(hoverTarget);
  await page.mouse.move(
    hoverTarget.x + hoverTarget.width / 2,
    hoverTarget.y + hoverTarget.height / 2,
  );
  await description
    .locator("xpath=self::*[@data-layout-grouping='waiting']")
    .waitFor();
  const groupingPreview = main.locator('[data-layout-grouping="ready"]');
  await groupingPreview.waitFor();
  assert.match(
    await groupingPreview.textContent(),
    /BeschreibungUnteraufgaben/,
  );
  await page.mouse.up();
  const inlineGroup = main.locator('[data-layout-tab-group="tab:description"]');
  const subTasksTab = inlineGroup.getByRole("button", {
    name: "Unteraufgaben",
    exact: true,
  });
  await subTasksTab.waitFor();
  assert.equal(
    await inlineGroup
      .getByRole("heading", { name: "Beschreibung", exact: true })
      .locator("..")
      .evaluate((header) => getComputedStyle(header).position),
    "absolute",
    "The tab label replaces the title row without taking up space",
  );
  assert.equal(
    await inlineGroup.evaluate((element) =>
      element.previousElementSibling?.getAttribute("data-layout-field"),
    ),
    "title",
  );
  await subTasksTab.click();
  const groupedSubTasks = inlineGroup.locator(
    '[data-layout-field="subIssues"]',
  );
  await groupedSubTasks.waitFor();
  assert.equal(await subTasks.count(), 1);
  assert.equal(
    await groupedSubTasks
      .getByRole("heading", { name: "Unteraufgaben", exact: true })
      .evaluate((element) => element.getBoundingClientRect().width),
    1,
    "The open tab already labels the sub-issues section",
  );
  const groupedAdd = groupedSubTasks.getByRole("button", {
    name: "Unteraufgabe hinzufügen",
  });
  const subTasksIcon = subTasks
    .getByRole("heading", { name: "Unteraufgaben", exact: true })
    .locator("..")
    .locator(':scope > svg[aria-hidden="true"]');
  await subTasksIcon.waitFor({ state: "attached" });
  assert.equal(await subTasksIcon.isVisible(), false);
  await groupedAdd.getByText("Unteraufgabe hinzufügen").waitFor();
  await grab(subTasksTab);
  const regroupTarget = await relationships.boundingBox();
  assert(regroupTarget);
  await page.mouse.move(
    regroupTarget.x + regroupTarget.width / 2,
    regroupTarget.y + 3,
  );
  await main
    .locator('[data-layout-placeholder][data-layout-before="relations"]')
    .waitFor();
  await page.mouse.up();
  // One tab is no tab bar: both are ordinary widgets again.
  await main.locator(':scope > [data-layout-field="description"]').waitFor();
  assert.equal(await inlineGroup.count(), 0);
  await main.locator(':scope > [data-layout-field="subIssues"]').waitFor();
  await subTasks
    .locator("header")
    .filter({ hasText: "Unteraufgaben" })
    .first()
    .waitFor();
  await grab(subTasks);
  const singleTarget = await description.boundingBox();
  assert(singleTarget);
  await page.mouse.move(
    singleTarget.x + singleTarget.width / 2,
    singleTarget.y + singleTarget.height / 2,
  );
  await groupingPreview.waitFor();
  await page.mouse.up();
  await subTasksTab.waitFor();
  assert.equal(
    await dialog.locator("[data-layout-tab-group] > nav").count(),
    2,
  );
  // The widget inside a tab drags out just like its tab — also the first one,
  // whose place the group stands at.
  await inlineGroup
    .getByRole("button", { name: "Beschreibung", exact: true })
    .click();
  await grab(inlineGroup.locator('[data-layout-field="description"]'));
  const outTarget = await relationships.boundingBox();
  assert(outTarget);
  await page.mouse.move(outTarget.x + outTarget.width / 2, outTarget.y + 3);
  await main
    .locator('[data-layout-placeholder][data-layout-before="relations"]')
    .waitFor();
  await page.mouse.up();
  await main.locator(':scope > [data-layout-field="description"]').waitFor();
  await main.locator(':scope > [data-layout-field="subIssues"]').waitFor();
  assert.equal(await inlineGroup.count(), 0);
  await resetLayout();
  await dirty.waitFor({ state: "detached" });
  await grab(status);
  const propertyTarget = await description.boundingBox();
  assert(propertyTarget);
  await page.mouse.move(
    propertyTarget.x + propertyTarget.width / 2,
    propertyTarget.y + propertyTarget.height / 2,
  );
  await main.locator("[data-layout-placeholder]").waitFor();
  assert.equal(await main.locator("[data-layout-grouping]").count(), 0);
  await cancel(page.locator('body > [data-layout-field="status"][inert]'));
  assert.equal(await dirty.count(), 0);

  // Properties dropped in the main area become cells of one bar, and the
  // horizontal position decides on which side of a cell the next one lands.
  const titleField = main.locator('[data-layout-field="title"]');
  async function dropAfterTitle(field) {
    await grab(aside.locator(`[data-layout-field="${field}"]`));
    const target = await titleField.boundingBox();
    assert(target);
    await page.mouse.move(
      target.x + target.width / 2,
      target.y + target.height - 2,
      { steps: 6 },
    );
    await main.locator("[data-layout-placeholder]").waitFor();
    await page.mouse.up();
  }
  await dropAfterTitle("status");
  const statusCell = main.locator('[data-layout-field="status"]');
  await statusCell.waitFor();
  assert.equal(await statusCell.getAttribute("data-layout-placement"), "main");
  assert.equal(await statusCell.getAttribute("data-layout-kind"), "property");

  await grab(aside.locator('[data-layout-field="priority"]'));
  const statusRect = await statusCell.boundingBox();
  assert(statusRect);
  await page.mouse.move(
    statusRect.x + 6,
    statusRect.y + statusRect.height / 2,
    { steps: 8 },
  );
  const barSlot = main.locator(
    '[data-layout-placeholder][data-layout-before="status"]',
  );
  await barSlot.waitFor();
  const barSlotBox = await barSlot.boundingBox();
  const statusCellBox = await statusCell.boundingBox();
  assert(barSlotBox && statusCellBox);
  assert(
    Math.abs(barSlotBox.y - statusCellBox.y) < 4,
    "The slot opens beside the cell, on the same line",
  );
  await page.mouse.up();
  const barOrder = await main
    .locator(":scope > [data-layout-field]")
    .evaluateAll((items) => items.map((item) => item.dataset.layoutField));
  assert.deepEqual(barOrder.slice(0, 3), ["title", "priority", "status"]);
  const [priorityBox, statusAfter] = await Promise.all([
    main.locator('[data-layout-field="priority"]').boundingBox(),
    statusCell.boundingBox(),
  ]);
  assert(priorityBox && statusAfter);
  assert(
    Math.abs(priorityBox.y - statusAfter.y) < 2 &&
      priorityBox.x < statusAfter.x,
    "Neighboring properties share one line",
  );
  await resetLayout();
  await dirty.waitFor({ state: "detached" });

  // Property groups: hold one property over another to bundle them, then
  // switch the layout, name the group, add a member and move it as a whole.
  const widget = (field) => dialog.locator(`[data-layout-field="${field}"]`);
  const typeRow = aside.locator('[data-layout-field="type"]');
  await grab(widget("priority"));
  const typeBox = await typeRow.boundingBox();
  assert(typeBox);
  await page.mouse.move(
    typeBox.x + typeBox.width / 2,
    typeBox.y + typeBox.height / 2,
    { steps: 6 },
  );
  await typeRow.and(page.locator('[data-layout-grouping="ready"]')).waitFor();
  await page.mouse.up();
  const card = aside.locator("[data-layout-property-group]");
  await card.waitFor();
  const members = () =>
    card
      .locator("[data-layout-property-group-list] > [data-layout-field]")
      .evaluateAll((items) => items.map((item) => item.dataset.layoutField));
  assert.deepEqual(await members(), ["type", "priority"]);
  assert.equal(await card.getAttribute("data-orientation"), "vertical");

  await card.getByRole("button", { name: "Gruppe bearbeiten" }).click();
  await settings.getByRole("radio", { name: "Nebeneinander" }).click();
  await settings.getByRole("textbox", { name: "Titel" }).fill("Triage");
  await settings.getByRole("button", { name: "Fertig" }).last().click();
  await page
    .getByRole("button", { name: "Fertig" })
    .first()
    .waitFor({ state: "detached" });
  assert.equal(await card.getAttribute("data-orientation"), "horizontal");
  await card.getByText("Triage", { exact: true }).waitFor();

  // The group's panel also lays it out.
  await card.getByRole("button", { name: "Gruppe bearbeiten" }).click();
  await settings.getByRole("radio", { name: "An", exact: true }).click();
  await settings.getByRole("radio", { name: "Ausblenden" }).click();
  await settings.getByRole("button", { name: "Fertig" }).last().click();
  await page
    .getByRole("button", { name: "Fertig" })
    .first()
    .waitFor({ state: "detached" });
  assert.equal(await card.getAttribute("data-dividers"), "true");
  assert.equal(await card.getAttribute("data-labels"), "hidden");

  // A tab group has settings of its own.
  const discussion = dialog.locator('[data-layout-tab-group="discussion"]');
  await discussion
    .getByRole("button", { name: "Tab-Gruppe bearbeiten" })
    .click();
  await settings.getByRole("radio", { name: "Pillen" }).click();
  await settings.getByRole("radio", { name: "Volle Breite" }).click();
  await settings
    .getByRole("textbox", { name: "Tab Aktivität umbenennen" })
    .fill("Verlauf");
  await settings.getByRole("button", { name: "Fertig" }).last().click();
  await page
    .getByRole("button", { name: "Fertig" })
    .first()
    .waitFor({ state: "detached" });
  assert.equal(await discussion.getAttribute("data-tab-style"), "pills");
  assert.equal(await discussion.getAttribute("data-tab-stretch"), "true");
  await discussion
    .getByRole("button", { name: "Verlauf", exact: true })
    .waitFor();

  // A property dropped into the card joins the group at the end.
  await grab(widget("status"));
  const priorityCell = await card
    .locator('[data-layout-field="priority"]')
    .boundingBox();
  assert(priorityCell);
  await page.mouse.move(
    priorityCell.x + priorityCell.width - 4,
    priorityCell.y + priorityCell.height / 2,
    { steps: 8 },
  );
  await card.locator("[data-layout-placeholder]").waitFor();
  await page.mouse.up();
  await card.locator('[data-layout-field="status"]').waitFor();
  assert.deepEqual(await members(), ["type", "priority", "status"]);

  // The whole group moves by its grip, members and settings included.
  await grab(card.locator('[class*="issuePropertyGroupGrip"]'));
  const descriptionBox = await description.boundingBox();
  assert(descriptionBox);
  await page.mouse.move(
    descriptionBox.x + descriptionBox.width / 2,
    descriptionBox.y + 4,
    { steps: 8 },
  );
  await main
    .locator('[data-layout-placeholder][data-layout-before="description"]')
    .waitFor();
  await page.mouse.up();
  const movedCard = main.locator("[data-layout-property-group]");
  await movedCard.waitFor();
  assert.equal(await aside.locator("[data-layout-property-group]").count(), 0);
  assert.equal(await movedCard.getAttribute("data-orientation"), "horizontal");
  await movedCard.getByText("Triage", { exact: true }).waitFor();
  const movedOrder = await main
    .locator(":scope > :is([data-layout-field], [data-layout-property-group])")
    .evaluateAll((items) =>
      items.map(
        (item) =>
          item.dataset.layoutField ??
          `group:${item.dataset.layoutPropertyGroupAnchor}`,
      ),
    );
  assert.deepEqual(movedOrder.slice(0, 3), [
    "title",
    "group:type",
    "description",
  ]);

  await movedCard.hover();
  await movedCard.getByRole("button", { name: "Gruppierung aufheben" }).click();
  await main.locator('[data-layout-field="status"]').waitFor();
  assert.equal(await dialog.locator("[data-layout-property-group]").count(), 0);
  await resetLayout();
  await dirty.waitFor({ state: "detached" });

  console.log(
    "Passed: issue layout drag and drop, tab grouping and collapse, automatic tab scrolling, restoring removed fields, moving required fields, widget sizes and settings, edit mode keys, the property bar, property groups with their layout, and tab group settings.",
  );
} finally {
  await browser?.close();
  await pool.end();
}
