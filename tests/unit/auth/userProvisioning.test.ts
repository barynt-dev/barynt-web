import { beforeEach, describe, expect, it, mock } from "bun:test";

// `@/lib/project-membership` is deliberately left unmocked: `projectMembership.test.ts`
// and `projectMembers.test.ts` run in the same process (see CLAUDE.md) and
// rely on the real `enrollInWorkspaceProjects` — a mock here would win for
// the rest of the process and make both test the wrong thing.
const mockWorkspaceDomainFindUnique = mock();
const mockWorkspaceMemberCreate = mock();
const mockWorkspaceMemberFindUnique = mock();
const mockProjectFindMany = mock();
const mockProjectMemberCreateMany = mock();
const firstUser = mock();
const lock = mock();

const tx = {
  workspaceDomain: { findUnique: mockWorkspaceDomainFindUnique },
  workspaceMember: {
    create: mockWorkspaceMemberCreate,
    findUnique: mockWorkspaceMemberFindUnique,
  },
  project: { findMany: mockProjectFindMany },
  projectMember: { createMany: mockProjectMemberCreateMany },
  user: { findFirst: firstUser },
  $executeRaw: lock,
  // biome-ignore lint/suspicious/noExplicitAny: test double for Prisma.TransactionClient
} as any;

import { newAccountRole, provisionNewUser } from "@/lib/user-provisioning";

describe("provisionNewUser()", () => {
  beforeEach(() => {
    for (const m of [
      mockWorkspaceDomainFindUnique,
      mockWorkspaceMemberCreate,
      mockWorkspaceMemberFindUnique,
      mockProjectFindMany,
      mockProjectMemberCreateMany,
    ]) {
      m.mockReset();
    }
    mockWorkspaceMemberCreate.mockResolvedValue({});
    // `enrollInWorkspaceProjects` runs for real, but finds nothing to enroll
    // here — the membership itself is already proven above via
    // `workspaceMember.create`.
    mockWorkspaceMemberFindUnique.mockResolvedValue(null);
    mockProjectFindMany.mockResolvedValue([]);
  });

  it("joins automatically when the domain is claimed", async () => {
    mockWorkspaceDomainFindUnique.mockResolvedValue({ workspaceId: "acme" });

    await provisionNewUser(tx, { userId: "u-new", email: "new@acme.com" });

    expect(mockWorkspaceDomainFindUnique).toHaveBeenCalledWith({
      where: { domain: "acme.com" },
      select: { workspaceId: true },
    });
    expect(mockWorkspaceMemberCreate.mock.calls[0][0].data).toMatchObject({
      workspaceId: "acme",
      userId: "u-new",
      pending: false,
    });
    // Proves that `enrollInWorkspaceProjects` (real, not mocked) ran for
    // exactly this workspace.
    expect(mockProjectFindMany).toHaveBeenCalledWith({
      where: { workspaceId: "acme", visibility: "public" },
      select: { id: true },
    });
  });

  it("leaves accounts without a matching domain untouched", async () => {
    mockWorkspaceDomainFindUnique.mockResolvedValue(null);

    await provisionNewUser(tx, { userId: "u-new", email: "new@example.com" });

    expect(mockWorkspaceMemberCreate).not.toHaveBeenCalled();
    expect(mockProjectFindMany).not.toHaveBeenCalled();
  });
});

describe("newAccountRole()", () => {
  beforeEach(() => {
    firstUser.mockReset().mockResolvedValue(null);
    lock.mockReset().mockResolvedValue(1);
  });

  it("never bootstraps through public registration", async () => {
    await expect(newAccountRole(tx, "public", true)).rejects.toThrow(
      "setup required",
    );
    await expect(newAccountRole(tx, "public", false)).rejects.toThrow(
      "disabled",
    );
  });

  it("checks for an existing account only after taking the creation lock", async () => {
    firstUser.mockImplementation(async () => {
      expect(lock).toHaveBeenCalledTimes(1);
      return null;
    });
    expect(await newAccountRole(tx, "cli", false)).toBe("platform_admin");
  });

  it("never promotes a later account, including another CLI request", async () => {
    firstUser.mockResolvedValue({ id: "existing" });
    expect(await newAccountRole(tx, "cli", false)).toBe("platform_member");
    expect(await newAccountRole(tx, "public", true)).toBe("platform_member");
    await expect(newAccountRole(tx, "public", false)).rejects.toThrow(
      "disabled",
    );
  });
});
