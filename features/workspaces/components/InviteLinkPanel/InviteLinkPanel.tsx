"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Label } from "@/components/ui/atoms/Label/Label";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { revokeInviteLink } from "@/features/workspaces/actions";
import type { ActiveInviteLink } from "@/features/workspaces/types";
import { roleColor } from "@/lib/rbac";
import type { Role } from "@/types";
import styles from "./inviteLinkPanel.module.scss";

type ExpiryChoice = "never" | "7" | "30";

interface Props {
  activeLink: ActiveInviteLink | null;
  assignableRoles: Role[];
  /** The role a new link starts with (`InviteLinkView.defaultRole`). */
  defaultRole: string;
  canManage: boolean;
  /** `createWorkspaceInviteLink`/`createProjectInviteLink`, bound to the
   * respective id — the only difference between the two scopes. */
  create: (
    role: string,
    expiresAt?: Date,
  ) => Promise<
    { ok: true; url: string; expiresAt: Date | null } | { error: string }
  >;
  /** After the link was generated or revoked. Default: refresh the route,
   *  which is where the settings page gets `activeLink` from; a dialog
   *  reloads its own data instead (`InviteLinkStep`). */
  onChanged?: () => void;
  /** Inside a dialog that already says "Invite link" in its header: no
   *  frame and no heading of its own (`InviteLinkStep`). */
  embedded?: boolean;
}

/**
 * The shareable invite link of a scope — one link per role combination
 * active at a time (`createInviteLink` revokes the previous one).
 * Generating a new one silently replaces the existing link; revoking
 * invalidates it without a replacement.
 */
export function InviteLinkPanel({
  activeLink,
  assignableRoles,
  defaultRole,
  canManage,
  create,
  onChanged,
  embedded = false,
}: Props) {
  const t = useTranslations();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  // A new link starts with the plain member role — whoever gets a link
  // that many people see should land with ordinary rights, and anything
  // higher is a deliberate choice. Only if that role isn't assignable here,
  // the lowest one that is.
  const [role, setRole] = useState(
    assignableRoles.find((r) => r.id === defaultRole)?.id ??
      assignableRoles.at(-1)?.id ??
      "",
  );
  const changed = () => (onChanged ? onChanged() : router.refresh());
  const [expiry, setExpiry] = useState<ExpiryChoice>("never");
  const [error, setError] = useState("");

  const selected = assignableRoles.find((r) => r.id === role);

  const generate = () => {
    if (!role || isPending) return;
    setError("");
    const expiresAt =
      expiry === "never"
        ? undefined
        : new Date(Date.now() + Number(expiry) * 24 * 60 * 60 * 1000);

    startTransition(async () => {
      const result = await create(role, expiresAt);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      changed();
    });
  };

  const revoke = () => {
    if (!activeLink || isPending) return;
    startTransition(async () => {
      const result = await revokeInviteLink(activeLink.token);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setError("");
      changed();
    });
  };

  if (!canManage || assignableRoles.length === 0) return null;

  const activeRole = activeLink
    ? assignableRoles.find((r) => r.id === activeLink.roleId)
    : undefined;

  return (
    <section className={embedded ? styles.embedded : styles.panel}>
      {embedded ? (
        <p className={styles.desc}>{t("inviteLink.desc")}</p>
      ) : (
        <div className={styles.head}>
          <h2 className={styles.title}>{t("inviteLink.title")}</h2>
          <p className={styles.desc}>{t("inviteLink.desc")}</p>
        </div>
      )}

      {error && (
        <p className={styles.error} role="alert">
          <Icon icon="lucide:circle-alert" width={14} />
          {error}
        </p>
      )}

      {activeLink ? (
        <div className={styles.active}>
          <div className={styles.activeHead}>
            <Icon icon="lucide:link" width={14} />
            {t("inviteLink.activeTitle")}
          </div>
          <CopyField
            value={activeLink.url}
            copyLabel={t("members.inviteLinkCopy")}
            copiedLabel={t("members.inviteLinkCopied")}
          />
          <div className={styles.activeFoot}>
            <Label size="sm" filled color={roleColor(activeRole?.rank ?? 0)}>
              {activeLink.roleName}
            </Label>
            <span className={styles.expiry}>
              <Icon icon="lucide:calendar-clock" width={13} />
              {activeLink.expiresAt
                ? t("inviteLink.expiresOn", {
                    date: activeLink.expiresAt.toLocaleDateString(),
                  })
                : t("inviteLink.neverExpires")}
            </span>
            <Button
              variant="text"
              size="sm"
              className={styles.revoke}
              disabled={isPending}
              onClick={revoke}
            >
              {t("inviteLink.revoke")}
            </Button>
          </div>
        </div>
      ) : (
        <div className={styles.create}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("fields.role")}</span>
            <InlinePicker
              trigger={
                <Button
                  variant="elevated"
                  size="md"
                  type="button"
                  className={styles.roleTrigger}
                >
                  <Label
                    size="sm"
                    filled
                    color={roleColor(selected?.rank ?? 0)}
                  >
                    {selected?.name ?? role}
                  </Label>
                  <Icon icon="lucide:chevron-down" width={14} />
                </Button>
              }
              width={220}
              stop
            >
              {(close) => (
                <SelectMenu
                  items={assignableRoles.map((r) => ({
                    value: r.id,
                    label: r.name,
                    hint: r.desc,
                  }))}
                  value={role}
                  onPick={(value) => {
                    setRole(String(value));
                    close();
                  }}
                  onClose={close}
                />
              )}
            </InlinePicker>
          </div>

          <div className={styles.field}>
            <span className={styles.fieldLabel}>{t("inviteLink.expires")}</span>
            <InlinePicker
              trigger={
                <Button
                  variant="elevated"
                  size="md"
                  type="button"
                  className={styles.roleTrigger}
                >
                  {expiry === "never"
                    ? t("inviteLink.never")
                    : t("inviteLink.expiresInDays", { count: Number(expiry) })}
                  <Icon icon="lucide:chevron-down" width={14} />
                </Button>
              }
              width={180}
              stop
            >
              {(close) => (
                <SelectMenu
                  items={[
                    { value: "never", label: t("inviteLink.never") },
                    {
                      value: "7",
                      label: t("inviteLink.expiresInDays", { count: 7 }),
                    },
                    {
                      value: "30",
                      label: t("inviteLink.expiresInDays", { count: 30 }),
                    },
                  ]}
                  value={expiry}
                  onPick={(value) => {
                    setExpiry(value as ExpiryChoice);
                    close();
                  }}
                  onClose={close}
                />
              )}
            </InlinePicker>
          </div>

          <Button
            variant={embedded ? "primary" : "elevated"}
            className={styles.generate}
            icon={<Icon icon="lucide:link" width={14} />}
            disabled={!role || isPending}
            onClick={generate}
          >
            {t("inviteLink.generate")}
          </Button>
        </div>
      )}
    </section>
  );
}
