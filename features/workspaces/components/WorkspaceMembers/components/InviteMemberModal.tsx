"use client";

import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import {
  ModalFooter,
  ModalShortcut,
} from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  createWorkspaceInviteLink,
  inviteWorkspaceMembers,
  loadWorkspaceInviteLinkView,
} from "@/features/workspaces/actions";
import {
  InviteEmailsField,
  InviteError,
  InviteRoleField,
} from "@/features/workspaces/components/InviteFields/InviteFields";
import { InviteLinkStep } from "@/features/workspaces/components/InviteLinkStep/InviteLinkStep";
import {
  InviteResults,
  needsInviteLink,
} from "@/features/workspaces/components/InviteResults/InviteResults";
import { parseEmailList } from "@/lib/utils/parse-emails";
import { useSubmitShortcut } from "@/lib/utils/useSubmitShortcut";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import type { Role } from "@/types";
import styles from "./inviteMemberModal.module.scss";

interface Props {
  workspaceId: string;
  /** Roles the current user is allowed to assign — filtered by the server. */
  roles: Role[];
  close: () => void;
  /** A bottom sheet (phone) instead of a dialog. */
  sheet?: boolean;
}

type BulkResult = Awaited<ReturnType<typeof inviteWorkspaceMembers>>;
type BulkRow = Extract<BulkResult, { rows: unknown }>["rows"][number];

/** The dialog's three steps: the form, one result row per address, and the
 *  invite link (reached from a row that can't be invited directly). */
type Step = "form" | "results" | "link";

/**
 * Invite one or more addresses into the workspace.
 *
 * After submitting, each address gets its own row: a known account simply
 * ends up as a member, an unknown address gets an invitation link. That
 * link goes out by mail when SMTP is configured (`mailSent`) — it stays
 * displayed regardless, until it's been copied, rather than vanishing with
 * the dialog, in case mail isn't sent or delivery falters. An invalid or
 * already-taken address doesn't block the remaining rows. An address whose
 * account never confirmed it can't be invited directly (BARY-248); its row
 * opens the invite link step instead.
 */
export function InviteMemberModal({ workspaceId, roles, close, sheet }: Props) {
  const t = useTranslations();
  const bodyRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [emailsText, setEmailsText] = useState("");
  const [role, setRole] = useState(
    roles.find((r) => r.id === "member")?.id ?? roles.at(-1)?.id ?? "",
  );
  const [error, setError] = useState("");
  const [rows, setRows] = useState<BulkRow[] | null>(null);

  const [linkStep, setLinkStep] = useState(false);

  const done = rows !== null;
  const step: Step = linkStep ? "link" : done ? "results" : "form";
  const title = {
    form: t("members.inviteTitle"),
    results: t("members.inviteResultsTitle"),
    link: t("inviteLink.title"),
  }[step];
  const emails = parseEmailList(emailsText);

  const submit = () => {
    if (done) {
      finish();
      return;
    }
    if (emails.length === 0 || !role || isPending) return;
    setError("");

    startTransition(async () => {
      const result = await inviteWorkspaceMembers({
        workspaceId,
        emails,
        role,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setRows(result.rows);
      router.refresh();
    });
  };

  const finish = () => {
    router.refresh();
    close();
  };

  useSubmitShortcut(submit);

  const swipe = useSwipeToClose(finish, bodyRef);

  return (
    <Modal
      width={520}
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      {sheet ? (
        <SheetHeader
          title={title}
          onClose={finish}
          closeLabel={t("actions.close")}
        />
      ) : (
        <ModalHeader
          leading={
            <Icon
              icon={
                step === "link"
                  ? "lucide:link"
                  : done
                    ? "lucide:mail-check"
                    : "lucide:user-plus"
              }
              width={16}
              className={styles.headerIcon}
            />
          }
          title={title}
          onClose={finish}
          closeLabel={t("actions.close")}
        />
      )}

      <ModalBody className={styles.body} ref={bodyRef}>
        {step === "link" ? (
          <InviteLinkStep
            load={loadWorkspaceInviteLinkView.bind(null, workspaceId)}
            create={createWorkspaceInviteLink.bind(null, workspaceId)}
          />
        ) : rows ? (
          <InviteResults rows={rows} />
        ) : (
          <>
            <InviteEmailsField
              value={emailsText}
              onChange={setEmailsText}
              scopeHint={t("members.inviteHint")}
            />
            <InviteRoleField roles={roles} value={role} onChange={setRole} />
            <InviteError error={error} />
          </>
        )}
      </ModalBody>

      <ModalFooter
        hint={
          done ? undefined : (
            <ModalShortcut keys="mod+enter">
              {t("projectMembers.toInvite")}
            </ModalShortcut>
          )
        }
      >
        {done ? (
          <>
            {step === "link" ? (
              <Button variant="ghost" onClick={() => setLinkStep(false)}>
                {t("members.backToResults")}
              </Button>
            ) : (
              needsInviteLink(rows) && (
                <Button variant="text" onClick={() => setLinkStep(true)}>
                  {t("members.sendInviteLink")}
                </Button>
              )
            )}
            <Button variant="primary" onClick={finish}>
              {t("actions.close")}
            </Button>
          </>
        ) : (
          <>
            {!sheet && (
              <Button variant="ghost" onClick={close}>
                {t("actions.cancel")}
              </Button>
            )}
            <Button
              variant="primary"
              disabled={emails.length === 0 || !role || isPending}
              onClick={submit}
            >
              {t("actions.inviteMember")}
            </Button>
          </>
        )}
      </ModalFooter>
    </Modal>
  );
}
