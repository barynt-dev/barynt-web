/**
 * Runs the unit test suite as a series of separate `bun test` processes —
 * see the "always use `bun run test`" section in CLAUDE.md for why a single
 * `bun test` invocation across all of `tests/unit/` doesn't work: Bun 1.3+
 * shares its module cache within one process, so a `mock.module()` call in
 * one file can leak into another file's real implementation (or vice
 * versa). Each segment below is a group of files that are safe to share a
 * process with each other, but not with files outside the group.
 *
 * Each segment writes a JUnit report plus its raw console output under
 * `test-results/`; `scripts/test-summary.ts` reads both to build the
 * GitHub Actions job summary (the JUnit file has structured pass/fail/time
 * per test, but Bun's `<failure>` elements carry no message — that only
 * shows up in the console output).
 */

const COVERAGE = process.argv.includes("--coverage");

const SEGMENTS: string[][] = [
  [
    "tests/unit/auth",
    "tests/unit/workspace/createWorkspace.test.ts",
    "tests/unit/workspace/pendingInvitations.test.ts",
    "tests/unit/workspace/workspaceAvatar.test.ts",
    "tests/unit/workspace/workspaceDomains.test.ts",
    "tests/unit/workspace/workspaceSettings.test.ts",
    "tests/unit/issues",
    "tests/unit/tabbar",
    "tests/unit/projects",
    "tests/unit/invitations",
    "tests/unit/admin/breakGlass.test.ts",
    "tests/unit/admin/mailTemplates.test.ts",
    "tests/unit/admin/platformAccounts.test.ts",
    "tests/unit/admin/platformQueries.test.ts",
    "tests/unit/admin/platformWorkspaces.test.ts",
    "tests/unit/audit",
    "tests/unit/i18n",
    "tests/unit/dashboard",
    // Trailing slash: Bun matches these as prefixes, and
    // `tests/unit/workflow-actions` and `-rules` have a process of their own.
    "tests/unit/workflow/",
    "tests/unit/permissions/rbac.test.ts",
    "tests/unit/permissions/roleActions.test.ts",
    "tests/unit/permissions/roleManagerView.test.ts",
    "tests/unit/api-keys/apiAuth.test.ts",
    "tests/unit/api-keys/createApiKey.test.ts",
    "tests/unit/api-keys/revokeApiKey.test.ts",
    "tests/unit/api-keys/cursor.test.ts",
    "tests/unit/api-keys/rateLimit.test.ts",
    "tests/unit/webhooks/actions.test.ts",
    "tests/unit/webhooks/delivery.test.ts",
    "tests/unit/webhooks/url.test.ts",
  ],
  // Webhook delivery (BARY-249): mocks `@/lib/permissions` and `@/lib/audit`
  // with its own shapes, unlike `webhooks/actions.test.ts` in segment 0.
  // `destination.test.ts` (BARY-266) mocks nothing and shares it.
  [
    "tests/unit/webhooks/deliver.test.ts",
    "tests/unit/webhooks/destination.test.ts",
  ],
  // `lib/labels` with its own `@/lib/db` mock: in segment 0 the issue
  // actions load it first, bound to another file's mock.
  ["tests/unit/labels/labelsForProject.test.ts"],
  ["tests/unit/permissions/resolver.test.ts"],
  // Saved views (BARY-163): `actions.test.ts` mocks `@/lib/permissions` and
  // `@/lib/audit` entirely — kept out of segment 0, where files test or rely
  // on the real modules.
  ["tests/unit/views"],
  // Own invocation: sharing segment 0 with tests/unit/projects made
  // projectMembers.test.ts fail on `db.workspace.findUnique` inside
  // sendInvitationEmail — a module-cache race triggered merely by this
  // file's presence in that process, not by anything it mocks itself (it
  // mocks nothing). See the "always use `bun run test`" races in CLAUDE.md.
  ["tests/unit/realtime"],
  ["tests/unit/session"],
  // Mocks `@/lib/permissions` and `@/lib/session` entirely, so it can't share
  // segment 0 with the files that rely on the real ones.
  ["tests/unit/issueLayout/actions.test.ts"],
  ["tests/unit/issueLayout/widgetActions.test.ts"],
  [
    "tests/unit/richtext",
    "tests/unit/table",
    "tests/unit/ui",
    // The pure ones only; the files that mock `@/lib/db` have processes of
    // their own below.
    "tests/unit/customfields/validate.test.ts",
    "tests/unit/customfields/datetime.test.ts",
    "tests/unit/customfields/group.test.ts",
    "tests/unit/customfields/favicon.test.ts",
  ],
  // Release automation (scripts/release) and the published docs (docs/guide):
  // pure functions and file checks, no mocks.
  ["tests/unit/release", "tests/unit/docs", "tests/unit/security"],
  ["tests/unit/account"],
  // Mocks `@/lib/db`, `@/lib/permissions` and `@/lib/audit` — own process,
  // like the other action tests that replace `@/lib/permissions`.
  ["tests/unit/customfields/actions.test.ts"],
  // Mocks `@/lib/db` with a different shape than `actions.test.ts` and
  // `@/features/issues/audit` — a process of its own.
  ["tests/unit/customfields/values.test.ts"],
  // Same reason again: its own `@/lib/db` and audit mocks.
  ["tests/unit/customfields/api.test.ts"],
  ["tests/unit/notifications"],
  ["tests/unit/mail/send.test.ts"],
  [
    "tests/unit/mail/config.test.ts",
    "tests/unit/mail/templates.test.ts",
    "tests/unit/mail/override.test.ts",
    "tests/unit/mail/catalog.test.ts",
    "tests/unit/mail/preview.test.ts",
  ],
  ["tests/unit/storage/avatars.test.ts"],
  ["tests/unit/storage/attachments.test.ts"],
  [
    "tests/unit/storage/config.test.ts",
    "tests/unit/storage/keys.test.ts",
    "tests/unit/storage/presign.test.ts",
  ],
  // `/api/health`: mocks `@/lib/db` down to `$queryRaw` alone — kept out of
  // segment 0, where files rely on fuller `db` mocks of their own.
  ["tests/unit/health"],
  ["tests/unit/api-keys/route.test.ts"],
  // Attachments in the API/MCP: mocks `@/lib/storage/config` and stubs the
  // global `fetch` S3 is reached through — kept away from the storage tests
  // that check the real config.
  ["tests/unit/api-keys/attachments.test.ts"],
  ["tests/unit/api-keys/richtext.test.ts"],
  // Mocks `@/lib/db` and `@/lib/permissions` to check workspace-scoped
  // statuses/priorities (BARY-280).
  ["tests/unit/api-keys/workflowScope.test.ts"],
  // Workflow settings actions (BARY-282): mocks `@/lib/permissions`,
  // `@/lib/audit` and `@/lib/realtime/store` entirely.
  ["tests/unit/workflow-actions"],
  // Workflow rules on the server (BARY-285): mocks `@/lib/permissions`,
  // `@/lib/audit` and the issue audit entirely.
  ["tests/unit/workflow-rules"],
  // Tests `@/lib/system-settings` for real; `workspace/createWorkspace.test.ts`
  // mocks that module away entirely, and the mock would otherwise win the
  // module-cache race for the rest of segment 0 — see CLAUDE.md.
  ["tests/unit/admin/systemSettings.test.ts"],
  // Mocks `@/lib/app-url` (for a deterministic canonical MCP resource URI
  // in the exchange/verify tests) — `lib/invitations.ts`,
  // `lib/invite-links.ts`, `lib/issue-share.ts`, and the mail templates all
  // import the real `appUrl`/`appBaseUrl`, and plenty of segment-0 tests
  // exercise those. Same module-cache-race risk as every other case here.
  ["tests/unit/oauth"],
  // Real `next/server` import — patches process-wide globals, see CLAUDE.md.
  ["tests/unit/proxy"],
  // Sign-in links (BARY-270): mocks `@/auth`, `@/lib/audit` and `@/lib/rbac`
  // away for the CLI endpoint — would leak into the auth tests of segment 0.
  ["tests/unit/login-link"],
  ["tests/unit/boardPermissions.test.ts"],
  // Mocks `@/lib/project-membership` away entirely — see CLAUDE.md.
  [
    "tests/unit/workspace/inviteLinks.test.ts",
    "tests/unit/workspace/inviteWorkspaceMember.test.ts",
    "tests/unit/workspace/removeMember.test.ts",
    "tests/unit/workspace/teams.test.ts",
  ],
];

async function runSegment(paths: string[], index: number): Promise<number> {
  const args = ["test", ...paths];
  if (COVERAGE) args.splice(1, 0, "--coverage");

  const part = String(index).padStart(2, "0");
  let outFile: Bun.BunFile | undefined;
  if (!COVERAGE) {
    args.splice(1, 0, `--reporter-outfile=test-results/part-${part}.xml`);
    args.splice(1, 0, "--reporter=junit");
    outFile = Bun.file(`test-results/part-${part}.log`);
  }

  const proc = Bun.spawn(["bun", ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });

  // Bun's default reporter (file headers, error detail, the `(pass|fail)`
  // lines, the run summary) writes to stderr; stdout only carries the
  // version banner. Only stderr needs to land in the log file that
  // `test-summary.ts` parses for failure detail — both still stream to the
  // terminal for a normal `bun run test` experience.
  const writer = outFile?.writer();
  const forward = async (
    stream: ReadableStream<Uint8Array>,
    sink: NodeJS.WriteStream,
    capture: boolean,
  ) => {
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      sink.write(value);
      if (capture) writer?.write(value);
    }
  };
  await Promise.all([
    forward(proc.stdout, process.stdout, false),
    forward(proc.stderr, process.stderr, true),
  ]);
  await writer?.end();

  return proc.exited;
}

async function main() {
  await Bun.$`mkdir -p test-results`.quiet();

  for (const [index, paths] of SEGMENTS.entries()) {
    const exitCode = await runSegment(paths, index);
    if (exitCode !== 0) process.exit(exitCode);
  }
}

main();
