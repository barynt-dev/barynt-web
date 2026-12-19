import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { getSession } from "@/lib/session";
import { resolveAvatarUrl } from "@/lib/storage";

export const getPublicViewer = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.userId, deactivatedAt: null },
    select: {
      firstName: true,
      lastName: true,
      handle: true,
      color: true,
      image: true,
      avatarKey: true,
      workspaces: {
        where: { pending: false, workspace: { suspended: false } },
        orderBy: { workspaceId: "asc" },
        take: 1,
        select: { workspaceId: true },
      },
    },
  });
  if (!user) return null;
  const { workspaces, avatarKey, image, ...person } = user;
  return {
    person: {
      ...person,
      image: (await resolveAvatarUrl(avatarKey)) ?? image ?? undefined,
    },
    workspaceId: workspaces[0]?.workspaceId,
  };
});
export type PublicViewer = Awaited<ReturnType<typeof getPublicViewer>>;
