import { beforeEach, describe, expect, it, mock } from "bun:test";

// The root page decides where a signed-in account lands (BARY-320, 333,
// 337). Everything it reads is mocked; `redirect` throws like Next's does.
class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}
mock.module("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
mock.module("@/lib/session", () => ({
  getSession: async () => ({ userId: "u1" }),
}));
mock.module("@/features/account/queries", () => ({
  getMyPreferences: async () => ({ startPage: "workspace", startViewId: null }),
}));
mock.module("@/features/views/queries", () => ({
  startViewTarget: async () => null,
}));
function StaleSessionStub() {
  return null;
}
mock.module("@/features/auth/components/StaleSession", () => ({
  StaleSession: StaleSessionStub,
}));
function NoWorkspaceStub() {
  return null;
}
mock.module("@/features/workspaces/components/NoWorkspace/NoWorkspace", () => ({
  NoWorkspace: NoWorkspaceStub,
}));
const settings = {
  allowWorkspaceCreation: false,
  defaultWorkspaceId: "wdefault" as string | null,
};
mock.module("@/lib/system-settings", () => ({
  getSystemSettings: async () => settings,
  canCreateWorkspace: (s: typeof settings) =>
    s.allowWorkspaceCreation || !s.defaultWorkspaceId,
}));
mock.module("@/lib/user-provisioning", () => ({
  joinWorkspaceAsMember: async () => {},
}));

let currentUser: { id: string; onboardedAt: Date; deactivatedAt: Date | null } =
  { id: "u1", onboardedAt: new Date(), deactivatedAt: null };
const projectMemberFindFirst = mock();
const workspaceFindUnique = mock();
mock.module("@/lib/db", () => ({
  db: {
    user: {
      findUnique: async () => currentUser,
    },
    workspaceMember: {
      findFirst: async () => null,
      findUnique: async () => null,
    },
    workspace: { findUnique: workspaceFindUnique },
    projectMember: { findFirst: projectMemberFindFirst },
    invitation: { findFirst: async () => null },
  },
}));

const { default: LocaleRootPage } = await import("@/app/[locale]/page");

async function land(): Promise<string | "no-workspace" | "signed-out"> {
  try {
    const result = await LocaleRootPage({
      params: Promise.resolve({ locale: "en" }),
    });
    if ((result as { type?: unknown })?.type === NoWorkspaceStub)
      return "no-workspace";
    if ((result as { type?: unknown })?.type === StaleSessionStub)
      return "signed-out";
    throw new Error("rendered something else");
  } catch (error) {
    if (error instanceof Redirect) return error.to;
    throw error;
  }
}

beforeEach(() => {
  projectMemberFindFirst.mockReset();
  workspaceFindUnique.mockReset();
  settings.allowWorkspaceCreation = false;
  settings.defaultWorkspaceId = "wdefault";
  currentUser = { id: "u1", onboardedAt: new Date(), deactivatedAt: null };
});

describe("root page for an account without a workspace row (BARY-337)", () => {
  it("sends a project guest to its project's workspace when the default is suspended", async () => {
    workspaceFindUnique.mockResolvedValue({ id: "wdefault", suspended: true });
    projectMemberFindFirst.mockResolvedValue({
      project: { workspaceId: "wguest" },
    });
    expect(await land()).toBe("/en/wguest");
    // Only open workspaces, and not one with a pending invitation.
    expect(projectMemberFindFirst).toHaveBeenCalledWith({
      where: {
        userId: "u1",
        project: {
          workspace: {
            suspended: false,
            members: { none: { userId: "u1", pending: true } },
          },
        },
      },
      select: { project: { select: { workspaceId: true } } },
    });
  });

  it("still ends on the message without any project", async () => {
    workspaceFindUnique.mockResolvedValue({ id: "wdefault", suspended: true });
    projectMemberFindFirst.mockResolvedValue(null);
    expect(await land()).toBe("no-workspace");
  });

  it("joins an open default workspace first, as before", async () => {
    workspaceFindUnique.mockResolvedValue({ id: "wdefault", suspended: false });
    projectMemberFindFirst.mockResolvedValue({
      project: { workspaceId: "wguest" },
    });
    expect(await land()).toBe("/en/wdefault");
    expect(projectMemberFindFirst).not.toHaveBeenCalled();
  });

  it("prefers the guest's project over the creation form", async () => {
    settings.allowWorkspaceCreation = true;
    projectMemberFindFirst.mockResolvedValue({
      project: { workspaceId: "wguest" },
    });
    expect(await land()).toBe("/en/wguest");
  });

  it("sends an account with nothing at all to the creation form", async () => {
    settings.allowWorkspaceCreation = true;
    projectMemberFindFirst.mockResolvedValue(null);
    expect(await land()).toBe("/en/create-workspace");
  });

  it("signs a deactivated account out before anything else (BARY-353)", async () => {
    currentUser = { ...currentUser, deactivatedAt: new Date() };
    // An open default workspace: it must not be joined.
    workspaceFindUnique.mockResolvedValue({ id: "wdefault", suspended: false });
    projectMemberFindFirst.mockResolvedValue({
      project: { workspaceId: "wguest" },
    });
    expect(await land()).toBe("signed-out");
    expect(workspaceFindUnique).not.toHaveBeenCalled();
    expect(projectMemberFindFirst).not.toHaveBeenCalled();
  });
});
