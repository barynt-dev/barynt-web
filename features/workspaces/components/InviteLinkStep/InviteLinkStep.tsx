"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { InviteLinkPanel } from "@/features/workspaces/components/InviteLinkPanel/InviteLinkPanel";
import type { InviteLinkView } from "@/features/workspaces/types";
import styles from "./inviteLinkStep.module.scss";

interface Props {
  /** `loadWorkspaceInviteLinkView`/`loadProjectInviteLinkView`, bound. */
  load: () => Promise<InviteLinkView | null>;
  /** `createWorkspaceInviteLink`/`createProjectInviteLink`, bound. */
  create: InviteLinkPanelCreate;
}

type InviteLinkPanelCreate = Parameters<typeof InviteLinkPanel>[0]["create"];

/**
 * The invite link panel inside an invite dialog — reached from a result
 * row that couldn't be invited directly (BARY-248), so the link can be
 * shared without leaving for the settings. Loads its data when opened and
 * again after the link changes (the settings page refreshes the route for
 * that; a dialog's own state wouldn't see it).
 */
export function InviteLinkStep({ load, create }: Props) {
  const t = useTranslations();
  const [view, setView] = useState<InviteLinkView | null | undefined>();

  const reload = () => {
    load().then(setView, () => setView(null));
  };

  // Only once on open: the data lives on the server and the dialog has no
  // other way to get it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: on open only
  useEffect(reload, []);

  if (view === undefined)
    return <p className={styles.note}>{t("members.inviteLinkLoading")}</p>;
  if (view === null)
    return <p className={styles.note}>{t("members.inviteLinkUnavailable")}</p>;

  return (
    <InviteLinkPanel {...view} create={create} onChanged={reload} embedded />
  );
}
