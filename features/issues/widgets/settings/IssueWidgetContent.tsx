"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import type { IssueComposerData } from "@/features/issues/types";
import type { ISSUE_LAYOUT_PROPERTY_FIELDS } from "@/features/issues/widgets/model/issue-layout";
import {
  hasIssueValueColor,
  hasIssueValueIcon,
  hasIssueWidgetView,
  ISSUE_ACTIVITY_TIMES,
  ISSUE_ACTIVITY_VIEWS,
  ISSUE_ADDED_WIDGETS,
  ISSUE_BANNER_WARNINGS,
  ISSUE_BLOCKER_VIEWS,
  ISSUE_COMMENT_REPLIES,
  ISSUE_COMMENT_VIEWS,
  ISSUE_DIVIDER_LINES,
  ISSUE_DIVIDER_SPACINGS,
  ISSUE_EMBED_KINDS,
  ISSUE_KPI_METRICS,
  ISSUE_LABEL_LOOKS,
  ISSUE_LABEL_SHAPES,
  ISSUE_LABEL_SIZES,
  ISSUE_LABEL_SYMBOLS,
  ISSUE_LIST_MATCHES,
  ISSUE_LIST_SIZES,
  ISSUE_LIST_STYLES,
  ISSUE_NOTE_ICONS,
  ISSUE_NOTE_MAX,
  ISSUE_NOTE_SIZES,
  ISSUE_NOTE_STYLES,
  ISSUE_PROGRESS_FIGURES,
  ISSUE_PROGRESS_SIZES,
  ISSUE_PROGRESS_STYLES,
  ISSUE_WIDGET_VIEWS,
  type IssueCustomKind,
  type IssueInsight,
  type IssueListSource,
  type IssueWidgetConfig,
  isIssueSingleValueField,
  issueCommentView,
  issueListSources,
  issueListStyle,
} from "@/features/issues/widgets/model/issue-widgets";
import { normalizeEmbedUrl } from "@/lib/richtext/link";
import issueStyles from "../../detail/issueDetail.module.scss";
import { issueWidgetViews } from "../tiles/IssueExtraWidget";
import styles from "./issueWidgetSettings.module.scss";
import { NoticeSettings } from "./NoticeSettings";

/** What each of `ISSUE_NOTE_ICONS` is called, in the same order. */
const NOTE_ICON_NAMES = [
  "info",
  "tip",
  "warning",
  "done",
  "pinned",
  "guide",
] as const;

/** Every widget with something to set besides its look. */
export type IssueWidgetContentKind =
  | IssueCustomKind
  | IssueInsight
  | "title"
  | "attachments"
  | "comments"
  | "labels"
  | "description"
  | "divider"
  | "subIssues"
  | "relations"
  | "activity"
  | (typeof ISSUE_LAYOUT_PROPERTY_FIELDS)[number];

/** Which part of a widget's settings to draw: how it shows (first, at the
 *  top), what matters, or what is rarely needed (folded away). */
export type IssueContentPart = "view" | "main" | "more";

/** The kinds with settings that are rarely needed, under "More options". */
const WITH_MORE = new Set<IssueWidgetContentKind>([
  "blockers",
  "parent",
  "comments",
  "labels",
  "activity",
  "progress",
  "countdown",
  "statusTime",
  "people",
  "subIssues",
  "relations",
  "notice",
  "note",
  "issues",
]);

export function issueContentHasMore(kind: IssueWidgetContentKind): boolean {
  return !!widgetSettings(kind)?.Options || WITH_MORE.has(kind);
}

function widgetSettings(kind: IssueWidgetContentKind) {
  return Object.hasOwn(ISSUE_ADDED_WIDGETS, kind)
    ? issueWidgetViews[kind as IssueInsight | IssueCustomKind]
    : undefined;
}

interface Props {
  kind: IssueWidgetContentKind;
  /** The settings as they are now: the caller keeps them. */
  value: IssueWidgetConfig | undefined;
  /** Only the keys that changed. */
  onChange: (patch: IssueWidgetConfig) => void;
  /** A compact property row inside a group uses the group as its frame. */
  grouped?: boolean;
  /** Labels shown as a summary (half width, in a group): small chips. */
  summary?: boolean;
  /** The workspace's statuses, people and labels, for a notice's rules. */
  data?: IssueComposerData;
  /** One part only; all of them, in order, without it. */
  part?: IssueContentPart;
  /** A new text is not focused (the add panel is not a place to type yet). */
  noFocus?: boolean;
}

/** The part of a widget's settings that is its content. */
export function IssueWidgetContent({
  kind,
  value,
  onChange,
  grouped = false,
  summary = false,
  data,
  part,
  noFocus = false,
}: Props) {
  const t = useTranslations("issueWidgets");
  const config = value ?? {};
  const [url, setUrl] = useState(value?.url ?? "");
  /** A new note is there to be written: straight into its text, once. */
  const emptyNote = useRef(
    !noFocus && (kind === "note" || kind === "notice") && !value?.text,
  );
  const focusEmptyNote = (element: HTMLTextAreaElement | null) => {
    if (!element || !emptyNote.current) return;
    emptyNote.current = false;
    element.focus({ preventScroll: true });
  };

  const set = (patch: IssueWidgetConfig) => onChange(patch);

  /** The part asked for: how it shows, what matters, what is rare. */
  const parts = (
    view: React.ReactNode,
    main: React.ReactNode,
    more?: React.ReactNode,
  ) =>
    part === "view" ? (
      view
    ) : part === "main" ? (
      main
    ) : part === "more" ? (
      more
    ) : (
      <>
        {view}
        {main}
        {more}
      </>
    );

  const choice = <T extends string>(
    label: string,
    current: T,
    options: readonly T[],
    name: (option: T) => string,
    pick: (option: T) => void,
  ) => (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <SegmentedControl
        fill
        value={current}
        onChange={(next) => {
          const option = options.find((option) => option === next);
          if (option) pick(option);
        }}
        items={options.map((option) => ({
          value: option,
          label: name(option),
        }))}
      />
    </fieldset>
  );

  /** Standard or card, as every widget but the title and dividers offers.
   *  The standard is what a widget is without asking: not stored. */
  const viewChoice =
    hasIssueWidgetView(kind) && (!grouped || isIssueSingleValueField(kind))
      ? choice(
          t("view"),
          config.view === "card" ? "card" : "standard",
          ISSUE_WIDGET_VIEWS,
          (option) => t(`view_${option}`),
          (view) => set({ view: view === "card" ? "card" : undefined }),
        )
      : null;

  /** Card, banner or list, for the widgets that are one by nature. */
  const rowView = (fallback: (typeof ISSUE_BLOCKER_VIEWS)[number]) =>
    choice(
      t("view"),
      ISSUE_BLOCKER_VIEWS.find((view) => view === config.view) ?? fallback,
      ISSUE_BLOCKER_VIEWS,
      (option) =>
        kind === "notice" && option === "list"
          ? t("noticeView_list")
          : t(`view_${option}`),
      // What it is without asking isn't stored.
      (view) => set({ view: view === fallback ? undefined : view }),
    );

  const { Settings, Options } = widgetSettings(kind) ?? {};
  if (Settings || Options)
    return parts(
      viewChoice,
      Settings && <Settings value={value} onChange={onChange} />,
      Options && <Options config={config} onChange={onChange} />,
    );

  switch (kind) {
    case "divider":
      return parts(
        null,
        <>
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("line")}</legend>
            <div className={styles.lines}>
              {ISSUE_DIVIDER_LINES.map((line) => (
                <button
                  key={line}
                  type="button"
                  className={styles.lineChoice}
                  aria-pressed={(config.line ?? "solid") === line}
                  // Solid is the default, so it isn't stored.
                  onClick={() =>
                    set({ line: line === "solid" ? undefined : line })
                  }
                >
                  {/* The line as the issue draws it. */}
                  <span
                    className={issueStyles.issueDivider}
                    data-line={line}
                    aria-hidden="true"
                  />
                  {t(`line_${line}`)}
                </button>
              ))}
            </div>
          </fieldset>
          {choice(
            t("spacing"),
            config.spacing ?? "tight",
            ISSUE_DIVIDER_SPACINGS,
            (option) => t(`spacing_${option}`),
            // Tight is the default, so it isn't stored.
            (spacing) =>
              set({ spacing: spacing === "tight" ? undefined : spacing }),
          )}
        </>,
      );
    case "title":
      return parts(
        null,
        <fieldset className={styles.group}>
          <legend className={styles.label}>{t("show")}</legend>
          {(["path", "progress"] as const).map((extra) => (
            <Switch
              key={extra}
              checked={config[extra] ?? false}
              // Off is the default, so it isn't stored.
              onChange={(on) => set({ [extra]: on || undefined })}
              label={t(`show_${extra}`)}
            />
          ))}
        </fieldset>,
      );
    case "blockers":
    case "parent":
      return parts(
        rowView("card"),
        null,
        <SegmentContent>
          {config.view !== "banner" &&
            choice(
              t("listView"),
              issueListStyle(config),
              ISSUE_LIST_STYLES,
              (option) => t(`list_${option}`),
              // Modern is the default, so it isn't stored; neither is an
              // older classic list kept in `view`.
              (style) =>
                set({ list: style === "classic" ? "classic" : undefined }),
            )}
          {kind === "blockers" &&
            config.view === "banner" &&
            choice(
              t("warn"),
              config.warn ?? "both",
              ISSUE_BANNER_WARNINGS,
              (option) => t(`warn_${option}`),
              (warn) => set({ warn: warn === "both" ? undefined : warn }),
            )}
        </SegmentContent>,
      );
    case "comments": {
      const feed = issueCommentView(config);
      const view = config.view === "card" ? "card" : "standard";
      // Both are written together, so an older list kept in `view` survives
      // a change of the card.
      const pick = (next: typeof view, list: typeof feed) =>
        set({
          view: next === "card" ? "card" : undefined,
          feed: list === "threads" ? undefined : list,
        });
      return parts(
        choice(
          t("view"),
          view,
          ISSUE_WIDGET_VIEWS,
          (option) => t(`view_${option}`),
          (next) => pick(next, feed),
        ),
        choice(
          t("commentView"),
          feed,
          ISSUE_COMMENT_VIEWS,
          (option) => t(`view_${option}`),
          (list) => pick(view, list),
        ),
        <>
          {choice(
            t("replies"),
            config.replies ?? "last",
            ISSUE_COMMENT_REPLIES,
            (option) => t(`replies_${option}`),
            (replies) =>
              set({ replies: replies === "last" ? undefined : replies }),
          )}
          <div className={styles.group}>
            <Switch
              checked={!config.fullText}
              onChange={(on) => set({ fullText: on ? undefined : true })}
              label={t("clampLong")}
            />
          </div>
        </>,
      );
    }
    case "labels":
      return parts(
        viewChoice,
        <>
          {choice(
            t("labelLook"),
            config.look ?? "tint",
            ISSUE_LABEL_LOOKS,
            (option) => t(`look_${option}`),
            // Tinted is the default, so it isn't stored.
            (look) => set({ look: look === "tint" ? undefined : look }),
          )}
          {choice(
            t("labelShape"),
            config.shape ?? "round",
            ISSUE_LABEL_SHAPES,
            (option) => t(`shape_${option}`),
            // Round is the default, so it isn't stored.
            (shape) => set({ shape: shape === "round" ? undefined : shape }),
          )}
        </>,
        <>
          {/* A summary's chips are small, whatever is chosen. */}
          {!summary &&
            choice(
              t("labelSize"),
              config.chipSize ?? "medium",
              ISSUE_LABEL_SIZES,
              (option) => t(`size_${option}`),
              // Medium is the default, so it isn't stored.
              (chipSize) =>
                set({
                  chipSize: chipSize === "medium" ? undefined : chipSize,
                }),
            )}
          {choice(
            t("labelSymbol"),
            config.symbol ?? "none",
            ISSUE_LABEL_SYMBOLS,
            (option) => t(`symbol_${option}`),
            (symbol) => set({ symbol: symbol === "none" ? undefined : symbol }),
          )}
        </>,
      );
    case "activity":
      return parts(
        viewChoice,
        choice(
          t("activityView"),
          config.log ?? "list",
          ISSUE_ACTIVITY_VIEWS,
          (option) => t(`log_${option}`),
          // A list is the default, so it isn't stored.
          (log) => set({ log: log === "list" ? undefined : log }),
        ),
        <>
          {choice(
            t("activityTime"),
            config.when ?? "relative",
            ISSUE_ACTIVITY_TIMES,
            (option) => t(`when_${option}`),
            (when) => set({ when: when === "relative" ? undefined : when }),
          )}
          <div className={styles.group}>
            <Switch
              checked={!config.unmerged}
              onChange={(on) => set({ unmerged: on ? undefined : true })}
              label={t("activityMerge")}
            />
            <Switch
              checked={!!config.kindFilter}
              onChange={(on) => set({ kindFilter: on || undefined })}
              label={t("activityFilter")}
            />
          </div>
        </>,
      );
    case "progress":
    case "countdown":
    case "statusTime": {
      // The time left and the time in status share the progress bar's
      // settings: the time left without segments and with days for the
      // count, the time in status with its stints in order for segments
      // and a figure of its own. The bar's colour is with the widget's
      // colours.
      const clock = kind === "countdown";
      const times = kind === "statusTime";
      const shapes = clock
        ? ISSUE_PROGRESS_STYLES.filter((style) => style !== "segments")
        : ISSUE_PROGRESS_STYLES;
      const shape = shapes.find((style) => style === config.barStyle) ?? "bar";
      return parts(
        viewChoice,
        <>
          {choice(
            t("barStyle"),
            shape,
            shapes,
            (option) =>
              t(
                times && option === "segments"
                  ? "barStyle_timeline"
                  : `barStyle_${option}`,
              ),
            // A bar is the default, so it isn't stored.
            (style) => set({ barStyle: style === "bar" ? undefined : style }),
          )}
          {times
            ? choice(
                t("progressFigure"),
                config.timeFigure ?? "total",
                ["total", "current"] as const,
                (option) => t(`timeFigure_${option}`),
                (figure) =>
                  set({
                    timeFigure: figure === "current" ? "current" : undefined,
                  }),
              )
            : choice(
                t("progressFigure"),
                config.progressFigure ?? "fraction",
                ISSUE_PROGRESS_FIGURES,
                (option) =>
                  t(
                    clock && option === "fraction"
                      ? "progressFigure_days"
                      : `progressFigure_${option}`,
                  ),
                (figure) =>
                  set({
                    progressFigure:
                      figure === "percent" ? "percent" : undefined,
                  }),
              )}
        </>,
        <>
          {choice(
            t("barSize"),
            config.barSize ?? "normal",
            ISSUE_PROGRESS_SIZES,
            (option) => t(`barSize_${option}`),
            (size) => set({ barSize: size === "normal" ? undefined : size }),
          )}
          <div className={styles.group}>
            <Switch
              checked={!config.noLegend}
              onChange={(on) => set({ noLegend: on ? undefined : true })}
              label={t(
                clock
                  ? "countdownDatesShow"
                  : times
                    ? "statusTimeLegendShow"
                    : "progressLegendShow",
              )}
            />
          </div>
        </>,
      );
    }
    case "people":
      return parts(
        viewChoice,
        choice(
          t("barStyle"),
          config.peopleView ?? "list",
          ["list", "avatars", "tiles"] as const,
          (option) => t(`peopleView_${option}`),
          // Rows are the default, so they aren't stored.
          (view) => set({ peopleView: view === "list" ? undefined : view }),
        ),
        <>
          {choice(
            t("avatarSize"),
            config.barSize ?? "normal",
            ISSUE_PROGRESS_SIZES,
            (option) => t(`avatarSize_${option}`),
            (size) => set({ barSize: size === "normal" ? undefined : size }),
          )}
          <div className={styles.group}>
            <Switch
              checked={!config.noLegend}
              onChange={(on) => set({ noLegend: on ? undefined : true })}
              label={t("peopleRolesShow")}
            />
            <Switch
              checked={!!config.withEditors}
              onChange={(on) => set({ withEditors: on || undefined })}
              label={t("peopleWithEditors")}
            />
          </div>
        </>,
      );
    case "subIssues":
    case "relations": {
      const list = issueListStyle(config);
      const view = config.view === "card" ? "card" : "standard";
      // Both are written together, so an older classic list kept in `view`
      // survives a change of the card. What they are without asking isn't
      // stored.
      const pick = (next: typeof view, style: typeof list) =>
        set({
          view: next === "card" ? "card" : undefined,
          list: style === "classic" ? "classic" : undefined,
        });
      return parts(
        choice(
          t("view"),
          view,
          ISSUE_WIDGET_VIEWS,
          (option) => t(`view_${option}`),
          (next) => pick(next, list),
        ),
        null,
        choice(
          t("listView"),
          list,
          ISSUE_LIST_STYLES,
          (option) => t(`list_${option}`),
          (style) => pick(view, style),
        ),
      );
    }
    case "notice":
      return parts(
        rowView("banner"),
        <NoticeSettings
          config={config}
          set={set}
          data={data}
          focusText={focusEmptyNote}
          part="main"
        />,
        <NoticeSettings
          config={config}
          set={set}
          data={data}
          focusText={focusEmptyNote}
          part="more"
        />,
      );
    case "note": {
      const noteStyle = config.noteStyle ?? "plain";
      const length = config.text?.length ?? 0;
      return parts(
        viewChoice,
        <>
          <label className={styles.group}>
            <span className={styles.label}>{t("text")}</span>
            <textarea
              className={`${styles.input} ${styles.noteInput}`}
              rows={7}
              maxLength={ISSUE_NOTE_MAX}
              placeholder={t("notePlaceholder")}
              ref={focusEmptyNote}
              value={config.text ?? ""}
              onChange={(event) => set({ text: event.target.value })}
            />
            <span className={styles.noteFoot}>
              <span>{t("noteFormatHint")}</span>
              <span data-full={length >= ISSUE_NOTE_MAX || undefined}>
                {length} / {ISSUE_NOTE_MAX}
              </span>
            </span>
          </label>
          {choice(
            t("noteStyle"),
            noteStyle,
            ISSUE_NOTE_STYLES,
            (option) => t(`noteStyle_${option}`),
            (option) =>
              set({ noteStyle: option === "plain" ? undefined : option }),
          )}
          <SegmentContent>
            {noteStyle === "callout" && (
              <fieldset className={styles.group}>
                <legend className={styles.label}>{t("noteIcon")}</legend>
                <div className={styles.icons}>
                  {ISSUE_NOTE_ICONS.map((icon, index) => (
                    <button
                      key={icon}
                      type="button"
                      className={styles.iconChoice}
                      aria-pressed={
                        (config.noteIcon ?? ISSUE_NOTE_ICONS[0]) === icon
                      }
                      aria-label={t(`noteIcon_${NOTE_ICON_NAMES[index]}`)}
                      title={t(`noteIcon_${NOTE_ICON_NAMES[index]}`)}
                      onClick={() =>
                        set({ noteIcon: index === 0 ? undefined : icon })
                      }
                    >
                      <Icon icon={icon} width={16} />
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
          </SegmentContent>
        </>,
        choice(
          t("noteSize"),
          config.noteSize ?? "normal",
          ISSUE_NOTE_SIZES,
          (option) => t(`noteSize_${option}`),
          (option) =>
            set({ noteSize: option === "normal" ? undefined : option }),
        ),
      );
    }
    case "embed":
      return parts(
        viewChoice,
        <>
          <label className={styles.group}>
            <span className={styles.label}>{t("embedUrl")}</span>
            <input
              className={styles.input}
              value={url}
              inputMode="url"
              placeholder="https://"
              aria-invalid={!!url && !normalizeEmbedUrl(url)}
              onChange={(event) => {
                setUrl(event.target.value);
                onChange({
                  url: normalizeEmbedUrl(event.target.value) ?? undefined,
                });
              }}
            />
            {url && !normalizeEmbedUrl(url) && (
              <span className={styles.error}>{t("badUrl")}</span>
            )}
          </label>
          {choice(
            t("embedKind"),
            config.embed ?? "website",
            ISSUE_EMBED_KINDS,
            (option) => t(`embed_${option}`),
            (embed) => set({ embed }),
          )}
        </>,
      );
    case "issues": {
      const sources = issueListSources(config);
      const latest = sources[0] === "project";
      // Written as a list; an older single `source` goes with the first
      // change.
      const pick = (next: IssueListSource[]) =>
        set({ sources: next, source: undefined });
      return parts(
        viewChoice,
        <>
          {choice(
            t("listMode"),
            latest ? "latest" : "alike",
            ["alike", "latest"] as const,
            (option) => t(`listMode_${option}`),
            (mode) => pick(mode === "latest" ? ["project"] : ["labels"]),
          )}
          <SegmentContent>
            {!latest && (
              <fieldset className={styles.group}>
                <legend className={styles.label}>{t("listMatch")}</legend>
                <div className={styles.toggles}>
                  {ISSUE_LIST_MATCHES.map((match) => {
                    const on = sources.includes(match);
                    return (
                      <button
                        key={match}
                        type="button"
                        className={styles.toggle}
                        aria-pressed={on}
                        // One at least: there is always something in common.
                        disabled={on && sources.length === 1}
                        onClick={() =>
                          pick(
                            on
                              ? sources.filter((source) => source !== match)
                              : ISSUE_LIST_MATCHES.filter(
                                  (source) =>
                                    source === match ||
                                    sources.includes(source),
                                ),
                          )
                        }
                      >
                        {on && (
                          <Icon
                            icon="lucide:check"
                            width={13}
                            aria-hidden="true"
                          />
                        )}
                        {t(`match_${match}`)}
                      </button>
                    );
                  })}
                </div>
                <p className={styles.hint}>{t("listMatchHint")}</p>
              </fieldset>
            )}
          </SegmentContent>
        </>,
        <>
          {choice(
            t("listSize"),
            String(config.listSize ?? 6),
            ISSUE_LIST_SIZES.map(String),
            (option) => option,
            (size) => {
              const next = ISSUE_LIST_SIZES.find((n) => String(n) === size);
              // Six is the default, so it isn't stored.
              set({ listSize: next === 3 || next === 10 ? next : undefined });
            },
          )}
          {choice(
            t("listView"),
            issueListStyle(config),
            ISSUE_LIST_STYLES,
            (option) => t(`list_${option}`),
            (style) =>
              set({ list: style === "classic" ? "classic" : undefined }),
          )}
          <div className={styles.group}>
            <Switch
              checked={!!config.withClosed}
              onChange={(on) => set({ withClosed: on || undefined })}
              label={t("listWithClosed")}
            />
          </div>
        </>,
      );
    }
    case "kpi":
      return parts(
        viewChoice,
        choice(
          t("metric"),
          config.metric ?? "open",
          ISSUE_KPI_METRICS,
          (option) => t(`pick_${option}`),
          (metric) => set({ metric }),
        ),
      );
    default:
      // A single value: the view, and whether it takes on its value's colour.
      if (isIssueSingleValueField(kind))
        return parts(
          viewChoice,
          <>
            <SegmentContent>
              {config.view === "card" && hasIssueValueIcon(kind) && (
                <div className={styles.group}>
                  <Switch
                    checked={!!config.heroIcon}
                    onChange={(on) => set({ heroIcon: on || undefined })}
                    label={t(`heroIcon_${kind}`)}
                  />
                </div>
              )}
            </SegmentContent>
            {hasIssueValueColor(kind) && (
              <div className={styles.group}>
                <Switch
                  checked={!!config.valueColor}
                  onChange={(on) => set({ valueColor: on || undefined })}
                  label={t(`valueColor_${kind}`)}
                />
              </div>
            )}
          </>,
        );
      // The description, attachments, details and the issue's figures:
      // nothing to set but the view.
      return parts(viewChoice, null);
  }
}
