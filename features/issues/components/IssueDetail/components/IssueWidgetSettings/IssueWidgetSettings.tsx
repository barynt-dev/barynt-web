"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { PartOpacity } from "@/features/dashboard/components/BackgroundOpacity/BackgroundOpacity";
import {
  ColorParts,
  colorPatch,
} from "@/features/dashboard/components/ColorParts/ColorParts";
import widgetStyles from "@/features/dashboard/components/Widget/widget.module.scss";
import dashboard from "@/features/dashboard/components/WidgetSettings/widgetSettings.module.scss";
import type { PartColor } from "@/features/dashboard/widgets";
import { ISSUE_GROUP_ICONS } from "@/features/issues/field-icons";
import {
  ISSUE_LAYOUT_TAB_NAME_MAX,
  ISSUE_PROPERTY_GROUP_COLUMNS,
  ISSUE_PROPERTY_GROUP_DENSITIES,
  ISSUE_TAB_STYLES,
  ISSUE_WIDGET_BACKGROUNDS,
  type IssuePropertyGroupLayout,
  type IssuePropertyGroupOrientation,
  type IssueTabGroupLook,
  type IssueWidgetColorPart,
  type IssueWidgetLook,
  type IssueWidgetSize,
  issueShownAccent,
} from "@/features/issues/issue-layout";
import type {
  IssueWidgetConfig,
  IssueWidgetShow,
} from "@/features/issues/issue-widgets";
import type { IssueComposerData } from "@/features/issues/types";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import { IssueShowControl } from "../IssueShowControl";
import { IssueTabManager, type TabsManager } from "./IssueTabManager";
import {
  IssueWidgetContent,
  type IssueWidgetContentKind,
} from "./IssueWidgetContent";
import styles from "./issueWidgetSettings.module.scss";

export type IssueWidgetSettingsValue = IssueWidgetLook &
  IssuePropertyGroupLayout &
  Pick<IssueTabGroupLook, "style" | "stretch" | "icons"> & {
    size: IssueWidgetSize;
    orientation?: IssuePropertyGroupOrientation;
  };

interface Props {
  /** The widget's own name — the header, and the title field's placeholder. */
  name: string;
  /** `false` for the issue's title, which has no header to rename. */
  nameable?: boolean;
  value: IssueWidgetSettingsValue;
  sizes: IssueWidgetSize[];
  /** When the widget shows; unset for one that has no such rule (the title, a
   *  divider, a member of a group). */
  presence?: { value: IssueWidgetShow | undefined };
  /** The parts that take a colour of their own, besides the accent. */
  colorParts: readonly IssueWidgetColorPart[];
  /** A custom widget's own content, with the kind it is. */
  content?: {
    kind: IssueWidgetContentKind;
    value: IssueWidgetConfig | undefined;
    /** See `IssueWidgetContent`: what doesn't apply there is left out. */
    grouped?: boolean;
    summary?: boolean;
    data?: IssueComposerData;
  };
  /** The colour of a card or banner without a chosen one, for the content
   *  settings as they are now; `undefined` while it draws none. */
  cardAccent?: (config: IssueWidgetConfig) => PartColor | undefined;
  /** A widget without a colour of its own until one is chosen, such as a
   *  divider: nothing is marked, and a second click takes the colour back. */
  plain?: boolean;
  /** `false` for a widget that never has a card, such as a divider. */
  backgrounds?: boolean;
  /** The issue's title: its text is what a person calls "the title". */
  textIsTitle?: boolean;
  sheet: boolean;
  /** Every change applies at once — the issue behind redraws live. */
  onChange: (
    patch: Partial<IssueWidgetSettingsValue> & { config?: IssueWidgetConfig },
  ) => void;
  onMove?: (by: -1 | 1) => void;
  /** A tab group: its bar's style and the names of its tabs. */
  tabs?: {
    names: { id: string; placeholder: string; value: string }[];
    onRename: (id: string, name: string) => void;
    /** An inline group's tabs to arrange: names, order and widgets. */
    manage?: TabsManager;
  };
  /** For a member of a property group: the way to the group's settings. */
  openGroup?: () => void;
  /** A property group's members: listed in order, moved, taken out, and
   *  more put in from those that aren't in it. */
  members?: {
    items: GroupMember[];
    available: GroupMember[];
    add: (field: string) => void;
    remove: (field: string) => void;
    move: (field: string, by: -1 | 1) => void;
    /** Its own settings, in place of the group's. */
    open: (field: string) => void;
  };
  /** Absent for widgets that can't leave the page. */
  remove?: { label: string; run: () => void };
  close: () => void;
}

interface GroupMember {
  field: string;
  name: string;
  icon: string;
}

/**
 * One widget's settings, the dashboard's side panel (a sheet on a phone):
 * title, size, background and accent — and for a property group how its
 * properties line up.
 */
export function IssueWidgetSettings({
  name,
  nameable = true,
  value: initial,
  sizes,
  colorParts,
  presence,
  backgrounds = true,
  cardAccent,
  plain = false,
  content,
  textIsTitle = false,
  sheet,
  onChange,
  onMove,
  tabs,
  openGroup,
  members,
  remove,
  close,
}: Props) {
  const t = useTranslations("issueLayout");
  const tw = useTranslations("widgets");
  const tc = useTranslations("issueWidgets");
  // The progress and time-left bars take a colour of their own.
  const bar =
    content?.kind === "progress" ||
    content?.kind === "countdown" ||
    content?.kind === "statusTime" ||
    content?.kind === "people";
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);
  // The modal is rendered outside the issue, so it keeps its own copy.
  const [value, setValue] = useState(initial);
  const [show, setShow] = useState(presence?.value);

  const set = (patch: Partial<IssueWidgetSettingsValue>) => {
    setValue((current) => ({ ...current, ...patch }));
    onChange(patch);
  };
  const background = value.background ?? "none";
  // The content settings as chosen here: a change of view changes the card.
  const [shownConfig, setConfig] = useState(content?.value ?? {});
  // A property group's card is its own setting; a widget's comes with its
  // content.
  const card = value.view === "card" ? "blue" : cardAccent?.(shownConfig);
  const [tabNames, setTabNames] = useState(tabs?.names ?? []);
  // The modal is rendered outside the issue: it keeps its own lists.
  const [memberList, setMemberList] = useState(members?.items ?? []);
  const [addable, setAddable] = useState(members?.available ?? []);
  const byName = (a: GroupMember, b: GroupMember) =>
    a.name.localeCompare(b.name);

  /** A change of the widget's content settings, from them or from its
   *  colours (the bar's). */
  const changeConfig = (config: IssueWidgetConfig) => {
    const current = shownConfig;
    setConfig((current) => ({ ...current, ...config }));
    onChange({ config });
    // A list turned into a card starts with the card's gradient —
    // only then: other changes keep the background chosen.
    if (
      config.view === "card" &&
      current.view !== "card" &&
      content?.kind !== "blockers" &&
      content?.kind !== "parent" &&
      !value.background
    )
      set({ background: "gradient" });
    // A value's own colour shows on a tint, unless one is chosen.
    else if (config.valueColor && !current.valueColor && !value.background)
      set({ background: "tint" });
  };

  /** A labelled row of choices. */
  const choice = (
    label: string,
    current: string,
    options: [string, string][],
    onPick: (value: string) => void,
  ) => (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{label}</legend>
      <SegmentedControl
        variant="surface"
        value={current}
        onChange={onPick}
        items={options.map(([value, label]) => ({ value, label }))}
      />
    </fieldset>
  );

  return (
    <Modal
      variant={sheet ? "sheet" : "panel"}
      width={380}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      {sheet ? (
        <SheetHeader title={name} onClose={close} closeLabel={t("done")} />
      ) : (
        <ModalHeader title={name} onClose={close} closeLabel={t("done")} />
      )}

      <ModalBody ref={bodyRef} className={styles.body}>
        {presence && (
          <IssueShowControl
            className={styles.group}
            legendClassName={styles.label}
            value={show}
            onChange={(next) => {
              setShow(next);
              onChange({ config: { show: next } });
            }}
          />
        )}

        {nameable && (
          <label className={styles.group}>
            <span className={styles.label}>{t("title")}</span>
            <input
              className={styles.input}
              value={value.title ?? ""}
              placeholder={name}
              maxLength={ISSUE_LAYOUT_TAB_NAME_MAX}
              onChange={(event) => set({ title: event.target.value })}
            />
          </label>
        )}

        {content && (
          <IssueWidgetContent
            kind={content.kind}
            value={content.value}
            grouped={content.grouped}
            summary={content.summary}
            data={content.data}
            onChange={changeConfig}
          />
        )}

        {sizes.length > 1 && (
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("size")}</legend>
            <SegmentedControl
              variant="surface"
              value={value.size}
              onChange={(size) => set({ size: size as IssueWidgetSize })}
              items={sizes.map((size) => ({
                value: size,
                label: t(`size_${size}`),
              }))}
            />
          </fieldset>
        )}

        {members && (
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("groupMembers")}</legend>
            <ul className={styles.members}>
              {memberList.map((member, index) => (
                <li key={member.field} className={styles.member}>
                  <Icon icon={member.icon} width={15} aria-hidden="true" />
                  <button
                    type="button"
                    className={styles.memberOpen}
                    title={t("settingsFor", { name: member.name })}
                    onClick={() => {
                      close();
                      members.open(member.field);
                    }}
                  >
                    {member.name}
                  </button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Icon icon="lucide:arrow-up" width={14} />}
                    aria-label={t("memberUp", { name: member.name })}
                    title={t("memberUp", { name: member.name })}
                    disabled={index === 0}
                    onClick={() => {
                      const next = [...memberList];
                      [next[index - 1], next[index]] = [
                        next[index],
                        next[index - 1],
                      ];
                      setMemberList(next);
                      members.move(member.field, -1);
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Icon icon="lucide:arrow-down" width={14} />}
                    aria-label={t("memberDown", { name: member.name })}
                    title={t("memberDown", { name: member.name })}
                    disabled={index === memberList.length - 1}
                    onClick={() => {
                      const next = [...memberList];
                      [next[index], next[index + 1]] = [
                        next[index + 1],
                        next[index],
                      ];
                      setMemberList(next);
                      members.move(member.field, 1);
                    }}
                  />
                  {/* The last one stays: "Ungroup" below takes the group
                      apart instead. */}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Icon icon="lucide:x" width={14} />}
                    aria-label={t("memberRemove", { name: member.name })}
                    title={t("memberRemove", { name: member.name })}
                    disabled={memberList.length < 2}
                    onClick={() => {
                      setMemberList(memberList.filter((m) => m !== member));
                      setAddable([...addable, member].sort(byName));
                      members.remove(member.field);
                    }}
                  />
                </li>
              ))}
            </ul>
            {addable.length > 0 && (
              <InlinePicker
                width={260}
                stop
                trigger={
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<Icon icon="lucide:plus" width={14} />}
                  >
                    {t("memberAdd")}
                  </Button>
                }
              >
                {(closePicker) => (
                  <SelectMenu
                    items={addable.map((option) => ({
                      value: option.field,
                      label: option.name,
                      icon: (
                        <Icon
                          icon={option.icon}
                          width={14}
                          aria-hidden="true"
                        />
                      ),
                    }))}
                    value={null}
                    onPick={(field) => {
                      const option = addable.find((o) => o.field === field);
                      if (!option) return;
                      setMemberList([...memberList, option]);
                      setAddable(addable.filter((o) => o !== option));
                      members.add(option.field);
                      closePicker();
                    }}
                    onClose={closePicker}
                  />
                )}
              </InlinePicker>
            )}
          </fieldset>
        )}

        {value.orientation && (
          <>
            {choice(
              t("groupView"),
              value.view ?? "standard",
              [
                ["standard", t("groupViewStandard")],
                ["card", t("groupViewCard")],
              ],
              (next) => {
                const view = next === "card" ? "card" : undefined;
                set({
                  view,
                  // Like the other cards it starts with a gradient.
                  ...(view && !value.background && { background: "gradient" }),
                });
              },
            )}
            <fieldset className={styles.group}>
              <legend className={styles.label}>{t("groupIcon")}</legend>
              <div className={styles.icons}>
                <button
                  type="button"
                  className={styles.iconChoice}
                  aria-pressed={!value.icon}
                  aria-label={t("iconNone")}
                  title={t("iconNone")}
                  onClick={() => set({ icon: undefined })}
                >
                  <Icon icon="lucide:ban" width={16} />
                </button>
                {ISSUE_GROUP_ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    className={styles.iconChoice}
                    aria-pressed={value.icon === icon}
                    aria-label={t("pickIcon", {
                      icon: icon.replace("lucide:", ""),
                    })}
                    onClick={() => set({ icon })}
                  >
                    <Icon icon={icon} width={16} />
                  </button>
                ))}
              </div>
            </fieldset>
            {choice(
              t("orientation"),
              value.orientation,
              [
                ["horizontal", t("orientationHorizontal")],
                ["vertical", t("orientationVertical")],
              ],
              (orientation) =>
                set({
                  orientation: orientation as IssuePropertyGroupOrientation,
                }),
            )}
            {/* Rows one under the other: how much room each takes. */}
            {value.orientation === "vertical" &&
              choice(
                t("density"),
                value.density ?? "normal",
                ISSUE_PROPERTY_GROUP_DENSITIES.map((d): [string, string] => [
                  d,
                  t(`density_${d}`),
                ]),
                (next) =>
                  set({
                    density:
                      next === "compact" || next === "spacious"
                        ? next
                        : undefined,
                  }),
              )}
            {value.orientation === "horizontal" &&
              choice(
                t("columns"),
                String(value.columns ?? "auto"),
                [
                  ["auto", t("columnsAuto")],
                  ...ISSUE_PROPERTY_GROUP_COLUMNS.map((n): [string, string] => [
                    String(n),
                    String(n),
                  ]),
                ],
                (next) =>
                  set({
                    columns: ISSUE_PROPERTY_GROUP_COLUMNS.find(
                      (n) => String(n) === next,
                    ),
                  }),
              )}
            {/* Without a side column: fold from the head, and keep the
                attributes in reach while reading on. */}
            {choice(
              t("phoneFold"),
              value.fold ?? "off",
              [
                ["off", t("phoneFold_off")],
                ["open", t("phoneFold_open")],
                ["closed", t("phoneFold_closed")],
              ],
              (next) =>
                set({
                  fold: next === "open" || next === "closed" ? next : undefined,
                }),
            )}
            {choice(
              t("phonePin"),
              value.pin ? "on" : "off",
              [
                ["off", t("phonePin_off")],
                ["on", t("phonePin_on")],
              ],
              (next) => set({ pin: next === "on" ? true : undefined }),
            )}
            {choice(
              t("labelsSetting"),
              value.labels ?? "shown",
              [
                ["shown", t("labelsShown")],
                ["hidden", t("labelsHidden")],
              ],
              (next) =>
                set({ labels: next === "hidden" ? "hidden" : undefined }),
            )}
            {/* A card's tiles are apart already: it draws no dividers. */}
            {value.view !== "card" &&
              choice(
                t("dividers"),
                value.dividers ? "on" : "off",
                [
                  ["off", t("off")],
                  ["on", t("on")],
                ],
                (next) => set({ dividers: next === "on" ? true : undefined }),
              )}
          </>
        )}

        {tabs && (
          <>
            {tabs.manage ? (
              <IssueTabManager
                manage={{
                  ...tabs.manage,
                  // The widget's own settings in place of these.
                  openWidget: (field) => {
                    close();
                    tabs.manage?.openWidget(field);
                  },
                }}
                icons={value.icons === "shown"}
              />
            ) : (
              <fieldset className={styles.group}>
                <legend className={styles.label}>{t("tabNames")}</legend>
                {tabNames.map((tab) => (
                  <input
                    key={tab.id}
                    className={styles.input}
                    value={tab.value}
                    placeholder={tab.placeholder}
                    aria-label={t("renameTab", { tab: tab.placeholder })}
                    maxLength={ISSUE_LAYOUT_TAB_NAME_MAX}
                    onChange={(event) => {
                      const next = event.target.value;
                      setTabNames((names) =>
                        names.map((entry) =>
                          entry.id === tab.id
                            ? { ...entry, value: next }
                            : entry,
                        ),
                      );
                      tabs.onRename(tab.id, next);
                    }}
                  />
                ))}
              </fieldset>
            )}
            {choice(
              t("tabStyle"),
              value.style ?? "underline",
              ISSUE_TAB_STYLES.map((style) => [style, t(`tabStyle_${style}`)]),
              (next) =>
                set({
                  style:
                    next === "pills" || next === "segmented" ? next : undefined,
                }),
            )}
            {choice(
              t("tabWidth"),
              value.stretch ? "stretch" : "fit",
              [
                ["fit", t("tabWidthFit")],
                ["stretch", t("tabWidthStretch")],
              ],
              (next) => set({ stretch: next === "stretch" ? true : undefined }),
            )}
            {choice(
              t("tabIcons"),
              value.icons ?? "hidden",
              [
                ["hidden", t("off")],
                ["shown", t("on")],
              ],
              (next) => set({ icons: next === "shown" ? "shown" : "hidden" }),
            )}
          </>
        )}

        {openGroup && (
          <Button
            variant="outline"
            size="sm"
            icon={<Icon icon="lucide:settings-2" width={14} />}
            onClick={() => {
              close();
              openGroup();
            }}
          >
            {t("groupSettings")}
          </Button>
        )}

        {backgrounds && (
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("background")}</legend>
            <div className={dashboard.backgrounds}>
              {ISSUE_WIDGET_BACKGROUNDS.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  className={`${dashboard.bgChoice} ${widgetStyles.accent}`}
                  data-bg={bg}
                  data-accent={value.accent ?? issueShownAccent(bg, card)}
                  data-bg-color={value.backgroundColor}
                  data-gradient-color={value.gradientColor}
                  aria-pressed={background === bg}
                  // "None" is the default, so it isn't stored.
                  onClick={() =>
                    set({
                      background: bg === "none" ? undefined : bg,
                    })
                  }
                >
                  {t(`bg_${bg}`)}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <ColorParts
          // The accent first: it colours everything, the rest refines it. A
          // background of its own only where the widget has one.
          parts={[
            "accent",
            ...(backgrounds && background !== "none"
              ? (["backgroundColor"] as const)
              : []),
            ...(backgrounds && background === "gradient"
              ? (["gradientColor"] as const)
              : []),
            ...(textIsTitle ? (["textColor"] as const) : colorParts),
            ...(bar ? (["barColor"] as const) : []),
          ]}
          // The issue's title is what a person calls "the title".
          labels={{
            ...(textIsTitle && { textColor: tw("color_titleColor") }),
            // The people's colour marks the assignee, not a bar.
            ...(content?.kind === "people" && {
              barColor: tc("color_people"),
            }),
          }}
          value={{ ...value, barColor: shownConfig.barColor }}
          accentFallback={
            plain ? undefined : issueShownAccent(background, card)
          }
          clearable={plain}
          onChange={(part, color) => {
            if (part === "barColor") return changeConfig({ barColor: color });
            set(colorPatch(part, color));
            // A new accent takes the bar's own colour back with the rest.
            if (part === "accent" && shownConfig.barColor)
              changeConfig({ barColor: undefined });
          }}
          extra={(part) =>
            part === "barColor" ? (
              content?.kind !== "people" && (
                <Switch
                  checked={!!shownConfig.barStatus}
                  onChange={(on) =>
                    changeConfig({ barStatus: on || undefined })
                  }
                  label={tc(
                    content?.kind === "countdown"
                      ? "barLight"
                      : content?.kind === "statusTime"
                        ? "barStatusTime"
                        : "barStatus",
                  )}
                />
              )
            ) : (
              <PartOpacity part={part} value={value} onChange={set} />
            )
          }
        />
      </ModalBody>

      <ModalFooter>
        {onMove && (
          <span className={styles.moves}>
            <Button
              variant="ghost"
              size="sm"
              icon={<Icon icon="lucide:arrow-left" width={15} />}
              aria-label={t("moveEarlier")}
              title={t("moveEarlier")}
              onClick={() => onMove(-1)}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={<Icon icon="lucide:arrow-right" width={15} />}
              aria-label={t("moveLater")}
              title={t("moveLater")}
              onClick={() => onMove(1)}
            />
          </span>
        )}
        {remove && (
          <Button
            variant="text"
            size="sm"
            className={styles.danger}
            icon={<Icon icon="lucide:trash-2" width={14} />}
            onClick={() => {
              remove.run();
              close();
            }}
          >
            {remove.label}
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={close}>
          {t("done")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
