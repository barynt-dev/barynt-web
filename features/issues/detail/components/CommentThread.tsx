"use client";

import { Icon } from "@iconify/react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Badge } from "@/components/ui/atoms/Badge/Badge";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { ReactionBar } from "@/components/ui/atoms/ReactionBar/ReactionBar";
import { ReactionPicker } from "@/components/ui/atoms/ReactionPicker/ReactionPicker";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { UploadedAttachment } from "@/components/ui/layout/RichTextEditor/RichTextEditor";
import {
  IssueRichText,
  useEditorSources,
} from "@/features/issues/editor/IssueRichText/IssueRichText";
import type { IssueEditorData } from "@/features/issues/types";
import type { IssueCommentReplies } from "@/features/issues/widgets/model/issue-widgets";
import { useModal } from "@/lib/context";
import { emptyDoc, isEmptyDoc } from "@/lib/richtext/doc";
import { toPreview } from "@/lib/richtext/text";
import type { PMDoc } from "@/lib/richtext/types";
import { fullName } from "@/lib/utils/string";
import { useLongPress } from "@/lib/utils/useLongPress";
import { useTimeAgo } from "@/lib/utils/useTimeAgo";
import type { Comment, User } from "@/types";
import styles from "../issueDetail.module.scss";
import { CommentActionsSheet } from "./CommentActionsSheet/CommentActionsSheet";

const RichTextEditor = dynamic(
  () =>
    import("@/components/ui/layout/RichTextEditor/RichTextEditor").then(
      (m) => m.RichTextEditor,
    ),
  { ssr: false, loading: () => <div className={styles.composerLoading} /> },
);

/** This many of a thread's replies show at once; earlier ones follow on
 *  request. */
const REPLIES_SHOWN = 2;

interface AttachmentHandlers {
  onUploadAttachment: (
    file: File,
  ) => Promise<UploadedAttachment | { error: string }>;
  onRemoveAttachment: (id: string) => Promise<void>;
  onAddLinkAttachment: (input: {
    url: string;
    name?: string;
    mimeType?: string | null;
  }) => Promise<UploadedAttachment | { error: string }>;
}

/** What every comment of a thread needs, the root and its replies alike. */
export interface CommentSharedProps {
  members: User[];
  me: User;
  data: IssueEditorData;
  /** `comment.update.any` — edit others' comments, not just your own. */
  canUpdateAnyComment: boolean;
  /** `comment.delete.any` — delete others' comments, not just your own. */
  canDeleteAnyComment: boolean;
  /** Briefly highlighted after jumping via "copy link". */
  flashId: string | null;
  attachmentHandlers: AttachmentHandlers;
  /** Phone and tablet: no hover, so fewer and bigger controls, and the
   *  actions in a sheet from below. */
  compact: boolean;
  /** Long comments shown whole instead of cut. */
  fullText: boolean;
  /** The comment being replied to, if any. */
  replyTo: string | null;
  onEdit: (commentId: string, body: PMDoc) => Promise<void>;
  onDelete: (commentId: string) => void;
  onToggleReaction: (commentId: string, emoji: string) => void;
  onCopyLink: (commentId: string) => void;
}

interface CommentThreadProps extends CommentSharedProps {
  comment: Comment;
  /** Every answer below it, however deep, oldest first. */
  replies: Comment[];
  commentsById: Map<string, Comment>;
  /** The comment a `?comment=` link points at. */
  highlightId: string | null;
  /** A phone writes replies in the fixed composer, not inside the thread. */
  dockedReply: boolean;
  /** How many replies show by themselves. */
  repliesMode: IssueCommentReplies;
  setReplyTo: (commentId: string | null) => void;
  onReply: (parentId: string, body: PMDoc) => Promise<void>;
}

/**
 * A comment with its replies on one level: an answer to an answer stands in
 * the same column and quotes what it answers, instead of indenting further.
 */
export function CommentThread({
  comment,
  replies,
  commentsById,
  highlightId,
  dockedReply,
  repliesMode,
  setReplyTo,
  onReply,
  ...shared
}: CommentThreadProps) {
  const t = useTranslations();
  const timeAgo = useTimeAgo();
  const sources = useEditorSources(shared.data);
  const { members, replyTo } = shared;
  // A linked reply has to be in the page for the jump to find it.
  const linked = replies.some((reply) => reply.id === highlightId);
  const [open, setOpen] = useState(linked || repliesMode !== "collapsed");
  const [all, setAll] = useState(linked || repliesMode === "all");
  const [body, setBody] = useState<PMDoc>(emptyDoc);
  const [isSending, setIsSending] = useState(false);

  const authorOf = (id: string) =>
    members.find((member) => member.id === id) ?? null;
  const nameOf = (id: string) => {
    const author = authorOf(id);
    return author ? fullName(author) : "—";
  };

  const ids = [comment.id, ...replies.map((reply) => reply.id)];
  const replyingHere = replyTo !== null && ids.includes(replyTo);
  const writingHere = replyingHere && !dockedReply;
  const expanded = open || writingHere;
  const shown = all ? replies : replies.slice(-REPLIES_SHOWN);
  const earlier = replies.length - shown.length;
  const last = replies.at(-1);

  const startReply = (id: string) => {
    setOpen(true);
    setReplyTo(id);
  };

  const submit = async () => {
    if (!replyTo || isEmptyDoc(body) || isSending) return;
    setIsSending(true);
    try {
      await onReply(replyTo, body);
      setBody(emptyDoc());
      setReplyTo(null);
    } finally {
      setIsSending(false);
    }
  };

  const target = writingHere ? commentsById.get(replyTo) : undefined;

  return (
    <li className={styles.thread}>
      <CommentItem {...shared} comment={comment} onStartReply={startReply} />

      {replies.length > 0 && !expanded && (
        <button
          type="button"
          className={styles.threadSummary}
          aria-expanded="false"
          onClick={() => setOpen(true)}
        >
          <span className={styles.threadPeople} aria-hidden="true">
            {[...new Set(replies.map((reply) => reply.author))]
              .slice(0, 3)
              .map((id) => (
                <Avatar key={id} avatar={authorOf(id)} size={20} placeholder />
              ))}
          </span>
          <b>{t("comments.replyCount", { count: replies.length })}</b>
          {last && (
            <span suppressHydrationWarning>
              {t("comments.lastReply", { time: timeAgo(last.time) })}
            </span>
          )}
        </button>
      )}

      {expanded && (replies.length > 0 || writingHere) && (
        <div className={styles.threadReplies}>
          {earlier > 0 && (
            <Button
              variant="text"
              size="sm"
              type="button"
              className={styles.threadLink}
              onClick={() => setAll(true)}
            >
              {t("comments.earlierReplies", { count: earlier })}
            </Button>
          )}

          <ol>
            {shown.map((reply, index) => {
              // Answering the root needs no quote: the thread is the quote.
              const parent =
                reply.parentId && reply.parentId !== comment.id
                  ? commentsById.get(reply.parentId)
                  : undefined;
              // Right above, the name says it; further away, a quote does.
              const above = !!parent && shown[index - 1]?.id === parent.id;
              const quoted = parent && (
                <ReplyQuote
                  parent={parent}
                  members={members}
                  short={above}
                  // The quoted one may wait behind "earlier replies".
                  onBeforeJump={() => setAll(true)}
                />
              );
              return (
                <li key={reply.id}>
                  <CommentItem
                    {...shared}
                    comment={reply}
                    small
                    onStartReply={startReply}
                    toMe={answersMe(
                      reply,
                      commentsById.get(reply.parentId ?? ""),
                      shared.me,
                    )}
                    replyingTo={above && quoted}
                    quote={!above && quoted}
                  />
                </li>
              );
            })}
          </ol>

          {writingHere ? (
            // Full screen takes the buttons along (`richTextEditor.module.scss`).
            <div
              className={styles.reply}
              style={quoteColor(authorOf(target?.author ?? ""))}
              data-editor-frame
            >
              {target && (
                <p className={styles.replyTarget}>
                  <Icon icon="lucide:reply" width={13} aria-hidden="true" />
                  <span>
                    {t("comments.replyingToTarget", {
                      name: nameOf(target.author),
                    })}{" "}
                    · {toPreview(target.body)}
                  </span>
                </p>
              )}
              <RichTextEditor
                value={body}
                onChange={setBody}
                onSubmit={submit}
                label={t("comments.replyPlaceholder")}
                placeholder={t("comments.replyPlaceholder")}
                autoFocus
                members={sources.members}
                issues={sources.issues}
                {...shared.attachmentHandlers}
              />
              <div className={styles.composerFoot}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setReplyTo(null)}
                >
                  {t("actions.cancel")}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={isEmptyDoc(body) || isSending}
                  onClick={submit}
                >
                  {t("comments.reply")}
                </Button>
              </div>
            </div>
          ) : null}

          {replies.length > 0 && !writingHere && (
            <Button
              variant="text"
              size="sm"
              type="button"
              className={styles.threadLink}
              data-quiet
              aria-expanded="true"
              onClick={() => {
                setOpen(false);
                setAll(false);
              }}
            >
              {t("comments.hideReplies", { count: replies.length })}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

/** One comment: who and when with its actions in a line, then what was said,
 *  then its reactions. */
export function CommentItem({
  comment,
  quote,
  replyingTo,
  toMe = false,
  small = false,
  replyInMenu = false,
  members,
  me,
  data,
  canUpdateAnyComment,
  canDeleteAnyComment,
  flashId,
  attachmentHandlers,
  compact,
  fullText,
  replyTo,
  onStartReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onCopyLink,
}: CommentSharedProps & {
  comment: Comment;
  /** What a reply to a reply answers. */
  quote?: React.ReactNode;
  /** The same in short, beside the name: the answered one is right above. */
  replyingTo?: React.ReactNode;
  /** Someone else answering the person reading. */
  toMe?: boolean;
  /** A reply: a smaller face. */
  small?: boolean;
  /** Replying lives in the sheet only, not in a line of its own on a phone
   *  (the timeline, where every entry would carry one). */
  replyInMenu?: boolean;
  onStartReply: (commentId: string) => void;
}) {
  const t = useTranslations();
  const timeAgo = useTimeAgo();
  const [isEditing, setIsEditing] = useState(false);
  const { openModal } = useModal();

  const author = members.find((m) => m.id === comment.author) ?? null;
  const isOwn = comment.author === me.id;
  const canEdit = isOwn || canUpdateAnyComment;
  const canDelete = isOwn || canDeleteAnyComment;
  const hasReactions = comment.reactions.length > 0;
  const name = author ? fullName(author) : "—";

  const openReactions = () =>
    openModal(
      ({ close }) => (
        <Modal variant="sheet">
          <SheetHeader
            title={t("comments.addReaction")}
            onClose={close}
            closeLabel={t("actions.close")}
          />
          <ModalBody>
            <ReactionPicker
              searchPlaceholder={t("comments.reactionSearchPlaceholder")}
              onPick={(emoji) => {
                close();
                onToggleReaction(comment.id, emoji);
              }}
            />
          </ModalBody>
        </Modal>
      ),
      { placement: "bottom", label: t("comments.addReaction") },
    );

  const openSheet = () =>
    openModal(
      ({ close }) => (
        <CommentActionsSheet
          author={name}
          preview={toPreview(comment.body)}
          canEdit={canEdit}
          canDelete={canDelete}
          mine={comment.reactions
            .filter((r) => r.reactedByMe)
            .map((r) => r.emoji)}
          onReact={(emoji) => onToggleReaction(comment.id, emoji)}
          onMoreReactions={openReactions}
          onReply={() => onStartReply(comment.id)}
          onEdit={() => setIsEditing(true)}
          onCopyLink={() => onCopyLink(comment.id)}
          onDelete={() => onDelete(comment.id)}
          close={close}
        />
      ),
      { placement: "bottom", label: t("actions.moreActions") },
    );
  // A finger held on a comment opens its actions, as in a messenger.
  const { isPressing: _, ...longPress } = useLongPress(openSheet);

  const reactions = (
    <ReactionBar
      reactions={comment.reactions}
      onToggle={(emoji) => onToggleReaction(comment.id, emoji)}
      addLabel={t("comments.addReaction")}
      searchPlaceholder={t("comments.reactionSearchPlaceholder")}
    />
  );

  // A phone gives a reply no line of its own below: replying lives in the
  // sheet, adding a reaction up beside it.
  const footed = hasReactions || (compact && !small && !replyInMenu);

  const items = [
    ...(canEdit
      ? [{ value: "edit", label: t("actions.edit"), icon: "lucide:pencil" }]
      : []),
    { value: "copy", label: t("actions.copyLink"), icon: "lucide:link" },
    ...(canDelete
      ? [
          {
            value: "delete",
            label: t("actions.delete"),
            icon: "lucide:trash-2",
          },
        ]
      : []),
  ].map(({ value, label, icon }) => ({
    value,
    label,
    icon: <Icon icon={icon} width={15} />,
  }));

  const more = (
    <Button
      variant="ghost"
      size="sm"
      type="button"
      aria-label={t("actions.moreActions")}
      title={t("actions.moreActions")}
      onClick={compact ? openSheet : undefined}
      icon={<Icon icon="lucide:more-horizontal" width={16} />}
    />
  );

  return (
    <article
      id={`comment-${comment.id}`}
      className={styles.comment}
      data-small={small || undefined}
      {...(compact ? longPress : {})}
      data-flash={flashId === comment.id ? "" : undefined}
      data-replying={replyTo === comment.id || undefined}
      data-to-me={toMe || undefined}
    >
      <span className={styles.commentFace}>
        <Avatar avatar={author} size={small ? 22 : 28} placeholder />
      </span>

      <header className={styles.commentMeta}>
        <span className={styles.commentAuthor}>{name}</span>
        <span className={styles.commentTime} suppressHydrationWarning>
          {timeAgo(comment.time)}
        </span>
        {toMe && (
          <span className={styles.commentToMe}>{t("comments.replyToYou")}</span>
        )}
        {replyingTo}
        {comment.updated && (
          <span className={styles.commentEdited}>{t("comments.edited")}</span>
        )}
        {comment.source !== "APP" && (
          <Badge
            className={styles.sourceBadge}
            title={t("fields.createdVia", { source: comment.source })}
          >
            {comment.source}
          </Badge>
        )}

        <div className={styles.commentActionButtons}>
          {/* A phone reacts from the sheet. */}
          {!footed && !compact && reactions}
          {!compact && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              aria-label={t("comments.reply")}
              title={t("comments.reply")}
              onClick={() => onStartReply(comment.id)}
              icon={<Icon icon="lucide:reply" width={14} />}
            />
          )}
          {compact ? (
            more
          ) : (
            <InlinePicker width={200} align="end" stop trigger={more}>
              {(close) => (
                <SelectMenu
                  items={items}
                  value={null}
                  onPick={(value) => {
                    close();
                    if (value === "edit") setIsEditing(true);
                    else if (value === "copy") onCopyLink(comment.id);
                    else if (value === "delete") onDelete(comment.id);
                  }}
                  onClose={close}
                />
              )}
            </InlinePicker>
          )}
        </div>
      </header>

      <div className={styles.commentBody}>
        {quote}
        <Clamp enabled={!fullText && !isEditing}>
          <IssueRichText
            className={styles.commentText}
            value={comment.body}
            data={data}
            label={t("fields.description")}
            saveLabel={t("actions.save")}
            cancelLabel={t("actions.cancel")}
            editing={isEditing}
            onEditingChange={setIsEditing}
            onCommit={(value) => onEdit(comment.id, value)}
            {...attachmentHandlers}
          />
        </Clamp>

        {footed && (
          <div className={styles.commentFoot}>
            {reactions}
            {compact && !small && !replyInMenu && (
              <Button
                variant="text"
                size="sm"
                type="button"
                className={styles.threadLink}
                data-quiet
                onClick={() => onStartReply(comment.id)}
              >
                {t("comments.reply")}
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/** Cuts a long comment after a few lines, with "Read more" under it. */
function Clamp({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  const clamped = enabled && !open;

  // Whether it is cut at all is only known once it is laid out — and it
  // changes with the width.
  useEffect(() => {
    const el = ref.current;
    if (!el || !clamped) {
      setOver(false);
      return;
    }
    const check = () => setOver(el.scrollHeight > el.clientHeight + 2);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [clamped]);

  return (
    <>
      <div
        ref={ref}
        className={styles.commentClamp}
        data-clamped={clamped || undefined}
        data-over={(clamped && over) || undefined}
      >
        {children}
      </div>
      {clamped && over && (
        <Button
          variant="text"
          size="sm"
          type="button"
          className={styles.threadLink}
          onClick={() => setOpen(true)}
        >
          {t("comments.readMore")}
        </Button>
      )}
    </>
  );
}

/**
 * What a reply answers: a small card with who wrote it and how it began —
 * the author's colour on its edge. A click jumps to it and highlights it
 * briefly. Without `parent` it was deleted.
 */
export function ReplyQuote({
  parent,
  members,
  short = false,
  label,
  onBeforeJump,
}: {
  parent: Comment | undefined;
  members: User[];
  /** Only the arrow and the name. */
  short?: boolean;
  /** A line above the name, such as "Reply to …" in the timeline. */
  label?: string;
  /** Makes the quoted comment visible first, if it is folded away. */
  onBeforeJump?: () => void;
}) {
  const t = useTranslations();
  if (!parent)
    return (
      <span className={styles.replyQuote} data-gone>
        <Icon icon="lucide:reply" width={13} aria-hidden="true" />
        <span className={styles.replyQuoteText}>
          {t("comments.replyToDeleted")}
        </span>
      </span>
    );
  const author = members.find((m) => m.id === parent.author) ?? null;
  const name = author ? fullName(author) : "—";
  const jump = (event: React.MouseEvent) => {
    event.preventDefault();
    onBeforeJump?.();
    // After the folded replies, if any, have opened.
    requestAnimationFrame(() => {
      const target = document.getElementById(`comment-${parent.id}`);
      if (!target) return;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.setAttribute("data-flash", "");
      setTimeout(() => target.removeAttribute("data-flash"), 1600);
    });
  };
  // Pointing at the quote shows which comment it means.
  const light = (on: boolean) => {
    const target = document.getElementById(`comment-${parent.id}`);
    if (!target) return;
    target.style.setProperty("--quote-color", author?.color ?? "");
    target.toggleAttribute("data-lit", on);
  };
  return (
    <a
      href={`#comment-${parent.id}`}
      className={short ? styles.replyShort : styles.replyQuote}
      style={quoteColor(author)}
      aria-label={t("comments.jumpToReply", { name })}
      onClick={jump}
      onPointerEnter={() => light(true)}
      onPointerLeave={() => light(false)}
      onFocus={() => light(true)}
      onBlur={() => light(false)}
    >
      <Icon icon="lucide:reply" width={13} aria-hidden="true" />
      {short ? (
        <span className={styles.replyQuoteText}>{name}</span>
      ) : (
        <>
          <Avatar avatar={author} size={16} placeholder />
          <span className={styles.replyQuoteText}>
            {label && <span className={styles.replyQuoteLabel}>{label}</span>}
            <b>{name}</b> {toPreview(parent.body)}
          </span>
        </>
      )}
    </a>
  );
}

/** The quoted person's colour, for whatever stands for the answer. */
export function quoteColor(author: User | null | undefined) {
  return author?.color
    ? ({ "--quote-color": author.color } as React.CSSProperties)
    : undefined;
}

/** Whether someone else answered the person reading. */
export function answersMe(
  reply: Comment,
  parent: Comment | undefined,
  me: User,
) {
  return parent?.author === me.id && reply.author !== me.id;
}
