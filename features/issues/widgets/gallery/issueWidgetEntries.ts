import type { useTranslations } from "next-intl";
import {
  DIVIDER_ICON,
  issueFieldIcon,
} from "@/features/issues/widgets/model/field-icons";
import {
  canJoinIssuePropertyGroup,
  DEFAULT_ISSUE_FIELDS,
  defaultIssueWidgetSize,
  ISSUE_PROPERTY_GROUP_SIZES,
  ISSUE_TAB_GROUP_SIZES,
  type IssueBuiltinField,
  type IssueLayout,
  type IssueLayoutField,
  type IssueWidgetSize,
  isIssueLayoutFieldVisible,
  issueBaseField,
  issueLayoutFieldKind,
  issueProjectField,
  issueWidgetSizes,
  nextIssueCustomField,
  nextIssueDivider,
} from "@/features/issues/widgets/model/issue-layout";
import {
  ISSUE_ADDED_WIDGETS,
  ISSUE_CUSTOM_KINDS,
  ISSUE_INSIGHTS,
  ISSUE_RETIRED_KINDS,
  isIssueAddedField,
  issueAddedKind,
  issueCustomFieldWidget,
} from "@/features/issues/widgets/model/issue-widgets";
import type { DetailFieldKey } from "@/features/projects/detail-fields";
import type { FieldDefinition } from "@/lib/custom-fields";
import { issueFieldName } from "../model/field-names";

/** What has to be put together before it can be added. */
export const COMPOSED = {
  group: { icon: "lucide:layers", min: 1 },
  tabs: { icon: "lucide:panel-top", min: 2 },
} as const;
export type Composed = keyof typeof COMPOSED;

export const GROUPS = [
  "structure",
  "properties",
  "issue",
  "own",
  "content",
] as const;

/** One kind on the left; the right side shows and adds it. */
export interface Entry {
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
  /** No room for another (all the numbers are used). */
  taken?: boolean;
  /** How many of it the layout holds already. */
  count?: number;
  /** The project has this field switched off: it can be switched on here. */
  off?: DetailFieldKey;
}

/** Built-ins, configured widgets, and widget types that can be added fresh. */
export function issueGroupWidgetChoices(
  layout: IssueLayout,
  visibleFields: Set<DetailFieldKey>,
  /** The workspace's: each one is a property of its own. */
  customFields: readonly FieldDefinition[] = [],
): IssueLayoutField[] {
  const present = new Set(
    layout.fields.flatMap(({ field }) =>
      isIssueAddedField(field) ? [issueAddedKind(field)] : [],
    ),
  );
  const fresh = [...ISSUE_INSIGHTS, ...ISSUE_CUSTOM_KINDS].flatMap((kind) => {
    if (
      present.has(kind) ||
      ISSUE_RETIRED_KINDS.some((retired) => retired === kind)
    )
      return [];
    const field = nextIssueCustomField(layout, kind);
    return field ? [field] : [];
  });
  return [
    ...new Set([
      ...DEFAULT_ISSUE_FIELDS,
      ...layout.fields.map(({ field }) => field),
      ...customFields.map(({ id }) => issueCustomFieldWidget(id)),
      ...fresh,
    ]),
  ].filter(
    (field) =>
      canJoinIssuePropertyGroup(field) &&
      isIssueLayoutFieldVisible(field, visibleFields),
  );
}

/** What the add window offers for a layout: the structure widgets, the
 *  insights and own contents, and the issue's fields that are hidden. */
export function issueWidgetEntries(
  layout: IssueLayout,
  visibleFields: Set<DetailFieldKey>,
  t: ReturnType<typeof useTranslations<never>>,
  /** The workspace's: the project's own and shared ones are properties. */
  customFields: readonly FieldDefinition[] = [],
): Entry[] {
  const visible = (field: IssueLayoutField) =>
    isIssueLayoutFieldVisible(field, visibleFields);
  const builtin = DEFAULT_ISSUE_FIELDS.filter(visible);
  const present = new Set(layout.fields.map(({ field }) => field));
  const name = (field: IssueLayoutField) =>
    issueFieldName(t, field, customFields);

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

  /** One of the issue's own fields: the next free number is what it adds. */
  const again = (
    field: IssueLayoutField,
    group: Entry["group"],
    hint: string,
  ): Entry => {
    const next = nextIssueCustomField(layout, field as IssueBuiltinField);
    const count = layout.fields.filter(
      (entry) => issueBaseField(entry.field) === field,
    ).length;
    return {
      ...widget(field, group, next ?? (`${field}-2` as IssueLayoutField), {
        icon: issueFieldIcon(field),
        name: name(field),
        hint,
        taken: !next,
      }),
      count,
    };
  };

  /** A field the project switched off: offered to switch back on, where
   *  it belongs. */
  const switchedOff = (group: Entry["group"]) =>
    DEFAULT_ISSUE_FIELDS.filter(
      (field) =>
        !visible(field) &&
        (issueLayoutFieldKind(field) === "property") ===
          (group === "properties"),
    ).flatMap((field): Entry[] => {
      const off = issueProjectField(field);
      if (!off) return [];
      return [
        {
          ...widget(field, group, field, {
            icon: issueFieldIcon(field),
            name: name(field),
            hint: t("issueWidgets.hint_off"),
          }),
          off,
        },
      ];
    });

  const divider = nextIssueDivider(layout);
  return [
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
    // Each as often as you like: the next free number is what it adds.
    ...ISSUE_INSIGHTS.filter(visible).map((kind) => {
      const field = nextIssueCustomField(layout, kind);
      return widget(kind, "issue", field ?? `${kind}-2`, {
        icon: ISSUE_ADDED_WIDGETS[kind].icon,
        name: name(kind),
        hint: t(`issueWidgets.hint_${kind}`),
        taken: !field,
      });
    }),
    ...ISSUE_CUSTOM_KINDS.filter(
      (kind) => !ISSUE_RETIRED_KINDS.includes(kind),
    ).map((kind) => {
      const field = nextIssueCustomField(layout, kind);
      return widget(kind, "own", field ?? `${kind}-1`, {
        icon: ISSUE_ADDED_WIDGETS[kind].icon,
        name: t(`issueWidgets.name_${kind}`),
        hint: t(`issueWidgets.hint_${kind}`),
        taken: !field,
      });
    }),
    // Every value of the issue — and each as often as you like.
    ...builtin
      .filter((field) => issueLayoutFieldKind(field) === "property")
      .map((field) =>
        again(field, "properties", t("issueWidgets.hint_property")),
      ),
    // A custom field shows once; taken off, it can come back.
    ...customFields.flatMap((custom): Entry[] => {
      const field = issueCustomFieldWidget(custom.id);
      if (!visible(field)) return [];
      return [
        {
          ...widget(field, "properties", field, {
            icon: issueFieldIcon(field, customFields),
            name: custom.name,
            hint: custom.description || t("issueWidgets.hint_customField"),
            taken: present.has(field),
          }),
          count: present.has(field) ? 1 : 0,
        },
      ];
    }),
    ...switchedOff("properties"),
    // Every content of the issue, taken out or not.
    ...builtin
      .filter(
        (field) =>
          issueLayoutFieldKind(field) !== "property" && field !== "title",
      )
      .map((field) => again(field, "content", t("issueWidgets.hint_content"))),
    ...switchedOff("content"),
  ];
}
