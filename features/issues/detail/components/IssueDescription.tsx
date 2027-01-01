"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  addIssueLinkAttachment,
  deleteIssueAttachment,
} from "@/features/issues/data/actions";
import { IssueRichText } from "@/features/issues/editor/IssueRichText/IssueRichText";
import { uploadIssueAttachment } from "@/features/issues/editor/uploadAttachment";
import type { IssueEditorData, IssuePatch } from "@/features/issues/types";
import { isEmptyDoc } from "@/lib/richtext/doc";
import { issueDraftKey } from "@/lib/richtext/drafts";
import type { PMDoc } from "@/lib/richtext/types";
import { useCardCollapse } from "../../widgets/tiles/useCardCollapse";
import { useComposerSlot, useComposerWriting } from "../composerSlot";
import styles from "../issueDetail.module.scss";

interface IssueDescriptionProps {
  issueId: string;
  description: PMDoc;
  /** For the suggestions behind `@` and `#` in the description text. */
  data: IssueEditorData;
  /** `!issue.access.canEdit` — without `issue.update.any`/`.own`, display only, no editor. */
  readOnly?: boolean;
  onPatch: (patch: IssuePatch) => void | Promise<void>;
  /**
   * Refetches the issue — an attachment upload/delete goes through its own
   * server actions instead of `onPatch`; the panel isn't tied to any server
   * render and needs to learn about the new state this way
   * (`useIssueDetail`).
   */
  onRefresh: () => Promise<void>;
  /** As a card like the sub-issues', under this name. */
  card?: { name: string };
}

/**
 * The description, editable directly inline. Its section header stays
 * visible even without content — otherwise there'd be no place for content
 * to be created in the first place.
 */
export function IssueDescription(props: IssueDescriptionProps) {
  // One editor per issue: switching to the next issue while this one's
  // editor is open must not carry its draft over, where "Save" would write
  // it into the other issue (BARY-317).
  return <IssueDescriptionEditor key={props.issueId} {...props} />;
}

function IssueDescriptionEditor({
  issueId,
  description,
  data,
  readOnly,
  onPatch,
  onRefresh,
  card,
}: IssueDescriptionProps) {
  const t = useTranslations();
  // On a phone/tablet the description is edited in the same fixed spot
  // below the issue as a new comment — the issue keeps scrolling above it.
  const slot = useComposerSlot();
  // While a comment is being written, the text is only read — a tap on it
  // doesn't open a second editor.
  const [isWritingComment] = useComposerWriting();
  // Held here so the card's buttons can open the editor too.
  const [editing, setEditing] = useState(false);
  const fold = useCardCollapse(!isEmptyDoc(description));
  const locked = readOnly || isWritingComment;

  const text = (
    <IssueRichText
      className={styles.description}
      value={description}
      data={data}
      label={t("fields.description")}
      placeholder={t("placeholders.editDescription")}
      saveLabel={t("actions.save")}
      cancelLabel={t("actions.cancel")}
      readOnly={locked}
      editing={editing}
      onEditingChange={setEditing}
      onCommit={(value) => onPatch({ description: value })}
      editTarget={slot}
      draftKey={
        readOnly ? undefined : issueDraftKey.description(data.me.id, issueId)
      }
      onUploadAttachment={
        readOnly
          ? undefined
          : async (file) => {
              const result = await uploadIssueAttachment(issueId, file);
              if ("error" in result) return result;
              const { attachment } = result;
              if (!attachment.url) {
                return { error: t("editor.attachmentUploadFailed") };
              }
              // Not awaited: the node should appear immediately, the
              // attachments section catches up shortly after.
              onRefresh();
              return {
                id: attachment.id,
                url: attachment.url,
                name: attachment.name,
                mimeType: attachment.mimeType,
                size: attachment.size,
              };
            }
      }
      onRemoveAttachment={
        readOnly
          ? undefined
          : async (id) => {
              const result = await deleteIssueAttachment(issueId, id);
              if ("error" in result) throw new Error(result.error);
              onRefresh();
            }
      }
      onAddLinkAttachment={
        readOnly
          ? undefined
          : async ({ url, name, mimeType }) => {
              const result = await addIssueLinkAttachment(issueId, {
                url,
                name,
                mimeType,
              });
              if ("error" in result) return result;
              const { attachment } = result;
              if (!attachment.url) {
                return { error: t("editor.attachmentUploadFailed") };
              }
              // Not awaited: the node should appear immediately, the
              // attachments section catches up shortly after.
              onRefresh();
              return {
                id: attachment.id,
                url: attachment.url,
                name: attachment.name,
                mimeType: attachment.mimeType,
                size: attachment.size,
              };
            }
      }
    />
  );

  if (card) {
    return (
      <section
        className={styles.relationCard}
        data-tone="description"
        {...fold.section}
      >
        <header {...fold.head}>
          <span className={styles.relationCardTile} aria-hidden="true">
            <Icon icon="lucide:align-left" width={20} />
          </span>
          <div>
            <h3>{card.name}</h3>
          </div>
          {!locked && !editing && (
            <button
              type="button"
              className={styles.iconBtn}
              aria-label={t("placeholders.editDescription")}
              title={t("placeholders.editDescription")}
              onClick={() => setEditing(true)}
            >
              <Icon icon="lucide:pencil" width={15} aria-hidden="true" />
            </button>
          )}
          {fold.toggle}
        </header>
        <div className={styles.descriptionPanel}>{text}</div>
      </section>
    );
  }

  return (
    <section className={styles.section}>
      <header className={styles.sectionHead}>
        <Icon icon="lucide:align-left" width={15} aria-hidden="true" />
        <h3 className={styles.sectionTitle}>{t("fields.description")}</h3>
      </header>
      {text}
    </section>
  );
}
