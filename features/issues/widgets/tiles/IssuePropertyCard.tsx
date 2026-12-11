"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { Avatar } from "@/components/ui/atoms/Avatar/Avatar";
import { useFieldText } from "@/features/custom-fields/format";
import {
  PriorityIcon,
  StatusIcon,
  TypeIcon,
} from "@/features/issues/fields/IssueIcons/IssueIcons";
import type { IssueComposerData } from "@/features/issues/types";
import {
  issueCustomFieldOf,
  issueFieldIcon,
} from "@/features/issues/widgets/model/field-icons";
import {
  type IssueLayoutField,
  issueBaseField,
} from "@/features/issues/widgets/model/issue-layout";
import { hasIssueValueIcon } from "@/features/issues/widgets/model/issue-widgets";
import { fullName } from "@/lib/utils/string";
import type { IssueDetail } from "@/types";
import styles from "../../detail/issueDetail.module.scss";

interface Props {
  field: IssueLayoutField;
  issue: IssueDetail;
  data: IssueComposerData;
  /** The widget's name: its own title, or the field's. */
  name: string;
  /** The value's own symbol in the tile, in place of the field's. */
  heroIcon?: boolean;
  /** A due date that has passed: marked beside the name. */
  overdue?: boolean;
  /** The value, as the field draws it. */
  children: React.ReactNode;
}

/**
 * A single value as a card: a tile with the field's (or the value's)
 * symbol, beside it the name small and the value — on the issue, in a
 * property group, and in the add panel's preview alike.
 */
export function IssuePropertyCard({
  field,
  issue,
  data,
  name,
  heroIcon,
  overdue,
  children,
}: Props) {
  const t = useTranslations();
  const fieldText = useFieldText();
  // The whole value on hover, in case two lines cut it.
  const whole = valueName();
  return (
    <section
      className={`${styles.relationCard} ${styles.propertyCard}`}
      data-tone="property"
      data-property-card
      title={whole ? `${name}: ${whole}` : undefined}
    >
      <span
        className={styles.relationCardTile}
        data-value-hero={
          heroIcon && hasIssueValueIcon(issueBaseField(field))
            ? issueBaseField(field)
            : undefined
        }
        aria-hidden="true"
      >
        {(heroIcon && valueHero()) || (
          <Icon icon={issueFieldIcon(field, data.customFields)} width={24} />
        )}
      </span>
      <div className={styles.propertyCardBody}>
        <span className={styles.propertyCardName}>
          {name}
          {overdue && (
            <span
              className={styles.issueWidgetOverdue}
              suppressHydrationWarning
            >
              {t("issueLayout.overdue")}
            </span>
          )}
        </span>
        <div className={styles.propertyCardValue}>{children}</div>
      </div>
    </section>
  );

  /** A value as text, for the tooltip: only the names, which can be longer
   *  than the card is wide. Dates and numbers always fit. */
  function valueName(): string | undefined {
    const custom = issueCustomFieldOf(field, data.customFields);
    if (custom) {
      const value = issue.fieldValues[custom.id] ?? null;
      return value === null
        ? undefined
        : fieldText(custom, value, data.members);
    }
    switch (issueBaseField(field)) {
      case "type":
        return data.issueTypes.find(({ id }) => id === issue.type)?.name;
      case "status":
        return data.statuses.find(({ id }) => id === issue.status)?.name;
      case "priority":
        return data.priorities.find(({ id }) => id === issue.priority)?.name;
      case "assignee": {
        const member = data.members.find(({ id }) => id === issue.assignee);
        return member ? fullName(member) : t("fields.unassigned");
      }
    }
  }

  /** The value's own symbol, large, for the tile. */
  function valueHero() {
    switch (issueBaseField(field)) {
      case "type":
        return (
          <TypeIcon
            type={issue.type}
            size={24}
            color={data.issueTypes.find(({ id }) => id === issue.type)?.color}
          />
        );
      case "status":
        return (
          <StatusIcon
            status={issue.status}
            size={24}
            color={data.statuses.find(({ id }) => id === issue.status)?.color}
          />
        );
      case "priority":
        return <PriorityIcon priority={issue.priority} size={24} />;
      case "assignee":
        return (
          <Avatar
            avatar={
              data.members.find(({ id }) => id === issue.assignee) ?? null
            }
            size={44}
            placeholder
          />
        );
    }
  }
}
