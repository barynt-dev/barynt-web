"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { SegmentedControl } from "@/components/ui/atoms/SegmentedControl/SegmentedControl";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { IssueComposerData } from "@/features/issues/types";
import {
  ISSUE_LAYOUT_TAB_NAME_MAX,
  type IssuePropertyGroupLayout,
  type IssuePropertyGroupOrientation,
  type IssueTabGroupLook,
  type IssueWidgetColorPart,
  type IssueWidgetLook,
  type IssueWidgetSize,
} from "@/features/issues/widgets/model/issue-layout";
import type {
  IssueWidgetConfig,
  IssueWidgetShow,
} from "@/features/issues/widgets/model/issue-widgets";
import type { PartColor } from "@/features/widgets/appearance";
import { WidgetMoreOptions } from "@/features/widgets/edit/AppearanceControls";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import { IssueGroupLook, IssueTabLook } from "./IssueGroupLook";
import { IssueLookSettings } from "./IssueLookSettings";
import { IssueMemberList } from "./IssueMemberList";
import { IssueShowControl } from "./IssueShowControl";
import { IssueTabManager, type TabsManager } from "./IssueTabManager";
import {
  type IssueContentPart,
  IssueWidgetContent,
  type IssueWidgetContentKind,
  issueContentHasMore,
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
  /** Whether it is on the issue's public page, as it is now (its switch or
   *  the field's default); unset for a widget that page can't show. */
  publicView?: { value: boolean };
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
    read: () => GroupMembersSnapshot;
    add: (field: string) => GroupMembersSnapshot | undefined;
    remove: (field: string) => GroupMembersSnapshot | undefined;
    move: (field: string, by: -1 | 1) => GroupMembersSnapshot | undefined;
    /** Its own settings, in place of the group's. */
    open: (field: string) => void;
  };
  /** Absent for widgets that can't leave the page. */
  remove?: { label: string; run: () => void };
  /**
   * Switches the widget's field off for the whole project — not the same
   * as removing the widget: that is this layout only. `run` asks first and
   * answers whether it happened.
   */
  fieldOff?: { label: string; hint: string; run: () => Promise<boolean> };
  close: () => void;
}

interface GroupMembersSnapshot {
  items: GroupMember[];
  available: GroupMember[];
}

interface GroupMember {
  field: string;
  name: string;
  icon: string;
}

/**
 * One widget's settings, the dashboard's side panel (a sheet on a phone),
 * in the add panel's order: how it shows, its name and what it holds, its
 * size and colours — and what is rarely needed folded away under "More
 * options", where the rule for when it shows is too.
 */
export function IssueWidgetSettings({
  name,
  nameable = true,
  value: initial,
  sizes,
  colorParts,
  presence,
  publicView,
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
  fieldOff,
  close,
}: Props) {
  const t = useTranslations("issueLayout");
  const tw = useTranslations("widgets");
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);
  // The modal is rendered outside the issue, so it keeps its own copy.
  const [value, setValue] = useState(initial);
  const [show, setShow] = useState(presence?.value);
  const [isPublic, setPublic] = useState(publicView?.value ?? false);

  const set = (patch: Partial<IssueWidgetSettingsValue>) => {
    setValue((current) => ({ ...current, ...patch }));
    onChange(patch);
  };
  // The content settings as chosen here: a change of view changes the card.
  const [shownConfig, setConfig] = useState(content?.value ?? {});
  // A property group's card is its own setting; a widget's comes with its
  // content.
  const card = value.view === "card" ? "blue" : cardAccent?.(shownConfig);
  const [tabNames, setTabNames] = useState(tabs?.names ?? []);
  // The modal is rendered outside the issue: it keeps its own lists.
  const [groupMembers, setGroupMembers] = useState(() => members?.read());
  const showGroupMembers = (updated: GroupMembersSnapshot | undefined) => {
    if (updated) setGroupMembers(updated);
  };
  const group = value.orientation
    ? { ...value, orientation: value.orientation }
    : undefined;
  const tabLook = {
    style: value.style,
    stretch: value.stretch,
    icons: value.icons ?? "hidden",
  } as const;

  /** A change of the widget's content settings, from them or from its
   *  colours (the bar's). */
  const changeConfig = (config: IssueWidgetConfig) => {
    setConfig((current) => ({ ...current, ...config }));
    onChange({ config });
  };

  const contentPart = (part: IssueContentPart) =>
    content && (
      <IssueWidgetContent
        kind={content.kind}
        value={shownConfig}
        grouped={content.grouped}
        summary={content.summary}
        data={content.data}
        part={part}
        onChange={changeConfig}
      />
    );
  const hasMore =
    !!presence ||
    !!publicView ||
    !!group ||
    !!tabs ||
    (!!content && issueContentHasMore(content.kind));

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
        {/* How it shows: first, as in the add panel. */}
        {contentPart("view")}
        {group && <IssueGroupLook value={group} set={set} part="view" />}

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

        {contentPart("main")}

        {members && (
          <fieldset className={styles.group}>
            <legend className={styles.label}>{t("groupMembers")}</legend>
            <IssueMemberList
              items={groupMembers?.items ?? []}
              addable={groupMembers?.available ?? []}
              keepOne
              labels={{
                add: t("memberAdd"),
                open: (name) => t("settingsFor", { name }),
                up: (name) => t("memberUp", { name }),
                down: (name) => t("memberDown", { name }),
                remove: (name) => t("memberRemove", { name }),
              }}
              onOpen={(field) => {
                close();
                members.open(field);
              }}
              onMove={(field, by) => showGroupMembers(members.move(field, by))}
              onRemove={(field) => showGroupMembers(members.remove(field))}
              onAdd={(field) => showGroupMembers(members.add(field))}
            />
          </fieldset>
        )}
        {group && <IssueGroupLook value={group} set={set} part="main" />}

        {tabs &&
          (tabs.manage ? (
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
                        entry.id === tab.id ? { ...entry, value: next } : entry,
                      ),
                    );
                    tabs.onRename(tab.id, next);
                  }}
                />
              ))}
            </fieldset>
          ))}
        {tabs && <IssueTabLook value={tabLook} set={set} part="main" />}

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

        <IssueLookSettings
          value={value}
          onChange={set}
          background={backgrounds ? (value.background ?? "none") : null}
          // "None" is the default, so it isn't stored.
          onBackground={(bg) =>
            set({ background: bg === "none" ? undefined : bg })
          }
          // The issue's title is what a person calls "the title".
          parts={textIsTitle ? ["textColor"] : colorParts}
          labels={textIsTitle ? { textColor: tw("color_titleColor") } : {}}
          card={card}
          plain={plain}
          bar={
            content && {
              kind: content.kind,
              config: shownConfig,
              onChange: changeConfig,
            }
          }
        />

        {/* What is rarely needed: folded away, as in the add panel. */}
        {hasMore && (
          <WidgetMoreOptions>
            {contentPart("more")}
            {group && (
              <IssueGroupLook
                value={group}
                set={set}
                part="more"
                title={value.title}
              />
            )}
            {tabs && <IssueTabLook value={tabLook} set={set} part="more" />}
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
            {publicView && (
              <fieldset className={styles.group}>
                <legend className={styles.label}>{t("publicView")}</legend>
                <Switch
                  checked={isPublic}
                  // Stored either way: the default differs by field.
                  onChange={(on) => {
                    setPublic(on);
                    onChange({ config: { public: on } });
                  }}
                  label={t("publicViewSwitch")}
                />
                <p className={styles.noticeHint}>{t("publicViewHint")}</p>
              </fieldset>
            )}
          </WidgetMoreOptions>
        )}

        {fieldOff && (
          <div className={styles.fieldOff}>
            <p>{fieldOff.hint}</p>
            <Button
              variant="outline"
              size="sm"
              className={styles.danger}
              icon={<Icon icon="lucide:eye-off" width={14} />}
              onClick={async () => {
                if (await fieldOff.run()) close();
              }}
            >
              {fieldOff.label}
            </Button>
          </div>
        )}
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
