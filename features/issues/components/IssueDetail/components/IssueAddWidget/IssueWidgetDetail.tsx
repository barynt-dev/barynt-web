"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Tab, Tabs } from "@/components/ui/layout/Tabs/Tabs";
import {
  PanelChoices,
  PanelDesc,
  PanelDetail,
  PanelSection,
} from "@/components/ui/layout/WidgetPanel/WidgetPanel";
import {
  type ColorPart,
  ColorParts,
  colorPatch,
} from "@/features/dashboard/components/ColorParts/ColorParts";
import widgetStyles from "@/features/dashboard/components/Widget/widget.module.scss";
import type { PartColor } from "@/features/dashboard/widgets";
import { issueFieldIcon } from "@/features/issues/field-icons";
import {
  addIssueDivider,
  addIssueWidget,
  canGroupIssueLayoutField,
  createIssuePropertyGroup,
  createIssueTabs,
  DEFAULT_ISSUE_LAYOUT,
  ISSUE_WIDGET_BACKGROUNDS,
  type IssueLayout,
  type IssueLayoutField,
  type IssueWidgetBackground,
  type IssueWidgetSize,
  isIssueDivider,
  isIssueLayoutFieldVisible,
  isIssueLayoutTab,
  issueBaseField,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
  issueLayoutTabGroups,
  issueShownAccent,
  issueWidgetColorParts,
  restoreIssueLayoutField,
  updateIssuePropertyGroup,
  updateIssueTabGroup,
  updateIssueWidget,
} from "@/features/issues/issue-layout";
import {
  defaultIssueRowView,
  hasIssueWidgetView,
  ISSUE_BANNER_WARNINGS,
  ISSUE_BLOCKER_VIEWS,
  ISSUE_LIST_STYLES,
  ISSUE_WIDGET_VIEWS,
  type IssueBannerWarning,
  type IssueBlockerView,
  type IssueListStyle,
  type IssueWidgetConfig,
  type IssueWidgetShow,
  type IssueWidgetView,
  isIssueAddedField,
  isIssueNoticeField,
  isIssueRowWidget,
  issueInsightOf,
} from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import type { IssueDetail } from "@/types";
import issueStyles from "../../issueDetail.module.scss";
import { IssueShowControl } from "../IssueShowControl";
import { IssueWidgetPreview } from "./IssueWidgetPreview";
import { COMPOSED, type Entry } from "./issueWidgetEntries";
import styles from "./issueWidgetPanel.module.scss";

interface Props {
  entry: Entry;
  layout: IssueLayout;
  /** The stored one: a hidden field returns to its place and look there. */
  saved?: IssueLayout;
  visibleFields: Set<DetailFieldKey>;
  issue: IssueDetail;
  /** A filled one, for added widgets. */
  sample: IssueDetail;
  data: IssueComposerData;
  /** Applies the change; `added` is the widget to bring into view. */
  onAdd: (
    update: (draft: IssueLayout) => IssueLayout,
    added: IssueLayoutField,
  ) => void;
  /** Added: back to the cards. */
  onDone: () => void;
  back: () => void;
}

/**
 * One kind of widget in detail, in the add panel: its sizes as previews to
 * pick from, how it shows (view, list, background) where it has a choice,
 * and — for a group or tabs — what goes into it.
 */
export function IssueWidgetDetail({
  entry,
  layout,
  saved,
  visibleFields,
  issue,
  sample,
  data,
  onAdd,
  onDone,
  back,
}: Props) {
  const t = useTranslations();
  const [size, setSize] = useState<IssueWidgetSize>(entry.initialSize);
  // Left unchosen, a row widget has its own default view (a notice a banner).
  const [chosenView, setView] = useState<IssueBlockerView>();
  const [warn, setWarn] = useState<IssueBannerWarning>("both");
  const [listStyle, setListStyle] = useState<IssueListStyle>("modern");
  const [chosenBackground, setBackground] = useState<IssueWidgetBackground>();
  /** In the order they were picked: that is the order they appear in. */
  const [picked, setPicked] = useState<IssueLayoutField[]>([]);
  /** Its own name and colour, if it gets any. */
  const [title, setTitle] = useState("");
  const [show, setShow] = useState<IssueWidgetShow>();
  /** Standard or card, for the widgets that are no card or banner by nature. */
  const [plainView, setPlainView] = useState<IssueWidgetView>("standard");
  const [colors, setColors] = useState<
    Partial<Record<ColorPart, PartColor | undefined>>
  >({});

  const visible = (field: IssueLayoutField) =>
    isIssueLayoutFieldVisible(field, visibleFields);
  const builtin = DEFAULT_ISSUE_LAYOUT.fields
    .map(({ field }) => field)
    .filter(visible);
  const name = (field: IssueLayoutField) => t(issueLayoutFieldMessage(field));

  const { composed, field } = entry;
  const view = chosenView ?? defaultIssueRowView(field ?? "");
  const notice = !!field && isIssueNoticeField(field);
  // The card starts with its gradient, the banner with a quiet tint, the
  // list like any widget.
  const background =
    chosenBackground ??
    (isIssueRowWidget(field ?? "")
      ? ({ card: "gradient", banner: "tint", list: "none" } as const)[view]
      : // A widget turned into a card starts with the card's gradient.
        plainView === "card"
        ? "gradient"
        : "none");
  // What was picked, without the parts that were cleared again.
  const definedColors = Object.fromEntries(
    Object.entries(colors).filter(([, color]) => color),
  ) as Partial<Record<ColorPart, PartColor>>;
  const painted = background !== "none";
  const hasBackground = !!field && !composed && !isIssueDivider(field);
  const colorList: ColorPart[] = field
    ? [
        "accent",
        ...(hasBackground && painted ? (["backgroundColor"] as const) : []),
        ...(hasBackground && background === "gradient"
          ? (["gradientColor"] as const)
          : []),
        ...issueWidgetColorParts(field),
      ]
    : [];
  const ready = composed
    ? picked.length >= COMPOSED[composed].min
    : !entry.taken;
  const choices = composed
    ? [
        ...builtin,
        ...layout.fields
          .map(({ field }) => field)
          .filter((field) => !builtin.includes(field)),
      ].filter(
        (field) =>
          field !== "title" &&
          visible(field) &&
          issueLayoutFieldKind(field) === COMPOSED[composed].kind &&
          (composed === "group" || canGroupIssueLayoutField(field)),
      )
    : [];

  function add(chosen: IssueWidgetSize) {
    if (!ready) return;
    if (composed === "group") {
      onAdd((draft) => {
        const next = createIssuePropertyGroup(draft, picked, saved);
        const id = next.fields.find((e) => e.field === picked[0])?.group;
        return id ? updateIssuePropertyGroup(next, id, { size: chosen }) : next;
      }, picked[0]);
    } else if (composed === "tabs") {
      onAdd((draft) => {
        const next = createIssueTabs(draft, picked, saved);
        const region = next.fields.find((e) => e.field === picked[0])?.region;
        const group = issueLayoutTabGroups(next).find(
          ({ tabs }) =>
            region && isIssueLayoutTab(region) && tabs.includes(region),
        );
        return group
          ? updateIssueTabGroup(next, group.id, { size: chosen })
          : next;
      }, picked[0]);
    } else if (field) {
      onAdd((draft) => {
        const next =
          entry.id === "divider"
            ? addIssueDivider(draft, "main")
            : issueBaseField(field) === field && !isIssueAddedField(field)
              ? // The field itself: back where it was, with its own look.
                // A further one is a widget added at the end.
                restoreIssueLayoutField(draft, field, saved)
              : addIssueWidget(draft, field);
        // What differs from the defaults: the card and the modern list.
        const content: IssueWidgetConfig = {
          ...(view !== defaultIssueRowView(field) && { view }),
          ...(listStyle === "classic" &&
            !notice &&
            view !== "banner" && { list: listStyle }),
          ...(issueInsightOf(field) === "blockers" &&
            view === "banner" &&
            warn !== "both" && { warn }),
        };
        const config: IssueWidgetConfig = {
          ...(isIssueRowWidget(field) && content),
          ...(!isIssueRowWidget(field) &&
            hasIssueWidgetView(field) &&
            plainView === "card" && { view: "card" }),
          ...(show && { show }),
        };
        return updateIssueWidget(next, field, {
          size: chosen,
          // Only what was set: a restored widget keeps its stored look.
          ...(title.trim() && { title: title.trim() }),
          ...definedColors,
          ...((isIssueRowWidget(field) ||
            chosenBackground ||
            plainView === "card") && {
            // Standard is the default, so it isn't stored.
            background: background === "none" ? undefined : background,
          }),
          // The card is the default view, so it isn't stored either.
          ...(Object.keys(config).length > 0 && { config }),
        });
      }, field);
    } else return;
    onDone();
  }

  /** What the entry looks like in `shownSize`. */
  function preview(shownSize: IssueWidgetSize) {
    const common = { issue, sample, data };
    if (!composed)
      return field ? (
        <IssueWidgetPreview
          {...common}
          field={field}
          size={shownSize}
          view={view}
          warn={warn}
          listStyle={listStyle}
          background={background}
          title={title.trim() || undefined}
          look={definedColors}
        />
      ) : null;
    if (!picked.length)
      return (
        <div className={styles.nothing}>
          {t(`issueLayout.pick_${composed}`)}
        </div>
      );
    if (composed === "group")
      return (
        <div
          className={`${issueStyles.issuePropertyGroup} ${widgetStyles.accent}`}
          data-size={shownSize}
          data-orientation="horizontal"
          data-layout-placement="main"
        >
          <div className={issueStyles.issuePropertyGroupList}>
            {picked.map((member) => (
              <IssueWidgetPreview
                {...common}
                key={member}
                field={member}
                size="M"
                grouped
              />
            ))}
          </div>
        </div>
      );
    return (
      <div className={`${issueStyles.comments} ${issueStyles.issueTabGroup}`}>
        <Tabs indicator="top" label={entry.name}>
          {picked.map((member, index) => (
            <Tab key={member} active={index === 0}>
              {name(member)}
            </Tab>
          ))}
        </Tabs>
        <IssueWidgetPreview
          {...common}
          field={picked[0]}
          size="W"
          grouped
          inTab
        />
      </div>
    );
  }

  const narrow =
    !composed && !!field && issueLayoutFieldKind(field) === "property";

  return (
    <PanelDetail
      footer={
        <>
          <Button variant="ghost" onClick={back}>
            {t("widgets.panelBack")}
          </Button>
          <span className={styles.spacer} />
          <Button
            variant="primary"
            icon={<Icon icon="lucide:plus" width={15} />}
            disabled={!ready}
            onClick={() => add(size)}
          >
            {t("widgets.addSized", {
              size: t(`issueLayout.size_${size}`),
            })}
          </Button>
        </>
      }
    >
      {/* How it looks: first, for every widget. */}
      {field &&
        !composed &&
        (isIssueRowWidget(field) || hasIssueWidgetView(field)) && (
          <PanelSection label={t("issueWidgets.view")}>
            {isIssueRowWidget(field) ? (
              <SegmentedControl
                fill
                variant="surface"
                value={view}
                onChange={(next) =>
                  setView(
                    ISSUE_BLOCKER_VIEWS.find((value) => value === next) ??
                      "card",
                  )
                }
                items={ISSUE_BLOCKER_VIEWS.map((value) => ({
                  value,
                  label:
                    notice && value === "list"
                      ? t("issueWidgets.noticeView_list")
                      : t(`issueWidgets.view_${value}`),
                }))}
              />
            ) : (
              <SegmentedControl
                fill
                variant="surface"
                value={plainView}
                onChange={(next) =>
                  setPlainView(next === "card" ? "card" : "standard")
                }
                items={ISSUE_WIDGET_VIEWS.map((value) => ({
                  value,
                  label: t(`issueWidgets.view_${value}`),
                }))}
              />
            )}
          </PanelSection>
        )}

      {/* The picked size, big, as it will look. */}
      <div className={styles.stage}>
        <span
          className={styles.frame}
          data-detail
          data-big
          data-size={size}
          data-narrow={narrow || undefined}
          inert
        >
          {preview(size)}
        </span>
      </div>

      <PanelDesc>
        {entry.hint}
        {entry.taken && ` · ${t("issueWidgets.taken")}`}
      </PanelDesc>

      {field && !composed && (
        <Input
          label={t("issueLayout.title")}
          value={title}
          placeholder={entry.name}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
        />
      )}

      {composed && (
        <PanelSection label={t(`issueLayout.pick_${composed}`)}>
          <div className={styles.picks}>
            {choices.map((choice) => (
              <label key={choice} className={styles.pick}>
                <input
                  type="checkbox"
                  checked={picked.includes(choice)}
                  onChange={(event) =>
                    setPicked((current) =>
                      event.target.checked
                        ? [...current, choice]
                        : current.filter((other) => other !== choice),
                    )
                  }
                />
                <Icon icon={issueFieldIcon(choice)} width={14} />
                {name(choice)}
              </label>
            ))}
          </div>
        </PanelSection>
      )}

      <PanelSection label={t("issueLayout.size")}>
        <PanelChoices
          value={size}
          onChange={setSize}
          options={entry.sizes.map((s) => ({
            value: s,
            label: t(`issueLayout.size_${s}`),
            node: (
              <span
                className={styles.frame}
                data-detail
                data-size={s}
                data-narrow={narrow || undefined}
                inert
              >
                {preview(s)}
              </span>
            ),
          }))}
        />
      </PanelSection>

      {hasBackground && (
        <PanelSection label={t("issueLayout.background")}>
          <SegmentedControl
            fill
            variant="surface"
            value={background}
            onChange={(next) =>
              setBackground(ISSUE_WIDGET_BACKGROUNDS.find((bg) => bg === next))
            }
            items={ISSUE_WIDGET_BACKGROUNDS.map((bg) => ({
              value: bg,
              label: t(`issueLayout.bg_${bg}`),
            }))}
          />
        </PanelSection>
      )}

      {field && !composed && (
        <ColorParts
          parts={colorList}
          value={colors}
          accentFallback={issueShownAccent(background)}
          onChange={(part, color) =>
            setColors((current) => ({ ...current, ...colorPatch(part, color) }))
          }
        />
      )}

      {/* What is rarely needed: when it shows, the list's look, the banner's
          warning. */}
      {field && !composed && !isIssueDivider(field) && (
        <details className={styles.more}>
          <summary>{t("widgets.moreOptions")}</summary>
          <div className={styles.moreBody}>
            <IssueShowControl
              className={styles.showControl}
              legendClassName={styles.showLegend}
              value={show}
              onChange={setShow}
            />
            {isIssueRowWidget(field) && !notice && view !== "banner" && (
              <PanelSection label={t("issueWidgets.listView")}>
                <SegmentedControl
                  fill
                  variant="surface"
                  value={listStyle}
                  onChange={(next) =>
                    setListStyle(
                      ISSUE_LIST_STYLES.find((value) => value === next) ??
                        "modern",
                    )
                  }
                  items={ISSUE_LIST_STYLES.map((value) => ({
                    value,
                    label: t(`issueWidgets.list_${value}`),
                  }))}
                />
              </PanelSection>
            )}
            {issueInsightOf(field) === "blockers" && view === "banner" && (
              <PanelSection label={t("issueWidgets.warn")}>
                <SegmentedControl
                  fill
                  variant="surface"
                  value={warn}
                  onChange={(next) =>
                    setWarn(
                      ISSUE_BANNER_WARNINGS.find((value) => value === next) ??
                        "both",
                    )
                  }
                  items={ISSUE_BANNER_WARNINGS.map((value) => ({
                    value,
                    label: t(`issueWidgets.warn_${value}`),
                  }))}
                />
              </PanelSection>
            )}
          </div>
        </details>
      )}
    </PanelDetail>
  );
}
