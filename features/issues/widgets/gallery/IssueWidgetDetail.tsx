"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { Tab, Tabs } from "@/components/ui/layout/Tabs/Tabs";
import type { IssueComposerData } from "@/features/issues/types";
import { issueFieldIcon } from "@/features/issues/widgets/model/field-icons";
import {
  addIssueDivider,
  addIssueWidget,
  canGroupIssueLayoutField,
  copyIssueLayoutFields,
  createIssuePropertyGroup,
  createIssueTabs,
  DEFAULT_ISSUE_FIELDS,
  ISSUE_LAYOUT_TAB_NAME_MAX,
  type IssueLayout,
  type IssueLayoutField,
  type IssueLayoutTab,
  type IssueWidgetBackground,
  type IssueWidgetLook,
  type IssueWidgetSize,
  isIssueDivider,
  isIssueLayoutFieldVisible,
  isIssueLayoutTab,
  issueBaseField,
  issueLayoutFieldKind,
  issueLayoutTabGroups,
  issueTabGroupDefaultIcons,
  issueWidgetColorParts,
  renameIssueLayoutTab,
  restoreIssueLayoutField,
  updateIssuePropertyGroup,
  updateIssueTabGroup,
  updateIssueWidget,
} from "@/features/issues/widgets/model/issue-layout";
import {
  defaultIssueRowView,
  ISSUE_BLOCKER_VIEWS,
  type IssueWidgetConfig,
  type IssueWidgetShow,
  isIssueAddedField,
  isIssueCardWidget,
  isIssueRowWidget,
  issueAddedKind,
  issueInsightOf,
  issueListStyle,
} from "@/features/issues/widgets/model/issue-widgets";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import { backgroundProps, type PartColor } from "@/features/widgets/appearance";
import appearanceStyles from "@/features/widgets/appearance.module.scss";
import { WidgetMoreOptions } from "@/features/widgets/edit/AppearanceControls";
import {
  PanelChoices,
  PanelDesc,
  PanelDetail,
  type PanelDetailApi,
  type PanelDrag,
  PanelSection,
} from "@/features/widgets/gallery/WidgetPanel";
import { Link } from "@/i18n/navigation";
import { projectSettingsPath } from "@/lib/nav";
import type { IssueDetail } from "@/types";
import issueStyles from "../../detail/issueDetail.module.scss";
import type { IncomingIssueWidget } from "../edit/issueWidgetDrop";
import { issueFieldName } from "../model/field-names";
import {
  type GroupLookValue,
  IssueGroupLook,
  IssueTabLook,
  type TabLookValue,
} from "../settings/IssueGroupLook";
import { IssueLookSettings } from "../settings/IssueLookSettings";
import { IssueMemberList } from "../settings/IssueMemberList";
import { IssueShowControl } from "../settings/IssueShowControl";
import {
  type IssueContentPart,
  IssueWidgetContent,
  type IssueWidgetContentKind,
} from "../settings/IssueWidgetContent";
import settingsStyles from "../settings/issueWidgetSettings.module.scss";
import { IssueWidgetPreview } from "./IssueWidgetPreview";
import {
  COMPOSED,
  type Entry,
  issueGroupWidgetChoices,
} from "./issueWidgetEntries";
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
    incoming?: IncomingIssueWidget,
  ) => void;
  /** Added: back to the cards. */
  onDone: () => void;
  back: () => void;
  /** Pulls the preview out onto the issue (`PanelDetailApi.drag`). */
  drag?: PanelDetailApi["drag"];
  /** The issue's side of such a pull. */
  onDragOut?: (incoming: IncomingIssueWidget) => PanelDrag | null;
  /** Switches a field the project has off back on; unset without the
   *  right to. */
  switchFieldOn?: (field: DetailFieldKey) => Promise<boolean>;
}

/**
 * What adding one widget does — from its detail with what was set there, or
 * from a card pulled out onto the issue, as it comes.
 */
export function issueWidgetAdding(
  field: IssueLayoutField,
  saved: IssueLayout | undefined,
  settings: {
    size: IssueWidgetSize;
    title?: string;
    look?: IssueWidgetLook;
    background?: IssueWidgetBackground;
    /** The background was picked, not left to the view. */
    chosen?: boolean;
    config?: IssueWidgetConfig;
  },
) {
  const divider = isIssueDivider(field);
  const stored =
    settings.background === "none" ? undefined : settings.background;
  const title = settings.title?.trim();
  const config = settings.config ?? {};
  return (draft: IssueLayout) => {
    const next = divider
      ? addIssueDivider(draft, "main")
      : issueBaseField(field) === field && !isIssueAddedField(field)
        ? // The field itself: back where it was, with its own look.
          // A further one is a widget added at the end.
          restoreIssueLayoutField(draft, field, saved)
        : addIssueWidget(draft, field);
    return updateIssueWidget(next, field, {
      size: settings.size,
      // Only what was set: a restored widget keeps its stored look.
      ...(title && { title }),
      ...settings.look,
      ...(!divider &&
        (settings.chosen || stored) && {
          // Standard is the default, so it isn't stored.
          background: stored,
        }),
      ...(Object.keys(config).length > 0 && { config }),
    });
  };
}

/** The colour a widget draws its card in without a chosen accent. */
function cardColor(field: IssueLayoutField): PartColor {
  const insight = issueInsightOf(field);
  if (insight === "blockers") return "orange";
  if (insight === "parent" || issueBaseField(field) === "subIssues")
    return "teal";
  return "blue";
}

/** Only what is set: a cleared choice is `undefined`. */
function defined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}

/**
 * One kind of widget in detail, in the add panel — with every setting the
 * widget has, in the settings window's order: how it shows, a preview, its
 * name and what it holds, its size and colours; what is rarely needed is
 * folded away under "More options".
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
  drag,
  onDragOut,
  switchFieldOn,
}: Props) {
  const t = useTranslations();
  const project = data.projects.find((each) => each.id === issue.project);
  /** The project's own list of fields, for all of them at once. */
  const fieldsHref =
    project && projectSettingsPath(data.workspaceId, project.slug, "fields");
  /** Switching the field on in the project is under way. */
  const [switching, setSwitching] = useState(false);
  const [size, setSize] = useState<IssueWidgetSize>(entry.initialSize);
  /** The background explicitly picked in the add panel. */
  const [chosenBackground, setBackground] = useState<IssueWidgetBackground>();
  /** In the order they were picked: that is the order they appear in. */
  const [picked, setPicked] = useState<IssueLayoutField[]>([]);
  /** The widget's content settings — view, shape, text … */
  const [content, setContent] = useState<IssueWidgetConfig>({});
  /** Its own name, if it gets one. */
  const [title, setTitle] = useState("");
  const [show, setShow] = useState<IssueWidgetShow>();
  /** A property group's own settings; its orientation only as chosen. */
  const [groupLook, setGroupLook] = useState<Partial<GroupLookValue>>({});
  /** A tab group's bar, and the names its tabs get. */
  const [tabLook, setTabLook] = useState<Partial<TabLookValue>>({});
  const [tabNames, setTabNames] = useState<Record<string, string>>({});
  const [colors, setColors] = useState<IssueWidgetLook>({});

  const visible = (field: IssueLayoutField) =>
    isIssueLayoutFieldVisible(field, visibleFields);
  const builtin = DEFAULT_ISSUE_FIELDS.filter(visible);
  const name = (field: IssueLayoutField) =>
    issueFieldName(t, field, data.customFields);

  const { composed } = entry;
  const field = composed ? undefined : entry.field;
  const divider = !!field && isIssueDivider(field);
  const row = !!field && isIssueRowWidget(field);
  const contentConfig = defined(content);
  /** What its settings are drawn for. */
  const kind: IssueWidgetContentKind | undefined = !field
    ? undefined
    : divider
      ? "divider"
      : isIssueAddedField(field)
        ? issueAddedKind(field)
        : (issueBaseField(field) as IssueWidgetContentKind);
  const view =
    ISSUE_BLOCKER_VIEWS.find((value) => value === content.view) ??
    defaultIssueRowView(field ?? "");
  const card: PartColor | undefined = composed
    ? composed === "group" && groupLook.view === "card"
      ? "blue"
      : undefined
    : field && isIssueCardWidget(field, content)
      ? cardColor(field)
      : undefined;
  const restoredBackground = field
    ? saved?.fields.find((entry) => entry.field === field)?.background
    : undefined;
  const background = chosenBackground ?? restoredBackground ?? "none";
  const stored = background === "none" ? undefined : background;
  const look = defined(colors);

  // Where the group lands decides how it lines up, unless chosen.
  const groupOrientation =
    groupLook.orientation ??
    (layout.fields.find((e) => e.field === picked[0])?.region === "sidebar"
      ? "vertical"
      : "horizontal");
  const groupValue: GroupLookValue = {
    ...groupLook,
    orientation: groupOrientation,
  };
  const changeGroup = (patch: Partial<GroupLookValue>) =>
    setGroupLook((current) => ({ ...current, ...patch }));
  const tabIconsByDefault = issueTabGroupDefaultIcons(
    picked.map((member) => `tab:${member}` as IssueLayoutTab),
  );
  const tabValue: TabLookValue = {
    ...tabLook,
    icons: tabLook.icons ?? (tabIconsByDefault ? "shown" : "hidden"),
  };
  const changeTabs = (patch: Partial<TabLookValue>) =>
    setTabLook((current) => ({ ...current, ...patch }));
  const changeContent = (patch: IssueWidgetConfig) =>
    setContent((current) => ({ ...current, ...patch }));

  const ready = composed
    ? picked.length >= COMPOSED[composed].min
    : !entry.taken;
  const choices =
    composed === "group"
      ? issueGroupWidgetChoices(layout, visibleFields, data.customFields)
      : composed === "tabs"
        ? [
            ...new Set([
              ...builtin,
              ...layout.fields.map(({ field }) => field),
            ]),
          ].filter(
            (field) =>
              field !== "title" &&
              visible(field) &&
              canGroupIssueLayoutField(field),
          )
        : [];

  /** What adding it in `chosen` does, with everything set here. */
  function adding(chosen: IssueWidgetSize): IncomingIssueWidget | undefined {
    if (!ready) return;
    // What is on the page already comes as a copy; the original stays.
    // `layout` is what the change applies to, so the copies' ids match.
    const first = copyIssueLayoutFields(layout, picked).fields[0];
    if (composed === "group")
      return {
        field: first,
        composed,
        fit: !groupLook.orientation,
        size: chosen,
        update: (draft) => {
          const copied = copyIssueLayoutFields(draft, picked);
          const next = createIssuePropertyGroup(
            copied.layout,
            copied.fields,
            saved,
          );
          const id = next.fields.find(
            (e) => e.field === copied.fields[0],
          )?.group;
          return id
            ? updateIssuePropertyGroup(next, id, {
                ...defined(groupLook),
                size: chosen,
                ...(title.trim() && { title: title.trim() }),
                ...(stored && { background: stored }),
                ...look,
              })
            : next;
        },
      };
    if (composed === "tabs")
      return {
        field: first,
        composed,
        size: chosen,
        update: (draft) => {
          const copied = copyIssueLayoutFields(draft, picked);
          let next = createIssueTabs(copied.layout, copied.fields, saved);
          const tabOf = (member: IssueLayoutField) => {
            const region = next.fields.find((e) => e.field === member)?.region;
            return region && isIssueLayoutTab(region) ? region : undefined;
          };
          picked.forEach((member, index) => {
            const tab = tabOf(copied.fields[index]);
            if (tab && tabNames[member]?.trim())
              next = renameIssueLayoutTab(next, tab, tabNames[member]);
          });
          const firstTab = tabOf(copied.fields[0]);
          const group = issueLayoutTabGroups(next).find(
            ({ tabs }) => !!firstTab && tabs.includes(firstTab),
          );
          return group
            ? updateIssueTabGroup(next, group.id, {
                size: chosen,
                ...defined({ style: tabLook.style, stretch: tabLook.stretch }),
                // Only when it differs from what the bar does anyway.
                ...(tabLook.icons &&
                  tabLook.icons !==
                    (tabIconsByDefault ? "shown" : "hidden") && {
                    icons: tabLook.icons,
                  }),
                ...(stored && { background: stored }),
                ...look,
              })
            : next;
        },
      };
    if (field)
      return {
        field,
        size: chosen,
        update: issueWidgetAdding(field, saved, {
          size: chosen,
          title,
          look,
          background,
          chosen: !!chosenBackground,
          config: { ...contentConfig, ...(show && { show }) },
        }),
      };
  }

  /**
   * A field the project has off: switched on for the whole project, and
   * put into the layout where it belongs — unless it is there already,
   * kept while it was off, and then simply shows again.
   */
  async function switchOn() {
    const off = entry.off;
    if (!off || !field || !switchFieldOn || switching) return;
    setSwitching(true);
    const on = await switchFieldOn(off);
    setSwitching(false);
    if (!on) return;
    const present = layout.fields.some((each) => each.field === field);
    const next = present ? undefined : adding(size);
    onAdd(next?.update ?? ((draft) => draft), field, next);
    onDone();
  }

  function add(chosen: IssueWidgetSize) {
    const next = adding(chosen);
    if (!next?.update) return;
    onAdd(next.update, next.field, next);
    onDone();
  }

  /** What the entry looks like in `shownSize`. */
  function preview(shownSize: IssueWidgetSize) {
    const common = { issue, sample, data };
    if (field)
      return (
        <IssueWidgetPreview
          {...common}
          field={field}
          size={shownSize}
          view={row ? view : undefined}
          warn={content.warn ?? "both"}
          listStyle={issueListStyle(content)}
          background={background}
          title={title.trim() || undefined}
          look={look}
          content={contentConfig}
        />
      );
    if (!composed) return null;
    if (!picked.length)
      return (
        <div className={styles.nothing}>
          {t(`issueLayout.pick_${composed}`)}
        </div>
      );
    if (composed === "group") {
      const card = groupLook.view === "card";
      return (
        <div
          className={`${issueStyles.issuePropertyGroup} ${appearanceStyles.accent}${card ? ` ${issueStyles.relationCard}` : ""}`}
          data-tone={card ? "widget" : undefined}
          data-size={shownSize}
          data-view={groupLook.view}
          data-accent={look.accent}
          data-bg={stored}
          {...backgroundProps(look, stored)}
          data-title-color={look.titleColor}
          data-icon-color={look.iconColor}
          data-text-color={look.textColor}
          data-orientation={groupOrientation}
          data-group-content={
            picked.some(
              (member) => issueLayoutFieldKind(member) === "content",
            ) || undefined
          }
          data-density={
            groupOrientation === "vertical" ? groupLook.density : undefined
          }
          data-columns={
            groupOrientation === "horizontal" ? groupLook.columns : undefined
          }
          data-labels={groupLook.labels}
          data-dividers={groupLook.dividers}
          data-title-divider={
            (!card && !!title.trim() && groupLook.titleDivider) || undefined
          }
          data-layout-placement="main"
        >
          {(title.trim() || groupLook.icon) && (
            <header
              className={
                card
                  ? issueStyles.propertyCardHead
                  : issueStyles.issuePropertyGroupHead
              }
            >
              {groupLook.icon && card && (
                <span
                  className={issueStyles.relationCardTile}
                  aria-hidden="true"
                >
                  <Icon icon={groupLook.icon} width={20} />
                </span>
              )}
              {groupLook.icon && !card && (
                <Icon
                  icon={groupLook.icon}
                  width={15}
                  className={issueStyles.issuePropertyGroupIcon}
                  aria-hidden="true"
                />
              )}
              {title.trim() && (
                <span className={issueStyles.issuePropertyGroupTitle}>
                  {title.trim()}
                </span>
              )}
            </header>
          )}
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
    }
    return (
      <div
        className={`${issueStyles.comments} ${issueStyles.issueTabGroup} ${appearanceStyles.accent}`}
        data-accent={look.accent}
        data-bg={stored}
        {...backgroundProps(look, stored)}
        data-title-color={look.titleColor}
        data-tab-style={tabLook.style}
        data-tab-stretch={tabLook.stretch}
      >
        <Tabs indicator="top" label={entry.name}>
          {picked.map((member, index) => (
            <Tab key={member} active={index === 0}>
              {tabValue.icons === "shown" && (
                <Icon
                  icon={issueFieldIcon(member, data.customFields)}
                  width={14}
                />
              )}
              {tabNames[member]?.trim() || name(member)}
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

  const narrow = !!field && issueLayoutFieldKind(field) === "property";
  const contentPart = (part: IssueContentPart) =>
    kind && (
      <IssueWidgetContent
        kind={kind}
        value={content}
        data={data}
        part={part}
        noFocus
        onChange={changeContent}
      />
    );
  const hasMore = !!composed || (!!field && !divider);

  return (
    <PanelDetail
      footer={
        <>
          <Button variant="ghost" onClick={back}>
            {t("widgets.panelBack")}
          </Button>
          <span className={styles.spacer} />
          {entry.off ? (
            <Button
              variant="primary"
              icon={<Icon icon="lucide:eye" width={15} />}
              disabled={!switchFieldOn || switching}
              onClick={switchOn}
            >
              {t("issueWidgets.switchOn")}
            </Button>
          ) : (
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
          )}
        </>
      }
    >
      {/* How it shows: first, for every widget. */}
      {!entry.off && contentPart("view")}
      {composed === "group" && (
        <IssueGroupLook value={groupValue} set={changeGroup} part="view" />
      )}

      {/* The picked size, big, as it will look — and pulled out onto the
          issue, it goes where it is dropped. */}
      <div
        className={styles.stage}
        data-draggable={
          (!!drag && !!onDragOut && ready && !entry.off) || undefined
        }
        onPointerDown={(event) => {
          // A field the project has off is switched on first.
          const next = entry.off ? undefined : adding(size);
          if (!drag || !onDragOut || !next) return;
          drag(event, () => onDragOut(next));
        }}
      >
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

      {entry.off && (
        <p className={styles.offNotice} role="note">
          <Icon icon="lucide:eye-off" width={16} aria-hidden="true" />
          <span>
            {t(
              switchFieldOn
                ? "issueWidgets.offNotice"
                : "issueWidgets.offNoticeReadOnly",
            )}
            {fieldsHref && (
              <>
                {" "}
                {/* A tab of its own: the layout being arranged stays. */}
                <Link href={fieldsHref} target="_blank" rel="noopener">
                  {t("issueLayout.projectFields")}
                </Link>
              </>
            )}
          </span>
        </p>
      )}

      {/* A field the project has off: switched on, not set up — it comes
          back with the look it had. */}
      {!entry.off && (
        <>
          <PanelDesc>
            {entry.hint}
            {entry.taken && ` · ${t("issueWidgets.taken")}`}
          </PanelDesc>

          {composed !== "tabs" && (
            // Named like the other parts of the panel.
            <div className={settingsStyles.group}>
              <span className={settingsStyles.label} aria-hidden="true">
                {t("issueLayout.title")}
              </span>
              <Input
                aria-label={t("issueLayout.title")}
                value={title}
                placeholder={entry.name}
                maxLength={80}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
          )}

          {/* What it holds: its content, or the group's or the tabs' widgets. */}
          {kind && <div className={styles.content}>{contentPart("main")}</div>}
          {composed && (
            <PanelSection label={t(`issueLayout.pick_${composed}`)}>
              <IssueMemberList
                items={picked.map((member) => ({
                  field: member,
                  name: name(member),
                  icon: issueFieldIcon(member, data.customFields),
                }))}
                addable={choices
                  .filter((choice) => !picked.includes(choice))
                  .map((choice) => ({
                    field: choice,
                    name: name(choice),
                    icon: issueFieldIcon(choice, data.customFields),
                  }))}
                labels={{
                  add: t(`issueLayout.pickAdd_${composed}`),
                  open: (member) => member,
                  up: (member) => t("issueLayout.memberUp", { name: member }),
                  down: (member) =>
                    t("issueLayout.memberDown", { name: member }),
                  remove: (member) =>
                    composed === "group"
                      ? t("issueLayout.memberRemove", { name: member })
                      : t("issueLayout.tabWidgetOut", { name: member }),
                }}
                onOpen={() => {}}
                onAdd={(member) =>
                  setPicked((current) => [
                    ...current,
                    member as IssueLayoutField,
                  ])
                }
                onRemove={(member) =>
                  setPicked((current) =>
                    current.filter((other) => other !== member),
                  )
                }
                onMove={(member, by) =>
                  setPicked((current) => {
                    const index = current.indexOf(member as IssueLayoutField);
                    const to = index + by;
                    if (index < 0 || to < 0 || to >= current.length)
                      return current;
                    const next = [...current];
                    [next[index], next[to]] = [next[to], next[index]];
                    return next;
                  })
                }
              />
            </PanelSection>
          )}
          {composed === "group" && (
            <IssueGroupLook value={groupValue} set={changeGroup} part="main" />
          )}
          {composed === "tabs" && (
            <IssueTabLook value={tabValue} set={changeTabs} part="main" />
          )}

          <PanelSection label={t("issueLayout.size")}>
            <PanelChoices
              value={size}
              onChange={setSize}
              // Each size pulled out onto the issue comes in that size.
              onDrag={(chosen, event) => {
                const next = adding(chosen);
                if (drag && onDragOut && next)
                  drag(event, () => onDragOut(next));
              }}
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

          <IssueLookSettings
            value={look}
            onChange={(patch) =>
              setColors((current) => ({ ...current, ...patch }))
            }
            background={divider ? null : background}
            onBackground={setBackground}
            parts={
              composed === "group"
                ? ["titleColor", "iconColor", "textColor"]
                : composed === "tabs"
                  ? ["titleColor"]
                  : field
                    ? issueWidgetColorParts(field)
                    : []
            }
            card={card}
            plain={divider}
            bar={kind && { kind, config: content, onChange: changeContent }}
          />

          {/* What is rarely needed, folded away as in the settings window. */}
          {hasMore && (
            <WidgetMoreOptions>
              {contentPart("more")}
              {composed === "group" && (
                <IssueGroupLook
                  value={groupValue}
                  set={changeGroup}
                  part="more"
                  title={title}
                />
              )}
              {composed === "tabs" && picked.length > 0 && (
                <fieldset className={settingsStyles.group}>
                  <legend className={settingsStyles.label}>
                    {t("issueLayout.tabNames")}
                  </legend>
                  {picked.map((member) => (
                    <input
                      key={member}
                      className={settingsStyles.input}
                      value={tabNames[member] ?? ""}
                      placeholder={name(member)}
                      aria-label={t("issueLayout.renameTab", {
                        tab: name(member),
                      })}
                      maxLength={ISSUE_LAYOUT_TAB_NAME_MAX}
                      onChange={(event) =>
                        setTabNames((current) => ({
                          ...current,
                          [member]: event.target.value,
                        }))
                      }
                    />
                  ))}
                </fieldset>
              )}
              {composed === "tabs" && (
                <IssueTabLook value={tabValue} set={changeTabs} part="more" />
              )}
              {field && !divider && (
                <IssueShowControl
                  className={settingsStyles.group}
                  legendClassName={settingsStyles.label}
                  value={show}
                  onChange={setShow}
                />
              )}
            </WidgetMoreOptions>
          )}
        </>
      )}
    </PanelDetail>
  );
}
