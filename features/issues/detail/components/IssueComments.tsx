"use client";

import { Icon } from "@iconify/react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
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
import {
  addComment,
  addIssueLinkAttachment,
  deleteComment,
  deleteIssueAttachment,
  toggleCommentReaction,
  updateComment,
} from "@/features/issues/data/actions";
import { useEditorSources } from "@/features/issues/editor/IssueRichText/IssueRichText";
import { uploadIssueAttachment } from "@/features/issues/editor/uploadAttachment";
import { issuePath } from "@/features/issues/navigation/issue-links";
import type { IssueEditorData } from "@/features/issues/types";
import {
  FIELD_ICONS,
  issueFieldIcon,
} from "@/features/issues/widgets/model/field-icons";
import { issueTabFieldName } from "@/features/issues/widgets/model/field-names";
import {
  DISCUSSION_FIELDS,
  type DiscussionField,
  type IssueLayoutTab,
  issueLayoutTabField,
  issueLayoutTabNumber,
} from "@/features/issues/widgets/model/issue-layout";
import type {
  IssueCommentReplies,
  IssueCommentView,
  IssueWidgetConfig,
} from "@/features/issues/widgets/model/issue-widgets";
import type { AuditEntry } from "@/lib/audit/actions";
import { useHasOpenModal } from "@/lib/context";
import type { FieldDefinition } from "@/lib/custom-fields";
import { usePreferences } from "@/lib/preferences/PreferencesContext";
import { markLocalMutation } from "@/lib/realtime/localMutation";
import { emptyDoc, isEmptyDoc } from "@/lib/richtext/doc";
import {
  clearDraftIf,
  issueDraftKey,
  loadDraft,
  onDraftChange,
  sameDoc,
  saveDraft,
} from "@/lib/richtext/drafts";
import { toPreview } from "@/lib/richtext/text";
import type { PMDoc } from "@/lib/richtext/types";
import { useShortcut } from "@/lib/shortcuts/useShortcut";
import { fullName } from "@/lib/utils/string";
import { COMPACT_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";
import { useReportError } from "@/lib/utils/useReportError";
import type { Comment, User } from "@/types";
import { LayoutNameInput } from "../../widgets/settings/LayoutNameInput";
import { useCardCollapse } from "../../widgets/tiles/useCardCollapse";
import {
  InComposerSlot,
  useComposerSlot,
  useComposerWriting,
} from "../composerSlot";
import styles from "../issueDetail.module.scss";
import { CommentThread, quoteColor } from "./CommentThread";
import { CommentTimeline, type TimelineFilter } from "./CommentTimeline";
import { IssueActivity } from "./IssueActivity/IssueActivity";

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

const TIMELINE_FILTERS: readonly TimelineFilter[] = [
  "all",
  "comments",
  "changes",
];

interface IssueCommentFieldProps {
  issueId: string;
  active: boolean;
  showHeading?: boolean;
  /** As a card like the sub-issues', under this name. */
  card?: { name: string };
  /** Threads, a card per thread, or one timeline with the issue's changes. */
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

/** A fresh reply's text — one object, so it doesn't change every render. */
const EMPTY_BODY: PMDoc = emptyDoc();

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
  const fold = useCardCollapse(comments.length > 0);
  const sources = useEditorSources(data);
  const searchParams = useSearchParams();
  // The comment being typed, and apart from it a reply answered from the
  // composer — each keeps its own text (BARY-340).
  const [commentBody, setCommentBody] = useState<PMDoc>(emptyDoc);
  // Replies by the comment they answer: switching between threads keeps each.
  const [replies, setReplies] = useState<Record<string, PMDoc>>({});
  const [isSending, setIsSending] = useState(false);
  const reportError = useReportError();
  // Increments on every submitted comment and remounts the editor via this.
  // Without it, ProseMirror would keep its old content — `value` is only
  // its initial value as far as it's concerned.
  const [round, setRound] = useState(0);
  const hasOpenModal = useHasOpenModal();
  const editorHandle = useRef<RichTextEditorHandle>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  /** The whole composer in view — field and buttons, not cut off at the
   *  bottom edge; no further than needed. A frame later: focusing, the
   *  editor first scrolls just its cursor into view, at once, which would
   *  cut a smooth scroll begun before it short. */
  const revealComposer = () =>
    requestAnimationFrame(() =>
      composerRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      }),
    );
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
  // "m" ("comment" — Linear's own binding): open the composer, or focus
  // it — and scroll down to it, wherever the issue was scrolled to. The
  // editor focuses itself on opening (`autoFocus`), which reveals it.
  useShortcut(
    "m",
    () => {
      if (!isOpen) {
        startWriting();
        return;
      }
      editorHandle.current?.focus();
      revealComposer();
    },
    { enabled: active && !hasOpenModal },
  );
  const [flashId, setFlashId] = useState<string | null>(null);
  // Tracks which comment has already been scrolled to — `comments` changes
  // after every `onRefresh()` (new reference); without this flag, every
  // follow-up action (e.g. a reaction) would trigger another jump.
  const scrolledTo = useRef<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(COMMENTS_PAGE_SIZE);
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

  // The comment being typed survives switching to another issue and back
  // (BARY-340): kept per issue for this tab, shown in the resting line on
  // return. Not a reply — that one belongs to the thread it answers.
  const draftKey = issueDraftKey.comment(me.id, issueId);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per issue; storage only exists after mounting
  useEffect(() => {
    const stored = loadDraft(draftKey);
    if (!stored) return;
    synced.current = stored;
    setCommentBody(stored);
    // The editor takes `value` only when it mounts.
    setRound((r) => r + 1);
  }, [draftKey]);
  // Another comment widget of this issue (a layout can hold two) wrote,
  // sent or emptied the draft: this one follows — unless its own text was
  // changed since it last agreed with storage; then that text wins. Its own
  // changes it skips (`instance`), so sending from a folded composer keeps
  // the text until the send succeeds. Open, it only takes a removal (sent,
  // so it can't go twice): following every keystroke would remount its
  // editor and pull the focus over.
  const instance = useId();
  const synced = useRef<PMDoc>(EMPTY_BODY);
  const commentRef = useRef(commentBody);
  commentRef.current = commentBody;
  const isOpenRef = useRef(false);
  useEffect(
    () =>
      onDraftChange(draftKey, (doc, source) => {
        if (source === instance) return;
        if (doc && isOpenRef.current) return;
        if (!sameDoc(commentRef.current, synced.current)) return;
        const next = doc ?? emptyDoc();
        synced.current = next;
        setCommentBody(next);
        setRound((r) => r + 1);
      }),
    [draftKey, instance],
  );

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
  // A phone answers in its fixed field; the timeline in the main one, since
  // the answer lands at the end of the line anyway.
  const replyInComposer = dockedReply || timeline;
  const dockedTarget = replyInComposer ? target : undefined;
  const answered = members.find((m) => m.id === dockedTarget?.author);
  // A reply's text belongs to the comment it answers; another target starts
  // empty, and the comment underneath stays as it was.
  const body = dockedTarget
    ? (replies[dockedTarget.id] ?? EMPTY_BODY)
    : commentBody;
  const setBody = (doc: PMDoc) => {
    if (dockedTarget) {
      const to = dockedTarget.id;
      setReplies((all) => ({ ...all, [to]: doc }));
    } else {
      setCommentBody(doc);
      if (saveDraft(draftKey, doc, instance)) synced.current = doc;
    }
  };
  const isEmpty = isEmptyDoc(body);
  // What the composer holds right now, for a send that finishes later.
  const bodyRef = useRef(body);
  bodyRef.current = body;
  isOpenRef.current = isOpen;
  const setReplyTo = (id: string | null) => {
    setReplyToState(id);
    if (!replyInComposer) return;
    if (!id) stopWriting();
    else if (isOpen) editorHandle.current?.focus();
    else startWriting();
  };

  const submit = async () => {
    if (isEmpty || isSending) return;
    setIsSending(true);
    const sent = body;
    const sentTo = dockedTarget;
    // Out of storage while it's on its way: a composer mounted meanwhile
    // (switched away and back) mustn't offer it again. Put back on failure.
    if (!sentTo) clearDraftIf(draftKey, sent, instance);
    try {
      if (sentTo) await replyToComment(sentTo.id, sent);
      else await onSubmit(sent);
      if (sentTo)
        setReplies((all) => {
          if (!sameDoc(all[sentTo.id], sent)) return all;
          const { [sentTo.id]: _sent, ...rest } = all;
          return rest;
        });
      // Gone from the comment even if a reply took the composer meanwhile,
      // and from storage if it came back (typed on, then undone).
      else {
        clearDraftIf(draftKey, sent, instance);
        if (sameDoc(commentRef.current, sent)) {
          synced.current = EMPTY_BODY;
          setCommentBody(emptyDoc());
        }
      }
      // Typed on (or switched to another reply) while it was sending: that
      // text is newer than what went out, and stays where it is.
      if (!sameDoc(bodyRef.current, sent)) return;
      setRound((r) => r + 1);
      setReplyToState(null);
      stopWriting();
    } catch (error) {
      // The text stays in the composer to send again (BARY-317), and in
      // storage unless something newer was typed meanwhile.
      if (!sentTo && !loadDraft(draftKey)) saveDraft(draftKey, sent, instance);
      reportError(error);
    } finally {
      setIsSending(false);
    }
  };

  // Every comment action shows a failure instead of dropping it silently
  // or letting it reach the error page (BARY-317).
  const editComment = async (commentId: string, value: PMDoc) => {
    try {
      // After the await — see the comment in useBoardDnd.ts's onDrop for
      // why: the server timestamps its own record on receipt, always later
      // than anything marked before the request is even sent.
      await updateComment(commentId, value);
      markLocalMutation();
      await onRefresh();
    } catch (error) {
      reportError(error);
    }
  };

  const removeComment = (commentId: string) => {
    // No confirmation dialog — the same convention as "delete task"
    // (`IssueDetailActions.tsx`): immediate, no detour.
    deleteComment(commentId)
      .then(() => {
        markLocalMutation();
        return onRefresh();
      })
      .catch(reportError);
  };

  const replyToComment = async (parentId: string, value: PMDoc) => {
    await addComment(issueId, value, me.id, parentId);
    markLocalMutation();
    await onRefresh();
  };

  /** A reply sent from a thread: reported here, then rethrown so the
   *  thread keeps the text to send again. */
  const replyInThread = async (parentId: string, value: PMDoc) => {
    try {
      await replyToComment(parentId, value);
    } catch (error) {
      reportError(error);
      throw error;
    }
  };

  const toggleReaction = (commentId: string, emoji: string) => {
    toggleCommentReaction(commentId, emoji)
      .then(() => {
        markLocalMutation();
        return onRefresh();
      })
      .catch(reportError);
  };

  const copyLink = (commentId: string) => {
    const url = `${window.location.origin}${issuePath(workspaceId, identifier)}?comment=${commentId}`;
    navigator.clipboard.writeText(url).catch(() => {
      // Without permission, or over an insecure connection, there is no
      // clipboard — nothing happens in that case.
    });
  };

  // Threads, newest page first; the timeline lays out its own entries.
  type Item = { kind: "thread"; comment: Comment; time: number };
  const items: Item[] = listed.map((comment) => ({
    kind: "thread",
    comment,
    time: comment.time,
  }));

  const nothing = !timeline && comments.length === 0;

  const older = !timeline && remainingCount > 0 && (
    <button
      type="button"
      className={styles.loadMoreComments}
      data-top={!newest || undefined}
      onClick={() =>
        setVisibleCount((v) =>
          Math.min(v + COMMENTS_PAGE_SIZE, topLevel.length),
        )
      }
    >
      <Icon
        icon={newest ? "lucide:chevron-down" : "lucide:chevron-up"}
        width={15}
        aria-hidden="true"
      />
      {t("comments.olderComments", {
        count: Math.min(COMMENTS_PAGE_SIZE, remainingCount),
      })}
    </button>
  );

  // The order sits in the head; without one, it has a row of its own.
  const headed = !!card || showHeading;
  const order = (timeline || comments.length > 1) && (
    <button
      type="button"
      className={styles.commentOrder}
      title={t("behavior.commentOrder")}
      onClick={toggleOrder}
    >
      <Icon icon="lucide:arrow-down-up" width={14} aria-hidden="true" />
      <span>{t(`behavior.commentOrder_${newest ? "newest" : "oldest"}`)}</span>
    </button>
  );
  const toolbar = (timeline || (!headed && order)) && (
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
      {!headed && order}
    </div>
  );

  const list = timeline ? (
    <CommentTimeline
      comments={comments}
      activity={activity}
      commentsById={commentsById}
      filter={filter}
      newest={newest}
      highlightId={highlightId}
      workspaceId={workspaceId}
      onStartReply={(id) => setReplyTo(id)}
      members={members}
      me={me}
      data={data}
      canUpdateAnyComment={canUpdateAnyComment}
      canDeleteAnyComment={canDeleteAnyComment}
      flashId={flashId}
      attachmentHandlers={attachmentHandlers}
      compact={isCompact}
      fullText={fullText}
      replyTo={target ? replyTo : null}
      onEdit={editComment}
      onDelete={removeComment}
      onToggleReaction={toggleReaction}
      onCopyLink={copyLink}
    />
  ) : nothing ? (
    <p className={styles.commentsEmpty}>
      {t(timeline ? "comments.emptyTimeline" : "comments.empty")}
    </p>
  ) : (
    <>
      {!newest && older}
      <ol className={styles.commentList} data-view={view}>
        {items.map((item) => (
          <CommentThread
            key={item.comment.id}
            comment={item.comment}
            replies={repliesOf(item.comment.id)}
            commentsById={commentsById}
            highlightId={highlightId}
            compact={isCompact}
            fullText={fullText}
            repliesMode={repliesMode}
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
            onReply={replyInThread}
            onToggleReaction={toggleReaction}
            onCopyLink={copyLink}
          />
        ))}
      </ol>
      {newest && older}
    </>
  );

  const composerBlock = (
    <>
      {active && (
        <InComposerSlot>
          <div className={styles.composer}>
            <Avatar avatar={me} size={28} />
            {/* Marks the composer for the panel's field-roving (`IssueDetailView.tsx`):
                ArrowUp out of it, back to the last field, only while it's still
                empty — once there's real multi-line text, ArrowUp goes back to
                being the cursor's, same as the description once editing. */}
            <div
              ref={composerRef}
              className={styles.composerMain}
              style={quoteColor(answered)}
              data-quoting={dockedTarget ? true : undefined}
            >
              {dockedTarget && (
                <div className={styles.replyChip}>
                  <Icon icon="lucide:reply" width={13} aria-hidden="true" />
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
                // biome-ignore lint/a11y/noStaticElementInteractions: only listens for focus bubbling up from the editor inside; nothing is clicked or typed here
                <div
                  className={styles.composerBox}
                  data-comment-editor
                  data-writing={isCompact || undefined}
                  data-editor-frame
                  // Focused — on opening, by a click, by "m" — the field
                  // comes fully into view.
                  onFocus={revealComposer}
                >
                  <RichTextEditor
                    key={`${round}:${dockedTarget?.id ?? ""}`}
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
      {list}
      {composerBlock}
    </>
  );

  if (card)
    return (
      <section
        className={styles.relationCard}
        data-tone="comments"
        {...fold.section}
      >
        <header {...fold.head}>
          <span className={styles.relationCardTile} aria-hidden="true">
            <Icon icon={FIELD_ICONS.comments} width={20} />
          </span>
          <div>
            <h3>{card.name}</h3>
            {comments.length > 0 && (
              <p>{t("comments.count", { count: comments.length })}</p>
            )}
          </div>
          {order}
          {fold.toggle}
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
          {order}
        </header>
      )}
      {content}
    </>
  );
}

export function IssueActivityField({
  activity,
  workspaceId,
  showHeading = false,
  config,
}: {
  activity: AuditEntry[];
  workspaceId: string;
  showHeading?: boolean;
  /** The widget's settings: list, times, folding, filter. */
  config?: IssueWidgetConfig;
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
      <IssueActivity
        activity={activity}
        workspaceId={workspaceId}
        config={config}
      />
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
  iconOverrides,
  segmented = false,
  counts,
  customFields,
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
  /** A tab's own symbol, in place of its field's. */
  iconOverrides?: Partial<Record<IssueLayoutTab, string>>;
  /** The app's segmented control instead of a tab row. */
  segmented?: boolean;
  /** Behind a tab's name: how much it holds. */
  counts?: Partial<Record<IssueLayoutTab, string>>;
  /** The workspace's, for a custom field's tab: its name and symbol. */
  customFields?: readonly FieldDefinition[];
}) {
  const t = useTranslations();
  const [renaming, setRenaming] = useState<IssueLayoutTab>();
  // The number only tells two tabs of the same name apart.
  const derived = (id: IssueLayoutTab) => {
    const name = issueTabFieldName(t, id, customFields);
    const number = issueLayoutTabNumber(id);
    const twice = (tabs ?? DISCUSSION_FIELDS).some(
      (other) =>
        other !== id && issueTabFieldName(t, other, customFields) === name,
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
        icon={
          iconOverrides?.[id] ??
          issueFieldIcon(issueLayoutTabField(id), customFields)
        }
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
