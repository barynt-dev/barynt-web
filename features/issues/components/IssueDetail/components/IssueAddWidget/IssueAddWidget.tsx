"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { Tab, Tabs } from "@/components/ui/layout/Tabs/Tabs";
import widgetStyles from "@/features/dashboard/components/Widget/widget.module.scss";
import gallery from "@/features/dashboard/components/WidgetGallery/widgetGallery.module.scss";
import {
  ADDED_ICONS,
  DIVIDER_ICON,
  issueFieldIcon,
} from "@/features/issues/field-icons";
import {
  addIssueDivider,
  addIssueWidget,
  canGroupIssueLayoutField,
  createIssuePropertyGroup,
  createIssueTabs,
  DEFAULT_ISSUE_LAYOUT,
  defaultIssueWidgetSize,
  ISSUE_PROPERTY_GROUP_SIZES,
  ISSUE_TAB_GROUP_SIZES,
  ISSUE_WIDGET_BACKGROUNDS,
  type IssueLayout,
  type IssueLayoutField,
  type IssueWidgetBackground,
  type IssueWidgetSize,
  isIssueLayoutFieldVisible,
  isIssueLayoutTab,
  issueLayoutFieldKind,
  issueLayoutFieldMessage,
  issueLayoutTabGroups,
  issueWidgetSizes,
  nextIssueCustomField,
  nextIssueDivider,
  restoreIssueLayoutField,
  updateIssuePropertyGroup,
  updateIssueTabGroup,
  updateIssueWidget,
} from "@/features/issues/issue-layout";
import {
  defaultIssueRowView,
  ISSUE_BANNER_WARNINGS,
  ISSUE_BLOCKER_VIEWS,
  ISSUE_CUSTOM_KINDS,
  ISSUE_INSIGHTS,
  ISSUE_LIST_STYLES,
  ISSUE_RETIRED_KINDS,
  type IssueBannerWarning,
  type IssueBlockerView,
  type IssueListStyle,
  type IssueWidgetConfig,
  isIssueAddedField,
  isIssueNoticeField,
  isIssueRowWidget,
} from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import type { IssueDetail } from "@/types";
import issueStyles from "../../issueDetail.module.scss";
import { IssueWidgetPreview } from "./IssueWidgetPreview";
import styles from "./issueAddWidget.module.scss";
import { sampleIssue } from "./sampleIssue";

interface Props {
  /** The layout as it is when the window opens. */
  layout: IssueLayout;
  /** The stored one: a hidden field returns to its place and look there. */
  saved?: IssueLayout;
  visibleFields: Set<DetailFieldKey>;
  issue: IssueDetail;
  data: IssueComposerData;
  sheet: boolean;
  /** Applies the change; `added` is the widget to bring into view. */
  onAdd: (
    update: (draft: IssueLayout) => IssueLayout,
    added: IssueLayoutField,
  ) => void;
  close: () => void;
}

/** What has to be put together before it can be added. */
const COMPOSED = {
  group: { icon: "lucide:layers", kind: "property", min: 1 },
  tabs: { icon: "lucide:panel-top", kind: "content", min: 2 },
} as const;
type Composed = keyof typeof COMPOSED;

const GROUPS = ["structure", "issue", "own", "hidden"] as const;

/** One kind on the left; the right side shows and adds it. */
interface Entry {
  id: string;
  group: (typeof GROUPS)[number];
  icon: string;
  name: string;
  hint: string;
  sizes: IssueWidgetSize[];
  initialSize: IssueWidgetSize;
  /** The widget it would add; unset for the composed ones. */
  field?: IssueLayoutField;
  composed?: Composed;
  /** Already there, or no room for another. */
  taken?: boolean;
}

/**
 * "Add widget", as on the dashboard: the kinds on the left, the chosen one
 * on the right in every size it offers. A click on a preview adds it so.
 */
export function IssueAddWidget({
  layout,
  saved,
  visibleFields,
  issue,
  data,
  sheet,
  onAdd,
  close,
}: Props) {
  const t = useTranslations();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("divider");
  const [size, setSize] = useState<IssueWidgetSize>("W");
  // Left unchosen, a row widget has its own default view (a notice a banner).
  const [chosenView, setView] = useState<IssueBlockerView>();
  const [warn, setWarn] = useState<IssueBannerWarning>("both");
  const [listStyle, setListStyle] = useState<IssueListStyle>("modern");
  const [chosenBackground, setBackground] = useState<IssueWidgetBackground>();
  /** In the order they were picked: that is the order they appear in. */
  const [picked, setPicked] = useState<IssueLayoutField[]>([]);
  const [sample] = useState(() =>
    sampleIssue(
      issue,
      data,
      ([0, 1, 2, 3, 4, 5] as const).map((i) => t(`widgets.sampleTitle_${i}`)),
    ),
  );

  const visible = (field: IssueLayoutField) =>
    isIssueLayoutFieldVisible(field, visibleFields);
  const builtin = DEFAULT_ISSUE_LAYOUT.fields
    .map(({ field }) => field)
    .filter(visible);
  const present = new Set(layout.fields.map(({ field }) => field));
  const name = (field: IssueLayoutField) => t(issueLayoutFieldMessage(field));

  const widget = (
    id: string,
    group: Entry["group"],
    field: IssueLayoutField,
    rest: Pick<Entry, "icon" | "name" | "hint" | "taken">,
  ): Entry => ({
    id,
    group,
    field,
    sizes: issueWidgetSizes(field),
    initialSize: defaultIssueWidgetSize(field),
    ...rest,
  });

  const divider = nextIssueDivider(layout);
  const entries: Entry[] = [
    widget("divider", "structure", divider ?? "divider-1", {
      icon: DIVIDER_ICON,
      name: t("issueLayout.divider"),
      hint: t("issueLayout.hint_divider"),
      taken: !divider,
    }),
    ...(Object.keys(COMPOSED) as Composed[]).map(
      (key): Entry => ({
        id: key,
        group: "structure",
        composed: key,
        icon: COMPOSED[key].icon,
        name: t(`issueLayout.add_${key}`),
        hint: t(`issueLayout.hint_${key}`),
        sizes:
          key === "group" ? ISSUE_PROPERTY_GROUP_SIZES : ISSUE_TAB_GROUP_SIZES,
        initialSize: "W",
      }),
    ),
    ...ISSUE_INSIGHTS.filter(visible).map((field) =>
      widget(field, "issue", field, {
        icon: ADDED_ICONS[field],
        name: name(field),
        hint: t(`issueWidgets.hint_${field}`),
        taken: present.has(field),
      }),
    ),
    ...ISSUE_CUSTOM_KINDS.filter(
      (kind) => !ISSUE_RETIRED_KINDS.includes(kind),
    ).map((kind) => {
      const field = nextIssueCustomField(layout, kind);
      return widget(kind, "own", field ?? `${kind}-1`, {
        icon: ADDED_ICONS[kind],
        name: t(`issueWidgets.name_${kind}`),
        hint: t(`issueWidgets.hint_${kind}`),
        taken: !field,
      });
    }),
    ...builtin
      .filter((field) => !present.has(field))
      .map((field) =>
        widget(field, "hidden", field, {
          icon: issueFieldIcon(field),
          name: name(field),
          hint: t("issueWidgets.hint_hidden"),
        }),
      ),
  ];
  const entry = entries.find(({ id }) => id === selected) ?? entries[0];
  const needle = query.trim().toLowerCase();
  const shown = entries.filter(
    (e) =>
      !needle ||
      e.name.toLowerCase().includes(needle) ||
      e.hint.toLowerCase().includes(needle),
  );

  const choose = (next: Entry) => {
    setSelected(next.id);
    setSize(next.initialSize);
    setPicked([]);
    setView(undefined);
    setBackground(undefined);
  };

  const { composed, field } = entry;
  const view = chosenView ?? defaultIssueRowView(field ?? "");
  const notice = !!field && isIssueNoticeField(field);
  // The card starts with its gradient, the banner with a quiet tint, the
  // list like any widget.
  const background =
    chosenBackground ??
    ({ card: "gradient", banner: "tint", list: "none" } as const)[view];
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
            : entry.group === "hidden"
              ? restoreIssueLayoutField(draft, field, saved)
              : isIssueAddedField(field)
                ? addIssueWidget(draft, field)
                : draft;
        // What differs from the defaults: the card and the modern list.
        const content: IssueWidgetConfig = {
          ...(view !== defaultIssueRowView(field) && { view }),
          ...(listStyle === "classic" &&
            !notice &&
            view !== "banner" && { list: listStyle }),
          ...(field === "blockers" &&
            view === "banner" &&
            warn !== "both" && { warn }),
        };
        return updateIssueWidget(next, field, {
          size: chosen,
          ...(isIssueRowWidget(field) && {
            // Standard is the default, so it isn't stored.
            background: background === "none" ? undefined : background,
            // The card is the default view, so it isn't stored either.
            ...(Object.keys(content).length > 0 && { config: content }),
          }),
        });
      }, field);
    }
    close();
  }

  /** What the chosen entry looks like in `shownSize`. */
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

  return (
    <Modal
      width={1180}
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      {sheet ? (
        <SheetHeader
          title={t("issueLayout.restore")}
          onClose={close}
          closeLabel={t("actions.cancel")}
        />
      ) : (
        <ModalHeader
          title={t("issueLayout.restore")}
          leading={<Icon icon="lucide:layout-dashboard" width={16} />}
          onClose={close}
          closeLabel={t("actions.cancel")}
        />
      )}

      <ModalBody ref={bodyRef} className={`${gallery.body} ${styles.body}`}>
        <nav className={gallery.side} aria-label={t("widgets.kinds")}>
          <div className={gallery.search}>
            <Input
              variant="search"
              value={query}
              placeholder={t("widgets.searchWidgets")}
              aria-label={t("widgets.searchWidgets")}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {GROUPS.map((group) => {
            const inGroup = shown.filter((e) => e.group === group);
            return (
              inGroup.length > 0 && (
                <div key={group} className={gallery.group}>
                  <span className={gallery.groupLabel}>
                    {t(`issueWidgets.group_${group}`)}
                  </span>
                  {inGroup.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className={gallery.kind}
                      aria-current={e.id === entry.id || undefined}
                      onClick={() => choose(e)}
                    >
                      <span className={gallery.kindIcon}>
                        <Icon icon={e.icon} width={14} />
                      </span>
                      <span className={gallery.kindName}>{e.name}</span>
                      {e.taken && (
                        <Icon
                          icon="lucide:check"
                          width={13}
                          className={gallery.kindMeta}
                          aria-label={t("issueWidgets.taken")}
                        />
                      )}
                    </button>
                  ))}
                </div>
              )
            );
          })}
        </nav>

        <section className={gallery.preview} aria-live="polite">
          <div>
            <h3 className={gallery.previewTitle}>{entry.name}</h3>
            <p className={gallery.previewDesc}>
              {entry.hint}
              {entry.taken && ` · ${t("issueWidgets.taken")}`}
            </p>
          </div>
          {field && isIssueRowWidget(field) && (
            <fieldset className={styles.picks}>
              <legend>{t("issueWidgets.view")}</legend>
              <SegmentedControl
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
            </fieldset>
          )}
          {field && isIssueRowWidget(field) && !notice && view !== "banner" && (
            <fieldset className={styles.picks}>
              <legend>{t("issueWidgets.listView")}</legend>
              <SegmentedControl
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
            </fieldset>
          )}
          {field === "blockers" && view === "banner" && (
            <fieldset className={styles.picks}>
              <legend>{t("issueWidgets.warn")}</legend>
              <SegmentedControl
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
            </fieldset>
          )}
          {field && isIssueRowWidget(field) && (
            <fieldset className={styles.picks}>
              <legend>{t("issueLayout.background")}</legend>
              <SegmentedControl
                variant="surface"
                value={background}
                onChange={(next) =>
                  setBackground(
                    ISSUE_WIDGET_BACKGROUNDS.find((bg) => bg === next),
                  )
                }
                items={ISSUE_WIDGET_BACKGROUNDS.map((bg) => ({
                  value: bg,
                  label: t(`issueLayout.bg_${bg}`),
                }))}
              />
            </fieldset>
          )}
          {composed && (
            <fieldset className={styles.picks}>
              <legend>{t(`issueLayout.pick_${composed}`)}</legend>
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
            </fieldset>
          )}
          <fieldset className={styles.sizes} aria-label={t("issueLayout.size")}>
            {entry.sizes.map((s) => (
              <div
                key={s}
                className={styles.choice}
                data-size={s}
                data-narrow={
                  (!!field && issueLayoutFieldKind(field) === "property") ||
                  undefined
                }
                data-selected={s === size || undefined}
              >
                {/* The widget holds buttons and links of its own, so the
                    one that adds it lies over it instead of around it. */}
                <div className={styles.frame} inert>
                  {preview(s)}
                </div>
                <button
                  type="button"
                  className={styles.cover}
                  disabled={!ready}
                  aria-pressed={s === size}
                  aria-label={t("widgets.addSized", {
                    size: t(`issueLayout.size_${s}`),
                  })}
                  onClick={() => add(s)}
                  onFocus={() => setSize(s)}
                />
                <span className={gallery.sizeLabel}>
                  {t(`issueLayout.size_${s}`)}
                </span>
              </div>
            ))}
          </fieldset>
        </section>
      </ModalBody>

      <ModalFooter>
        <span className={gallery.footSpacer} />
        <Button variant="ghost" onClick={close}>
          {t("actions.cancel")}
        </Button>
        <Button
          variant="primary"
          icon={<Icon icon="lucide:plus" width={15} />}
          disabled={!ready}
          onClick={() => add(size)}
        >
          {t("widgets.addSized", { size: t(`issueLayout.size_${size}`) })}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
