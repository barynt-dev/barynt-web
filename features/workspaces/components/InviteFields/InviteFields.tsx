"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Label } from "@/components/ui/atoms/Label/Label";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { roleColor } from "@/lib/rbac";
import type { Role } from "@/types";
import styles from "./inviteFields.module.scss";

// The fields both invite dialogs share (`InviteMemberModal`,
// `AddProjectMembersModal`), so the workspace and the project dialog look
// and read the same: the addresses, the role, an error.

interface EmailsProps {
  value: string;
  onChange: (value: string) => void;
  /** Who gets access to what — said before the separator hint. */
  scopeHint: string;
}

/** One or more addresses, separated by commas or line breaks. */
export function InviteEmailsField({ value, onChange, scopeHint }: EmailsProps) {
  const t = useTranslations();
  return (
    <label className={styles.field}>
      <span className={styles.label}>{t("members.emailsLabel")}</span>
      <textarea
        className={styles.emails}
        placeholder={t("members.emailsPlaceholder")}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={3}
        spellCheck={false}
      />
      <span className={styles.hint}>
        {scopeHint} {t("members.emailsHint")}
      </span>
    </label>
  );
}

interface RoleProps {
  roles: Role[];
  value: string;
  onChange: (value: string) => void;
}

/** The role the invited or added people get, in its colour. */
export function InviteRoleField({ roles, value, onChange }: RoleProps) {
  const t = useTranslations();
  const selected = roles.find((r) => r.id === value);
  return (
    <div className={styles.field}>
      <span className={styles.label}>{t("fields.role")}</span>
      <InlinePicker
        trigger={
          <Button
            variant="elevated"
            size="md"
            type="button"
            className={styles.roleTrigger}
          >
            <Label size="sm" filled color={roleColor(selected?.rank ?? 0)}>
              {selected?.name ?? value}
            </Label>
            <Icon icon="lucide:chevron-down" width={14} />
          </Button>
        }
        width={260}
        stop
      >
        {(closePicker) => (
          <SelectMenu
            items={roles.map((r) => ({
              value: r.id,
              label: r.name,
              hint: r.desc || undefined,
            }))}
            value={value}
            onPick={(picked) => {
              onChange(String(picked));
              closePicker();
            }}
            onClose={closePicker}
          />
        )}
      </InlinePicker>
    </div>
  );
}

/** Why the dialog couldn't submit, as a tinted line. */
export function InviteError({ error }: { error: string }) {
  if (!error) return null;
  return (
    <p className={styles.error} role="alert">
      <Icon icon="lucide:circle-alert" width={14} />
      {error}
    </p>
  );
}
