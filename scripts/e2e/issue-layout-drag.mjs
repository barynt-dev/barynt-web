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
  await activity.click();
  const activeContent = dialog.locator(
    '[data-layout-list][data-layout-region="activity"]',
  );
  await grab(subTasks.getByRole("heading", { name: "Unteraufgaben" }));
  await activeContent.scrollIntoViewIfNeeded();
  const activityBox = await activeContent.boundingBox();
  assert(activityBox);
  await page.mouse.move(
    activityBox.x + activityBox.width / 2,
    activityBox.y + 5,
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
  // A field alone in a tab of its own name shows no heading (the tab already
  // names it); its grip is the handle instead.
  await grab(commentField.locator(':scope > [class*="issueLayoutGrip"]'));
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
  await reset.waitFor();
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
  await reset.click();
  await commentsTab.click();
  await dialog
    .locator('[data-layout-region="comments"] [data-layout-field="comments"]')
    .waitFor();

  const attachments = main.locator('[data-layout-field="attachments"]');
  await grab(attachments.getByRole("heading", { name: "Anhänge" }));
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

  await grab(relationships.getByRole("heading", { name: "Beziehungen" }));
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
    await grab(subTasks.getByRole("heading", { name: "Unteraufgaben" }));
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
    sidebarTarget.x + sidebarTarget.width / 2,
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
  await reset.click();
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
  assert.equal(await reset.count(), 0);

  await status.getByText("Status", { exact: true }).hover();
  await status.getByRole("button", { name: "Status entfernen" }).click();
  await status.waitFor({ state: "detached" });
  await dialog
    .getByRole("combobox", { name: "Feld hinzufügen" })
    .selectOption("status");
  await status.waitFor();
  await reset.waitFor({ state: "detached" });

  const title = main.locator('[data-layout-field="title"]');
  const titleEditor = title.getByRole("textbox", { name: "Titel" });
  await titleEditor.click();
  assert(
    await titleEditor.evaluate((element) => element === document.activeElement),
  );
  await titleEditor.press("Escape");
  assert.equal(
    await title.getByRole("button", { name: "Titel entfernen" }).count(),
    0,
  );
  await grab(title.locator("[data-layout-title-drag]"));
  const titleTarget = await status.boundingBox();
  assert(titleTarget);
  await page.mouse.move(
    titleTarget.x + titleTarget.width / 2,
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
  await reset.click();
  await titleEditor.waitFor();

  await activity.click();
  await activityField.getByRole("heading", { name: "Aktivität" }).waitFor();
  await grab(activityField.locator(':scope > [class*="issueLayoutGrip"]'));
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
  await reset.click();
  await reset.waitFor({ state: "detached" });

  await grab(heading);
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
  await heading.waitFor();
  assert.equal(await reset.count(), 0);

  await grab(subTasks.getByRole("heading", { name: "Unteraufgaben" }));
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
  await groupedAdd.click();
  await page.getByPlaceholder("Issues durchsuchen…").waitFor();
  await subTasksTab.click();
  await page
    .getByPlaceholder("Issues durchsuchen…")
    .waitFor({ state: "hidden" });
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
  await inlineGroup.locator('[data-layout-field="description"]').waitFor();
  assert.equal(await inlineGroup.locator("nav").count(), 0);
  await main.locator(':scope > [data-layout-field="subIssues"]').waitFor();
  await subTasksIcon.waitFor({ state: "visible" });
  assert(
    await subTasks
      .getByRole("heading", { name: "Unteraufgaben", exact: true })
      .evaluate((element) => element.getBoundingClientRect().width > 1),
  );
  await grab(subTasks.getByRole("heading", { name: "Unteraufgaben" }));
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
  await reset.click();
  await reset.waitFor({ state: "detached" });
  await grab(status.getByText("Status", { exact: true }));
  const propertyTarget = await description.boundingBox();
  assert(propertyTarget);
  await page.mouse.move(
    propertyTarget.x + propertyTarget.width / 2,
    propertyTarget.y + propertyTarget.height / 2,
  );
  await main.locator("[data-layout-placeholder]").waitFor();
  assert.equal(await main.locator("[data-layout-grouping]").count(), 0);
  await cancel(page.locator('body > [data-layout-field="status"][inert]'));
  assert.equal(await reset.count(), 0);

  // Properties dropped in the main area become cells of one bar, and the
  // horizontal position decides on which side of a cell the next one lands.
  const titleField = main.locator('[data-layout-field="title"]');
  async function dropAfterTitle(field) {
    await grab(
      aside
        .locator(`[data-layout-field="${field}"]`)
        .locator('[class*="rowLabel"]')
        .first(),
    );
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

  await grab(
    aside
      .locator('[data-layout-field="priority"]')
      .locator('[class*="rowLabel"]')
      .first(),
  );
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
  await reset.click();
  await reset.waitFor({ state: "detached" });

  // Property groups: hold one property over another to bundle them, then
  // switch the layout, name the group, add a member and move it as a whole.
  const rowLabel = (field) =>
    dialog
      .locator(`[data-layout-field="${field}"]`)
      .locator('[class*="rowLabel"]')
      .first();
  const typeRow = aside.locator('[data-layout-field="type"]');
  await grab(rowLabel("priority"));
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

  await card.hover();
  await card.getByRole("button", { name: "Nebeneinander anzeigen" }).click();
  assert.equal(await card.getAttribute("data-orientation"), "horizontal");
  await card.getByRole("button", { name: "Gruppentitel bearbeiten" }).click();
  await card
    .getByRole("textbox", { name: "Gruppentitel bearbeiten" })
    .fill("Triage");
  await page.keyboard.press("Enter");
  await card.getByRole("heading", { name: "Triage" }).waitFor();

  // A property dropped into the card joins the group at the end.
  await grab(rowLabel("status"));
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
  await card.hover();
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
  await movedCard.getByRole("heading", { name: "Triage" }).waitFor();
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
  await reset.click();
  await reset.waitFor({ state: "detached" });

  console.log(
    "Passed: issue layout drag and drop, tab grouping and collapse, automatic tab scrolling, restoring removed fields, moving required fields, the property bar, and property groups.",
  );
} finally {
  await browser?.close();
  await pool.end();
}
