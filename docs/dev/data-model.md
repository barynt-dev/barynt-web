# Data model

The schema is [`prisma/schema.prisma`](../../prisma/schema.prisma) (about 1,800
lines, 60-odd models), the configuration is [`prisma.config.ts`](../../prisma.config.ts)
(Prisma 7 uses it as the entry point), and the generated client lands in
`lib/generated/prisma` (gitignored, created by `bun prisma generate`).

Database access goes through one client, `db` from [`lib/db.ts`](../../lib/db.ts),
a singleton on top of `pg` and the Prisma `pg` adapter. Use it only in Server
Components, Server Functions and route handlers, never in a client component.

## The model in groups

| Group | Models | What they are |
| --- | --- | --- |
| **Tenancy** | `Workspace`, `WorkspaceDomain`, `WorkspaceLink`, `SystemSettings` | A workspace is a tenant. `suspended` locks it without deleting. A domain claimed by a workspace lets matching sign-ups join automatically. `SystemSettings` is a single row of platform-wide switches. |
| **People** | `User`, `Account`, `Session`, `VerificationToken`, `Authenticator` | The person and how they sign in: OAuth accounts, magic-link tokens, passkeys (`Authenticator`). |
| **Membership** | `WorkspaceMember`, `Project`, `ProjectMember`, `Team`, `TeamMember`, `TeamProject`, `Invitation`, `InviteLink` | Who is in which workspace and project, with which role. `ProjectMember` is the access decision for a project: no row, no access. |
| **Roles** | `Role`, `Permission`, `RolePermission` | The permission registry and role bundles. See [Permissions](permissions.md). |
| **Work** | `Issue`, `IssueRelation`, `Comment`, `CommentReaction`, `Attachment`, `Label`, `ProjectHiddenLabel` | The issues and what hangs off them. |
| **Workflow vocabulary** | `Status`, `Priority`, `IssueType`, `ProjectHiddenStatus`/`ProjectHiddenPriority`/`ProjectHiddenIssueType`, `IssueStatusEvent`, `WorkflowRule` | Each workspace's own statuses, priorities and types, which of them a project hides, and the rules for moving between statuses. |
| **Views and personal state** | `SavedView`, `SavedViewUserState`, `IssueViewPreference`, `MyIssuesViewPreference`, `ProjectUserState`, `UserPreferences` | Saved views and how each person arranged the app. |
| **Dashboards** | `DashboardPreference`, `WorkspaceDashboardPreference`, `DashboardLayout`, `CustomWidget`, `DashboardNote` | Widget layouts and custom widgets. |
| **Integrations** | `ApiKey`, `OAuthClient`, `OAuthAuthorizationCode`, `OAuthAccessToken`, `OAuthRefreshToken`, `Webhook`, `WebhookProject` | API keys, the OAuth server for MCP, outgoing webhooks (a workspace's, or a member's own with `ownerId`) and the projects each workspace webhook reports on. |
| **Operations** | `Notification`, `AuditLog`, `MailTemplate` | The inbox, the audit trail, admin-edited mail templates. |

## Ideas that shape the schema

**Ids are strings.** Most ids are generated in code with a prefix (`uid("i")`
gives `i<uuid>`), some are `cuid()`. A **workspace's id is its slug**, which is why
URLs read `/acme/...`. A project has an id and a human `slug` plus a `prefix`
(`WEB`); an issue has a per-project counter `key`, so its reference is `WEB-42`.
The counter lives on the project (`lastIssueKey`) and is incremented atomically
whenever an issue is created.

**Rich text is JSON, with a text twin.** `Issue.description` and `Comment.body`
are ProseMirror documents (`Json`). Next to each sits a derived text column
(`descriptionText`, `bodyText`), rewritten on **every** write from
`toPlainText(doc)`, because `contains` does not work on `Json`. `Issue` also has a
generated `tsvector` column (title weighted above text) that Postgres keeps in
sync itself, used by the full-text search. Details in [Frontend](frontend.md#rich-text).

**Ordering is a float.** `Issue.rank` is a `Float`; dragging an issue between two
others gives it a rank between theirs (`features/issues/board/rank.ts`). No renumbering.

**Each workspace owns its statuses.** `Status`, `Priority` and `IssueType` rows
belong to a workspace, and optionally to one of its projects (like `Label`: a
row without `projectId` applies everywhere, a project can hide it through
`ProjectHiddenStatus` and so on; managed on the project's settings pages under `config.manage` in the project, BARY-283). Keys and priority levels stay unique across the whole workspace, project rows included, so a project's own priority takes the next free level. Lists sort by `STATUS_ORDER`/`TYPE_ORDER` (`lib/statuses.ts`): workspace rows before a project's own. A new workspace gets a copy of the defaults in
`lib/workspace-defaults.ts` (`provisionWorkflowValues`). Issues refer to them by
**key**, not by row id: `Issue.status` holds `Status.key`, `Issue.type` holds
`IssueType.key`, `Issue.priority` holds `Priority.level` (higher is more
important, 0 is "no priority"). A key is unique within its workspace and never
changes, so saved filters, `IssueStatusEvent` and the API keep working when a
value is renamed. The app hands the key out as the value's `id`. Because the
same key can mean something else in another workspace, every status lookup is
scoped to one (`lib/statuses.ts`). There is no foreign key behind it, so a value
in use may only be removed after its issues are moved. A status carries a
**category** (`backlog`, `unstarted`, `started`, `completed`, `canceled`); whether
an issue counts as open or closed hangs on the category, never on the status's name.

**Workflow rules sit on a status.** A `WorkflowRule` (BARY-285) names a status by
key, a `kind` and a JSON `config` (locked targets, allowed sources, project role
keys, required fields). Kinds and the evaluator are in `lib/workflow-rules.ts`,
which has no dependencies: the board, the pickers (`useMoveGuard`), the server
actions and the API (`features/workflow/rules.ts`) all decide with it. A rule
without `projectId` applies in every project; a project's own rules add to the
workspace's. A status without rules is free. Deleting a status deletes the rules
on it; a rule that names a deleted status elsewhere just stops matching.

**No code depends on a default key.** A workspace can rename, add and remove
values, so the app decides by category, position or flag. The rules live in
`lib/workflow-values.ts`:

| Question | Rule |
| --- | --- |
| Which status does a new issue start in? | the one marked `isDefault`, else the first `backlog`, else the first `unstarted` status the project offers (`defaultStatusId`) |
| Which status does the "In review" metric count? | the last `started` status, if there are at least two (`reviewStatusId`) |
| What is "no priority"? | level 0, the column's default (`isNoPriority`) |
| Which priorities need attention? | the ones marked `urgent`, plus the highest one that isn't (`attentionLevels`) |
| Which icon does a value show? | its own `icon`, else one by category (status) or by rank among the workspace-wide priorities (priority) |
| Which values can an issue get? | only those its project offers; creating and changing an issue checks this (`unofferedWorkflowValue` in `lib/statuses.ts`), and `Issue.status`/`Issue.type` have no database default |

The dashboard decides "In review", "Urgent" and "Needs attention" per project
(`features/dashboard/widgets/tiles/data/project-rules.ts`), so one project's
values never change another's numbers. The audit log stores the status and
priority icons with each change, so it shows them where the workspace's values
aren't loaded (the platform admin). The workspace layout passes the values to
the icons through
`WorkflowValuesProvider` (`lib/workflow-values-context.tsx`).
`tests/unit/workflow/noHardcodedValues.test.ts` fails if a default key or level
appears in the app code again.

**History where metrics need it.** `Issue.closedAt` is its own column (set when
the status becomes `completed`/`canceled`, cleared when work resumes), because
`updated` changes with every later edit and would make throughput and cycle time
wrong in hindsight. `IssueStatusEvent` is append-only: one row per status change,
with the category frozen at that moment, which feeds the flow metrics on the
dashboard (cumulative flow, cycle time, burndown).

**Archived, not deleted.** `Issue.archivedAt` (set from the issue's More menu)
keeps an issue whole but takes it out of every list: the board and list queries
(`features/issues/data/issue-list.ts`), search, the dashboard tiles (through
`ctx.base`), the issue widgets' lists and numbers, the project counts and the
public API's issue lists all filter on `archivedAt: null`. A new query that lists
issues to people must do the same — unless its filter names the `archived`
field (`namesArchive`), which is how the archive is shown. The issue itself still loads by id or
reference, so its link keeps working.

**Watching is an exception list.** `IssueWatch` rows exist only where someone
differs from the standard: `watching = true` adds a person to an issue's comment and
status notifications, `watching = false` takes the assignee or reporter out
(`issueRecipients` in `features/issues/data/actions.ts`). Layout templates have no
table of their own: they are `IssueLayoutSetting` rows keyed `["template",
workspaceId, id]`, which the layout lookup never reads.

**Free-form where it avoids migrations.** `AuditLog.meta` and `targetType` are
free-form, `ApiKey.scopes` is a string array rather than an enum, so a new audit
event or a new scope needs no migration. The audit row freezes the actor's name
and colour at the time so it stays readable after the account is gone.

**Secrets are hashed, except where they must not be.** API keys and OAuth tokens
are stored as SHA-256 digests (they carry 256 bits of randomness, so a slow
password hash adds nothing); the raw value is shown once. A webhook **secret** is
stored in the clear because it has to be read back to sign every delivery.

## Changing the schema

Always do all three steps. Doing one alone breaks something.

```
1. Edit prisma/schema.prisma
2. bun prisma migrate dev --name <what-changed>   creates the migration and regenerates the client
3. Update the seed and every action/query that must know the new field
```

- Step 1 alone leaves client and database out of sync. Step 2 without 1 creates
  no migration. Forgetting 3 breaks `prisma/seed.ts` and with it `bun run db:reset`.
- **A new NOT NULL column without a default** needs a hand-written backfill in the
  generated `migration.sql`; Prisma cannot guess one:

  ```sql
  ALTER TABLE "Model" ADD COLUMN "field" TEXT;
  UPDATE "Model" SET "field" = <backfill>;
  ALTER TABLE "Model" ALTER COLUMN "field" SET NOT NULL;
  ```
- **Every foreign key gets an index.** PostgreSQL doesn't create one, and
  without it joins and cascading deletes scan the whole table. A new relation
  adds `@@index([theFkColumn])` unless an existing index already starts with
  that column (a composite primary key or `@@unique` counts). Remove
  `ALTER COLUMN "searchVector" DROP DEFAULT` from a generated migration: that
  column is generated by Postgres and Prisma misreads it.
- **Never leave a directory under `prisma/migrations/` without a
  `migration.sql`.** It breaks `migrate deploy` with error `P3015`.
- Migrations are applied in order and **never edited after they have shipped**.
  Fix a mistake with a new migration.
- Migrations run on every start of the app container (`docker/entrypoint.sh`),
  using a database-wide advisory lock, so replicas starting together apply each
  migration once.
- A new **permission** is not a schema change but needs provisioning. See
  [Permissions](permissions.md#introducing-a-new-permission).

## Seed and bootstrap

| | `prisma/bootstrap.ts` | `prisma/seed.ts` |
| --- | --- | --- |
| Purpose | What every installation needs: the shared permissions and system roles, plus default statuses, priorities and types for any workspace that has none | Demo data for development: the Nimbus workspace, people for every role, projects, issues |
| Destructive | No, idempotent (upserts and `skipDuplicates`) | **Yes**, deletes every row first |
| Runs | At every start of the app container, and from `bun run db:up` | `bun run db:dev`, `db:seed`, `db:reset` |

`seed.ts` calls the bootstrap instead of duplicating it, so the two cannot drift.
If you add a system role or other shared data, it goes into the bootstrap path.

## Language of comments

Code comments and documentation are English. The older doc comments inside
`schema.prisma` are German; leave them as they are, and write new ones in English.
