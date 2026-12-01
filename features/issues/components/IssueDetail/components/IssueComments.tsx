"use client";

import { Icon } from "@iconify/react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { Badge } from "@/components/ui/atoms/Badge/Badge";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { ModalShortcut } from "@/components/ui/layout/Modal/components/ModalFooter";
import { CommandsButton } from "@/components/ui/layout/RichTextEditor/components/CommandsButton";
import type {
  RichTextEditorHandle,
  UploadedAttachment,
} from "@/components/ui/layout/RichTextEditor/RichTextEditor";
import { Tab, Tabs } from "@/components/ui/layout/Tabs/Tabs";
import { updateBehavior } from "@/features/account/actions";
import type { CommentOrder } from "@/features/account/preferences";
import { ActivityFeed } from "@/features/audit/components/ActivityFeed/ActivityFeed";
import {
  addComment,
  addIssueLinkAttachment,
  deleteComment,
  deleteIssueAttachment,
  toggleCommentReaction,
  updateComment,
} from "@/features/issues/actions";
import { useEditorSources } from "@/features/issues/components/IssueRichText/IssueRichText";
import { FIELD_ICONS, issueFieldIcon } from "@/features/issues/field-icons";
import {
  DISCUSSION_FIELDS,
  type DiscussionField,
  type IssueLayoutTab,
  issueLayoutTabField,
  issueLayoutTabMessage,
} from "@/features/issues/issue-layout";
import { issuePath } from "@/features/issues/issue-links";
import type {
  IssueCommentReplies,
  IssueCommentView,
} from "@/features/issues/issue-widgets";
import type { IssueEditorData } from "@/features/issues/types";
import { uploadIssueAttachment } from "@/features/issues/uploadAttachment";
import type { AuditEntry } from "@/lib/audit/actions";
import { useHasOpenModal } from "@/lib/context";
import { usePreferences } from "@/lib/preferences/PreferencesContext";
import { markLocalMutation } from "@/lib/realtime/localMutation";
import { emptyDoc, isEmptyDoc } from "@/lib/richtext/doc";
import { toPreview } from "@/lib/richtext/text";
import type { PMDoc } from "@/lib/richtext/types";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { fullName } from "@/lib/utils/string";
import { COMPACT_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import type { Comment, User } from "@/types";
import {
  InComposerSlot,
  useComposerSlot,
  useComposerWriting,
} from "../composerSlot";
import styles from "../issueDetail.module.scss";
import { CommentThread } from "./CommentThread";
import { LayoutNameInput } from "./LayoutNameInput";

/**
 * The comment history along with the input field.
 *
 * The field is the same editor as for the description — this is exactly
 * where it pays off: a mention belongs in a comment more often than in the
 * description. Just as there, it's loaded only on demand.
 */

const RichTextEditor = dynamic(
  () =>
    import("@/components/ui/layout/RichTextEditor/RichTextEditor").then(
      (m) => m.RichTextEditor,
    ),
  { ssr: false, loading: () => <div className={styles.composerLoading} /> },
);

/** This many top-level threads (with all their replies) are shown right
 *  away — the rest only follows via "Load more comments", in equal-sized
 *  batches. */
const COMMENTS_PAGE_SIZE = 5;

/** Within this, one person's comments in a row count as one in the dense
 *  view. */
const GROUP_GAP = 10 * 60_000;

/** Up to this many changes in a row show at once in the timeline. */
const EVENTS_SHOWN = 3;

const TIMELINE_FILTERS = ["all", "comments", "changes"] as const;
type TimelineFilter = (typeof TIMELINE_FILTERS)[number];

interface IssueCommentFieldProps {
  issueId: string;
  active: boolean;
  showHeading?: boolean;
  /** As a card like the sub-issues', under this name. */
  card?: { name: string };
  /** Threads, the dense list, or one timeline with the issue's changes. */
  view?: Exclude<IssueCommentView, "card">;
  /** How many of a thread's replies show by themselves. */
  repliesMode?: IssueCommentReplies;
  /** Long comments whole instead of cut. */
  fullText?: boolean;
  /** The issue's changes, for the timeline. */
  activity?: AuditEntry[];
  /** For the copyable link to a single comment. */
  workspaceId: string;
  identifier: string;
  comments: Comment[];
  members: User[];
  me: User;
  /** For the suggestions behind `@` and `#`. */
  data: IssueEditorData;
  /** `issue.access.canUpdateAnyComment`/`canDeleteAnyComment`. */
  canUpdateAnyComment: boolean;
  canDeleteAnyComment: boolean;
  /** Submits the comment; only after that does the field clear. */
  onSubmit: (body: PMDoc) => Promise<void>;
  /**
   * Refetches the issue — replies, edits, deletes, reactions, and
   * attachments in the comment field go through their own server actions
   * instead of `onSubmit` (that stays reserved for the top-level composer)
   * and report back through this — the panel isn't tied to any server
   * render.
   */
  onRefresh: () => Promise<void>;
}

/** Builds the same three handlers `RichTextEditor` expects out of the
 *  `issueId`-scoped actions — once for the top-level composer, once per
 *  reply and edit editor, without writing the block out three times. */
function makeAttachmentHandlers(
  issueId: string,
  onRefresh: () => Promise<void>,
  uploadFailedLabel: string,
) {
  return {
    onUploadAttachment: async (
      file: File,
    ): Promise<UploadedAttachment | { error: string }> => {
      // After the await — see the comment in useBoardDnd.ts's onDrop for
      // why: the server timestamps its own record on receipt, always later
      // than anything marked before the request is even sent.
      const result = await uploadIssueAttachment(issueId, file);
      markLocalMutation();
      if ("error" in result) return result;
      const { attachment } = result;
      if (!attachment.url) return { error: uploadFailedLabel };
      // Not awaited: the node should appear in the comment field
      // immediately, the attachments section catches up shortly after.
      onRefresh();
      return {
        id: attachment.id,
        url: attachment.url,
        name: attachment.name,
        mimeType: attachment.mimeType,
        size: attachment.size,
      };
    },
    onRemoveAttachment: async (id: string) => {
      const result = await deleteIssueAttachment(issueId, id);
      markLocalMutation();
      if ("error" in result) throw new Error(result.error);
      onRefresh();
    },
    onAddLinkAttachment: async (input: {
      url: string;
      name?: string;
      mimeType?: string | null;
    }): Promise<UploadedAttachment | { error: string }> => {
      const result = await addIssueLinkAttachment(issueId, input);
      markLocalMutation();
      if ("error" in result) return result;
      const { attachment } = result;
      if (!attachment.url) return { error: uploadFailedLabel };
      onRefresh();
      return {
        id: attachment.id,
        url: attachment.url,
        name: attachment.name,
        mimeType: attachment.mimeType,
        size: attachment.size,
      };
    },
  };
}

export function IssueCommentField({
  issueId,
  active,
  showHeading = false,
  card,
  view = "threads",
  repliesMode = "last",
  fullText = false,
  activity = [],
  workspaceId,
  identifier,
  comments,
  members,
  me,
  data,
  canUpdateAnyComment,
  canDeleteAnyComment,
  onSubmit,
  onRefresh,
}: IssueCommentFieldProps) {
  const t = useTranslations();
  const sources = useEditorSources(data);
  const searchParams = useSearchParams();
  const [body, setBody] = useState<PMDoc>(emptyDoc);
  const [isSending, setIsSending] = useState(false);
  // Increments on every submitted comment and remounts the editor via this.
  // Without it, ProseMirror would keep its old content — `value` is only
  // its initial value as far as it's concerned.
  const [round, setRound] = useState(0);
  const hasOpenModal = useHasOpenModal();
  const editorHandle = useRef<RichTextEditorHandle>(null);
  // Phone and tablet: the composer rests as one line, like a messenger's;
  // tapping the line opens the editor in place, at a capped height — the
  // issue above stays in view and keeps scrolling (`.composerSlot`).
  const isCompact = useMediaQuery(COMPACT_QUERY);
  const [isWriting, setIsWriting] = useComposerWriting();
  // On a desktop it rests as one line too. Its own state: the shared one
  // also locks the description, which only a phone's single spot needs.
  const [isComposing, setIsComposing] = useState(false);
  const isOpen = isCompact ? isWriting : isComposing;
  const isFolded = !isOpen;
  const startWriting = () =>
    isCompact ? setIsWriting(true) : setIsComposing(true);
  const stopWriting = () =>
    isCompact ? setIsWriting(false) : setIsComposing(false);
  // A phone answers from the fixed composer below, not inside the thread.
  const dockedReply = !!useComposerSlot();
  const [replyTo, setReplyToState] = useState<string | null>(null);
  // "m" ("comment" — Linear's own binding): open the composer, or focus it.
  useShortcut(
    "m",
    () => (isOpen ? editorHandle.current?.focus() : startWriting()),
    { enabled: active && !hasOpenModal },
  );
  const [flashId, setFlashId] = useState<string | null>(null);
  // Tracks which comment has already been scrolled to — `comments` changes
  // after every `onRefresh()` (new reference); without this flag, every
  // follow-up action (e.g. a reaction) would trigger another jump.
  const scrolledTo = useRef<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(COMMENTS_PAGE_SIZE);
  const dense = view === "compact";
  const timeline = view === "timeline";
  const [filter, setFilter] = useState<TimelineFilter>("all");
  // The order is the person's own; a click here changes it for good, and
  // shows it at once.
  const preferences = usePreferences();
  const [ownOrder, setOwnOrder] = useState<CommentOrder | null>(null);
  const newest = (ownOrder ?? preferences.commentOrder) === "newest";
  const toggleOrder = () => {
    const next: CommentOrder = newest ? "oldest" : "newest";
    setOwnOrder(next);
    // Shown at once either way; saving is for the next visit.
    updateBehavior({ commentOrder: next }).catch(() => {});
  };

  const isEmpty = isEmptyDoc(body);
  const attachmentHandlers = makeAttachmentHandlers(
    issueId,
    onRefresh,
    t("editor.attachmentUploadFailed"),
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Comment[]>();
    for (const c of comments) {
      const list = map.get(c.parentId) ?? [];
      list.push(c);
      map.set(c.parentId, list);
    }
    return map;
  }, [comments]);
  // Resolves the actual parent comment beyond MAX_INDENT_DEPTH ("Reply to
  // because whole branches end up as siblings next to each other.
  const commentsById = useMemo(
    () => new Map(comments.map((c) => [c.id, c])),
    [comments],
  );
  const topLevel = childrenByParent.get(null) ?? [];
  /** Every answer below a comment, however deep, oldest first. */
  const repliesOf = (id: string) => {
    const found: Comment[] = [];
    const queue = [...(childrenByParent.get(id) ?? [])];
    for (const reply of queue) {
      found.push(reply);
      queue.push(...(childrenByParent.get(reply.id) ?? []));
    }
    return found.sort((a, b) => a.time - b.time);
  };
  // The newest threads show first, whichever way round they are listed: the
  // older ones wait behind "show older".
  const byNewest = [...topLevel].sort((a, b) => b.time - a.time);
  const shownThreads = byNewest.slice(0, visibleCount);
  const remainingCount = topLevel.length - shownThreads.length;
  const listed = newest ? shownThreads : [...shownThreads].reverse();

  const highlightId = searchParams.get("comment");
  // A linked comment can be outside the first page (or a reply within one
  // of those later threads) — before scrolling, first reveal enough
  // top-level threads that its branch is included.
  useEffect(() => {
    if (!highlightId) return;
    let node = commentsById.get(highlightId);
    while (node?.parentId) {
      const parent = commentsById.get(node.parentId);
      if (!parent) break;
      node = parent;
    }
    if (!node) return;
    const index = byNewest.findIndex((c) => c.id === node.id);
    if (index >= 0 && index + 1 > visibleCount) setVisibleCount(index + 1);
  }, [highlightId, commentsById, byNewest, visibleCount]);

  useEffect(() => {
    // `comments` doesn't appear in the effect body, but it still triggers a
    // re-attempt: the target might be missing on the first pass, when
    // `onRefresh()` after a reply/edit brings a new list that now includes
    // it. Same for `visibleCount` — the anchor only appears after the
    // effect above has revealed it.
    void comments;
    void visibleCount;
    if (!active || !highlightId || scrolledTo.current === highlightId) return;
    const el = document.getElementById(`comment-${highlightId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    scrolledTo.current = highlightId;
    setFlashId(highlightId);
    const timeout = setTimeout(() => setFlashId(null), 2000);
    return () => clearTimeout(timeout);
  }, [active, highlightId, comments, visibleCount]);

  // Gone with its comment, a reply has nothing left to answer.
  const target = replyTo ? commentsById.get(replyTo) : undefined;
  const dockedTarget = dockedReply ? target : undefined;
  const answered = members.find((m) => m.id === dockedTarget?.author);
  const setReplyTo = (id: string | null) => {
    setReplyToState(id);
    if (!dockedReply) return;
    if (id) startWriting();
    else stopWriting();
  };

  const submit = async () => {
    if (isEmpty || isSending) return;
    setIsSending(true);
    try {
      if (dockedTarget) await replyToComment(dockedTarget.id, body);
      else await onSubmit(body);
      setBody(emptyDoc());
      setRound((r) => r + 1);
      setReplyToState(null);
      stopWriting();
    } finally {
      setIsSending(false);
    }
  };

  const editComment = async (commentId: string, value: PMDoc) => {
    // After the await — see the comment in useBoardDnd.ts's onDrop for why:
    // the server timestamps its own record on receipt, always later than
    // anything marked before the request is even sent.
    await updateComment(commentId, value);
    markLocalMutation();
    await onRefresh();
  };

  const removeComment = (commentId: string) => {
    // No confirmation dialog — the same convention as "delete task"
    // (`IssueDetailActions.tsx`): immediate, no detour.
    deleteComment(commentId).then(() => {
      markLocalMutation();
      onRefresh();
    });
  };

  const replyToComment = async (parentId: string, value: PMDoc) => {
    await addComment(issueId, value, me.id, parentId);
    markLocalMutation();
    await onRefresh();
  };

  const toggleReaction = (commentId: string, emoji: string) => {
    toggleCommentReaction(commentId, emoji).then(() => {
      markLocalMutation();
      onRefresh();
    });
  };

  const copyLink = (commentId: string) => {
    const url = `${window.location.origin}${issuePath(workspaceId, identifier)}?comment=${commentId}`;
    navigator.clipboard.writeText(url).catch(() => {
      // Without permission, or over an insecure connection, there is no
      // clipboard — nothing happens in that case.
    });
  };

  // The timeline: threads and the issue's changes by time, changes that
  // follow each other in one block.
  type Item =
    | { kind: "thread"; comment: Comment; time: number }
    | { kind: "events"; entries: AuditEntry[]; time: number };
  const items: Item[] = [];
  const threads = timeline
    ? filter === "changes"
      ? []
      : [...topLevel].sort((a, b) => a.time - b.time)
    : listed;
  if (timeline) {
    const merged = [
      ...threads.map((comment) => ({
        kind: "thread" as const,
        comment,
        time: comment.time,
      })),
      // The comments stand there themselves: their log lines would only
      // repeat them.
      ...(filter === "comments" ? [] : activity)
        .filter((entry) => !entry.action.startsWith("issue.comment."))
        .map((entry) => ({
          kind: "entry" as const,
          entry,
          time: new Date(entry.createdAt).getTime(),
        })),
    ].sort((a, b) => a.time - b.time);
    for (const next of merged) {
      const last = items.at(-1);
      if (next.kind === "thread") items.push(next);
      else if (last?.kind === "events") last.entries.push(next.entry);
      else
        items.push({ kind: "events", entries: [next.entry], time: next.time });
    }
    if (newest) {
      items.reverse();
      for (const item of items)
        if (item.kind === "events") item.entries.reverse();
    }
  } else {
    for (const comment of threads)
      items.push({ kind: "thread", comment, time: comment.time });
  }

  // The dense view names a person once while they write several in a row.
  const continues = (index: number) => {
    const item = items[index];
    // The one just above, whichever way round: the name heads the group.
    const before = items[index - 1];
    return (
      dense &&
      item?.kind === "thread" &&
      before?.kind === "thread" &&
      before.comment.author === item.comment.author &&
      Math.abs(before.comment.time - item.comment.time) < GROUP_GAP &&
      repliesOf(before.comment.id).length === 0
    );
  };

  const nothing = timeline ? items.length === 0 : comments.length === 0;

  const older = !timeline && remainingCount > 0 && (
    <Button
      type="button"
      variant="outline"
      size="sm"
      full
      className={styles.loadMoreComments}
      data-top={!newest || undefined}
      onClick={() =>
        setVisibleCount((v) =>
          Math.min(v + COMMENTS_PAGE_SIZE, topLevel.length),
        )
      }
    >
      {t("comments.olderComments", {
        count: Math.min(COMMENTS_PAGE_SIZE, remainingCount),
      })}
    </Button>
  );

  const toolbar = (timeline || comments.length > 1) && (
    <div className={styles.commentToolbar}>
      {timeline && (
        <div className={styles.commentFilter}>
          {TIMELINE_FILTERS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => setFilter(option)}
            >
              {t(`comments.filter_${option}`)}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className={styles.commentOrder}
        title={t("behavior.commentOrder")}
        onClick={toggleOrder}
      >
        <Icon icon="lucide:arrow-down-up" width={14} aria-hidden="true" />
        {t(`behavior.commentOrder_${newest ? "newest" : "oldest"}`)}
      </button>
    </div>
  );

  const list = nothing ? (
    <p className={styles.commentsEmpty}>
      {t(timeline ? "comments.emptyTimeline" : "comments.empty")}
    </p>
  ) : (
    <>
      {!newest && older}
      <ol className={styles.commentList} data-view={view}>
        {items.map((item, index) =>
          item.kind === "events" ? (
            <li
              key={`events-${item.entries[0].id}`}
              className={styles.timelineEvents}
            >
              <EventBlock entries={item.entries} workspaceId={workspaceId} />
            </li>
          ) : (
            <CommentThread
              key={item.comment.id}
              comment={item.comment}
              replies={repliesOf(item.comment.id)}
              commentsById={commentsById}
              highlightId={highlightId}
              compact={isCompact}
              dense={dense}
              fullText={fullText}
              repliesMode={repliesMode}
              continued={continues(index)}
              dockedReply={dockedReply}
              replyTo={target ? replyTo : null}
              setReplyTo={setReplyTo}
              members={members}
              me={me}
              data={data}
              canUpdateAnyComment={canUpdateAnyComment}
              canDeleteAnyComment={canDeleteAnyComment}
              flashId={flashId}
              attachmentHandlers={attachmentHandlers}
              onEdit={editComment}
              onDelete={removeComment}
              onReply={replyToComment}
              onToggleReaction={toggleReaction}
              onCopyLink={copyLink}
            />
          ),
        )}
      </ol>
      {newest && older}
    </>
  );

  const composerBlock = (
    <>
      {active && (
        <InComposerSlot>
          <div className={styles.composer} data-top={newest || undefined}>
            <Avatar avatar={me} size={28} />
            {/* Marks the composer for the panel's field-roving (`IssueDetailView.tsx`):
                ArrowUp out of it, back to the last field, only while it's still
                empty — once there's real multi-line text, ArrowUp goes back to
                being the cursor's, same as the description once editing. */}
            <div className={styles.composerMain}>
              {dockedTarget && (
                <div className={styles.replyChip}>
                  <span>
                    {t("comments.replyingToTarget", {
                      name: answered ? fullName(answered) : "—",
                    })}{" "}
                    · {toPreview(dockedTarget.body)}
                  </span>
                  <button
                    type="button"
                    aria-label={t("comments.cancelReply")}
                    onClick={() => setReplyTo(null)}
                  >
                    <Icon icon="lucide:x" width={16} />
                  </button>
                </div>
              )}
              {isFolded ? (
                <div className={styles.composerCompact}>
                  {/* Not a real field: a tap opens the editor in place,
                      and the typed draft (if any) is shown here. */}
                  <button
                    type="button"
                    className={styles.composerFake}
                    data-empty={isEmpty || undefined}
                    onClick={startWriting}
                    data-field-nav
                  >
                    {isEmpty ? t("placeholders.addComment") : toPreview(body)}
                  </button>
                  {isCompact && (
                    <button
                      type="button"
                      className={styles.composerSend}
                      aria-label={t("actions.comment")}
                      disabled={isEmpty || isSending}
                      onClick={submit}
                    >
                      <Icon icon="lucide:arrow-up" width={18} />
                    </button>
                  )}
                </div>
              ) : (
                <div
                  className={styles.composerBox}
                  data-comment-editor
                  data-writing={isCompact || undefined}
                  data-editor-frame
                >
                  <RichTextEditor
                    key={round}
                    ref={editorHandle}
                    value={body}
                    onChange={setBody}
                    onSubmit={submit}
                    label={t("fields.description")}
                    placeholder={
                      dockedTarget
                        ? t("comments.replyPlaceholder")
                        : t("placeholders.addComment")
                    }
                    autoFocus
                    fill={isCompact}
                    members={sources.members}
                    issues={sources.issues}
                    {...attachmentHandlers}
                  />
                  <div className={styles.composerFoot}>
                    {isCompact ? (
                      <CommandsButton
                        className={styles.composerCommands}
                        onClick={() => editorHandle.current?.openCommands()}
                      />
                    ) : (
                      <ModalShortcut keys="mod+enter">
                        {t("comments.toSend")}
                      </ModalShortcut>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setReplyToState(null);
                        stopWriting();
                      }}
                    >
                      {t("actions.cancel")}
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={isEmpty || isSending}
                      onClick={submit}
                    >
                      {dockedTarget
                        ? t("comments.reply")
                        : t("actions.comment")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </InComposerSlot>
      )}
    </>
  );

  const content = (
    <>
      {toolbar}
      {newest && composerBlock}
      {list}
      {!newest && composerBlock}
    </>
  );

  if (card)
    return (
      <section className={styles.relationCard} data-tone="comments">
        <header>
          <span className={styles.relationCardTile} aria-hidden="true">
            <Icon icon={FIELD_ICONS.comments} width={20} />
          </span>
          <div>
            <h3>{card.name}</h3>
            {comments.length > 0 && (
              <p>{t("comments.count", { count: comments.length })}</p>
            )}
          </div>
        </header>
        <div className={styles.commentCardBody}>{content}</div>
      </section>
    );

  return (
    <>
      {showHeading && (
        <header className={styles.sectionHead}>
          <Icon icon={FIELD_ICONS.comments} width={15} aria-hidden="true" />
          <h3 className={styles.sectionTitle}>{t("comments.title")}</h3>
        </header>
      )}
      {content}
    </>
  );
}

/** Changes that follow each other: a long run shows its latest only, until
 *  asked for the rest. */
function EventBlock({
  entries,
  workspaceId,
}: {
  entries: AuditEntry[];
  workspaceId: string;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const folded = !open && entries.length > EVENTS_SHOWN;
  return (
    <>
      <ActivityFeed
        entries={folded ? entries.slice(-1) : entries}
        workspaceSlug={workspaceId}
        hideRef
      />
      {folded && (
        <button
          type="button"
          className={styles.timelineMore}
          onClick={() => setOpen(true)}
        >
          {t("comments.moreChanges", { count: entries.length - 1 })}
        </button>
      )}
    </>
  );
}

export function IssueActivityField({
  activity,
  workspaceId,
  showHeading = false,
}: {
  activity: AuditEntry[];
  workspaceId: string;
  showHeading?: boolean;
}) {
  const t = useTranslations();
  return (
    <>
      {showHeading && (
        <header className={styles.sectionHead}>
          <Icon icon={FIELD_ICONS.activity} width={15} aria-hidden="true" />
          <h3 className={styles.sectionTitle}>{t("issueActivity.title")}</h3>
        </header>
      )}
      {activity.length === 0 ? (
        <p className={styles.commentsEmpty}>{t("issueActivity.empty")}</p>
      ) : (
        <div className={styles.activityCard}>
          <div className={styles.activityScroll}>
            <ActivityFeed
              entries={activity}
              workspaceSlug={workspaceId}
              hideRef
            />
          </div>
        </div>
      )}
    </>
  );
}

export function IssueDiscussionTabs({
  tab,
  onSelect,
  tabs,
  openingTab,
  openingDelay,
  insertFieldTab,
  reorder,
  label,
  names,
  onRename,
  icons = true,
  segmented = false,
  counts,
}: {
  tab: IssueLayoutTab;
  onSelect: (tab: IssueLayoutTab) => void;
  tabs?: readonly IssueLayoutTab[];
  openingTab?: IssueLayoutTab;
  openingDelay?: number;
  insertFieldTab?: { before?: IssueLayoutTab };
  reorder?: {
    source?: IssueLayoutTab;
    slot?: { before?: IssueLayoutTab; width: number };
    onPointerDown: (
      event: React.PointerEvent<HTMLElement>,
      tab: IssueLayoutTab,
    ) => void;
    onStep: (tab: IssueLayoutTab, direction: -1 | 1) => void;
  };
  /** Names the tab bar for assistive tech; defaults to its tab names. */
  label?: string;
  /** Custom tab names; a tab without one shows its derived label. */
  names?: Partial<Record<IssueLayoutTab, string>>;
  /** Present while the layout can be edited: double-click or F2 renames. */
  onRename?: (tab: IssueLayoutTab, name: string) => void;
  /** Each tab's field icon in front of its name. */
  icons?: boolean;
  /** The app's segmented control instead of a tab row. */
  segmented?: boolean;
  /** Behind a tab's name: how much it holds. */
  counts?: Partial<Record<IssueLayoutTab, string>>;
}) {
  const t = useTranslations();
  const [renaming, setRenaming] = useState<IssueLayoutTab>();
  // The number only tells two tabs of the same name apart.
  const derived = (id: IssueLayoutTab) => {
    const name = t(issueLayoutTabMessage(id));
    const number = id.split(":")[2];
    const twice = (tabs ?? DISCUSSION_FIELDS).some(
      (other) => other !== id && t(issueLayoutTabMessage(other)) === name,
    );
    return number && twice ? `${name} (${number})` : name;
  };
  const title = (id: IssueLayoutTab) => names?.[id] ?? derived(id);
  const insertion = insertFieldTab ?? reorder?.slot;
  const position = insertion?.before ? "before" : "after";
  const slot = insertion && (
    <span
      key="tab-slot"
      className={styles.issueLayoutTabSlot}
      data-layout-tab-slot
      data-layout-new-tab-slot={insertFieldTab ? position : undefined}
      data-layout-tab-insert={reorder?.slot ? position : undefined}
      data-layout-slot-before={insertion.before}
      style={reorder?.slot ? { flexBasis: reorder.slot.width } : undefined}
      aria-hidden="true"
    />
  );
  const icon = (id: IssueLayoutTab) =>
    icons ? (
      <Icon
        icon={issueFieldIcon(issueLayoutTabField(id))}
        width={15}
        aria-hidden="true"
      />
    ) : undefined;
  const renameField = (id: IssueLayoutTab) =>
    renaming === id && onRename ? (
      <LayoutNameInput
        key={id}
        className={styles.issueLayoutTabRename}
        initial={names?.[id] ?? ""}
        placeholder={derived(id)}
        label={t("issueLayout.renameTab", { tab: title(id) })}
        onDone={(name) => {
          setRenaming(undefined);
          if (name !== undefined) onRename(id, name);
        }}
      />
    ) : undefined;
  /** What a tab and a segment share: dragging, reordering, renaming. */
  const interaction = (id: IssueLayoutTab) => ({
    className: styles.issueLayoutTab,
    "data-layout-region": reorder ? id : undefined,
    "data-layout-sortable": !!reorder || undefined,
    "data-layout-tab-moving": reorder?.source === id || undefined,
    "data-layout-tab-opening": openingTab === id || undefined,
    style:
      openingTab === id
        ? { animationDuration: `${openingDelay}ms` }
        : undefined,
    onPointerDown: reorder
      ? (event: React.PointerEvent<HTMLElement>) =>
          reorder.onPointerDown(event, id)
      : undefined,
    title: onRename ? t("issueLayout.renameTabHint") : undefined,
    onDoubleClick: onRename ? () => setRenaming(id) : undefined,
    onKeyDown:
      reorder || onRename
        ? (event: React.KeyboardEvent) => {
            if (event.key === "F2" && onRename) {
              event.preventDefault();
              setRenaming(id);
              return;
            }
            if (
              !reorder ||
              !event.altKey ||
              (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
            )
              return;
            event.preventDefault();
            event.stopPropagation();
            reorder.onStep(id, event.key === "ArrowLeft" ? -1 : 1);
          }
        : undefined,
  });
  const count = (id: IssueLayoutTab) =>
    counts?.[id] && (
      <Badge size="sm" className={styles.issueTabCount}>
        {counts[id]}
      </Badge>
    );
  const list = tabs ?? DISCUSSION_FIELDS;
  const name = label ?? list.map(title).join(" / ");

  if (segmented)
    return (
      <nav className={styles.commentsTabs} aria-label={name} data-segmented>
        <SegmentedControl
          value={tab}
          onChange={(next) => {
            const picked = list.find((id) => id === next);
            if (picked) onSelect(picked);
          }}
          items={list.map((id) => ({
            value: id,
            label: title(id),
            icon: icon(id),
            trailing: count(id),
            before: insertion?.before === id ? slot : undefined,
            replacement: renameField(id),
            buttonProps: {
              ...interaction(id),
              "data-active": tab === id || undefined,
            },
          }))}
          after={insertion && !insertion.before ? slot : undefined}
        />
      </nav>
    );

  return (
    <Tabs indicator="top" label={name} className={styles.commentsTabs}>
      {list
        .map(
          (id) =>
            renameField(id) ?? (
              <Tab
                key={id}
                active={tab === id}
                icon={icon(id)}
                onSelect={() => onSelect(id)}
                {...interaction(id)}
              >
                {title(id)}
                {count(id)}
              </Tab>
            ),
        )
        .flatMap((item) =>
          item.key === insertion?.before ? [slot, item] : [item],
        )}
      {!insertion?.before && slot}
    </Tabs>
  );
}

export function IssueComments({
  activity,
  ...comments
}: Omit<IssueCommentFieldProps, "active" | "showHeading"> & {
  activity: AuditEntry[];
}) {
  const [tab, setTab] = useState<DiscussionField>("comments");
  return (
    <section className={styles.comments}>
      <IssueDiscussionTabs
        tab={tab}
        counts={
          comments.comments.length
            ? { comments: String(comments.comments.length) }
            : undefined
        }
        onSelect={(next) => {
          if (next === "comments" || next === "activity") setTab(next);
        }}
      />
      <div hidden={tab !== "comments"}>
        <IssueCommentField {...comments} active={tab === "comments"} />
      </div>
      {tab === "activity" && (
        <IssueActivityField
          activity={activity}
          workspaceId={comments.workspaceId}
        />
      )}
    </section>
  );
}
