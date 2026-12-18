"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Button } from "@/components/ui/atoms/Button/Button";
import { CopyField } from "@/components/ui/atoms/CopyField/CopyField";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Input } from "@/components/ui/atoms/Input/Input";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import {
  shareIssueByEmail,
  shareIssueWithMember,
} from "@/features/issues/data/actions";
import { isValidEmail } from "@/lib/utils/parse-emails";
import { fullName } from "@/lib/utils/string";
import type { User } from "@/types";
import styles from "./shareIssueModal.module.scss";

export type ShareIssueView = "people" | "email";

interface Props {
  issueId: string;
  /** Ready-made URL from the server — `null` while sharing is off. */
  shareUrl: string | null;
  /** Workspace-wide, like the assignee field — excluding the current user. */
  members: User[];
  me: { id: string };
  view: ShareIssueView;
  onShareUrlChange: (url: string | null) => void;
  close: () => void;
}

export function ShareIssueModal({
  issueId,
  shareUrl: initial,
  members,
  me,
  view,
  onShareUrlChange,
  close,
}: Props) {
  const t = useTranslations();
  const [isPending, startTransition] = useTransition();
  const [shareUrl, setShareUrl] = useState(initial);
  const [error, setError] = useState("");

  const [memberId, setMemberId] = useState<string | null>(null);
  const [memberMessage, setMemberMessage] = useState("");
  const [memberSent, setMemberSent] = useState(false);

  const [email, setEmail] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [emailSent, setEmailSent] = useState(false);

  const pickableMembers = members.filter((m) => m.id !== me.id);
  const selectedMember = pickableMembers.find((m) => m.id === memberId);
  const title = t(
    view === "people" ? "share.peopleTitle" : "share.byEmailTitle",
  );

  const updateShareUrl = (url: string | null) => {
    setShareUrl(url);
    onShareUrlChange(url);
  };

  const sendToMember = () => {
    if (!memberId || isPending) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await shareIssueWithMember(
          issueId,
          memberId,
          memberMessage,
        );
        if ("error" in result) {
          setError(t("share.recipientNoAccess"));
          return;
        }
        setMemberSent(true);
        setMemberId(null);
        setMemberMessage("");
        window.setTimeout(() => setMemberSent(false), 2000);
      } catch {
        setError(t("share.actionFailed"));
      }
    });
  };

  const sendByEmail = () => {
    if (!email || !shareUrl || isPending) return;
    if (!isValidEmail(email)) {
      setError(t("share.invalidEmail"));
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await shareIssueByEmail(issueId, email, emailMessage);
        if ("error" in result) {
          if (result.error === "public-link-off") {
            updateShareUrl(null);
            setError(t("share.publicLinkOff"));
          } else {
            setError(t("share.invalidEmail"));
          }
          return;
        }
        updateShareUrl(result.url);
        setEmailSent(true);
        setEmail("");
        setEmailMessage("");
        window.setTimeout(() => setEmailSent(false), 2000);
      } catch {
        setError(t("share.actionFailed"));
      }
    });
  };

  return (
    <Modal width={480}>
      <ModalHeader
        leading={
          <Icon icon="lucide:link" width={16} className={styles.headerIcon} />
        }
        title={title}
        onClose={close}
        closeLabel={t("actions.close")}
      />

      <ModalBody className={styles.body}>
        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}

        {view === "email" && shareUrl && (
          <CopyField
            value={shareUrl}
            copyLabel={t("share.copyPublic")}
            copiedLabel={t("toast.copiedLink")}
          />
        )}

        {view === "people" && pickableMembers.length > 0 && (
          <div className={styles.section}>
            <p className={styles.rowText}>{t("share.withMemberDescription")}</p>
            <div className={styles.sectionRow}>
              <InlinePicker
                width={240}
                stop
                trigger={
                  <Button
                    variant="outline"
                    size="md"
                    full
                    type="button"
                    className={styles.memberTrigger}
                  >
                    {selectedMember ? (
                      <>
                        <Avatar avatar={selectedMember} size={18} />
                        {fullName(selectedMember)}
                      </>
                    ) : (
                      t("share.withMemberPlaceholder")
                    )}
                    <Icon icon="lucide:chevron-down" width={14} />
                  </Button>
                }
              >
                {(closePicker) => (
                  <SelectMenu
                    items={pickableMembers.map((user) => ({
                      value: user.id,
                      label: fullName(user),
                      icon: <Avatar avatar={user} size={18} />,
                    }))}
                    value={memberId}
                    onPick={(value) => {
                      setMemberId(value as string);
                      closePicker();
                    }}
                    onClose={closePicker}
                    searchable
                  />
                )}
              </InlinePicker>
              <Button
                variant="elevated"
                size="sm"
                disabled={!memberId || isPending}
                onClick={sendToMember}
              >
                {memberSent
                  ? t("share.withMemberSent")
                  : t("share.withMemberSend")}
              </Button>
            </div>
            <Input
              size="sm"
              value={memberMessage}
              onChange={(e) => setMemberMessage(e.target.value)}
              placeholder={t("share.withMemberMessagePlaceholder")}
            />
          </div>
        )}

        {view === "email" && shareUrl && (
          <div className={styles.section}>
            <div className={styles.sectionRow}>
              <Input
                size="sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t("share.byEmailPlaceholder")}
              />
              <Button
                variant="elevated"
                size="sm"
                disabled={!email || isPending}
                onClick={sendByEmail}
              >
                {emailSent ? t("share.byEmailSent") : t("share.byEmailSend")}
              </Button>
            </div>
            <Input
              size="sm"
              value={emailMessage}
              onChange={(e) => setEmailMessage(e.target.value)}
              placeholder={t("share.withMemberMessagePlaceholder")}
            />
          </div>
        )}
      </ModalBody>

      <ModalFooter>
        <Button variant="primary" onClick={close}>
          {t("actions.close")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
