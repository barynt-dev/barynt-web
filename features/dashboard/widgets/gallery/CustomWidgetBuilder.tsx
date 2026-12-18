"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import { SegmentContent } from "@/components/ui/atoms/SegmentedControl/SegmentContent";
import { Switch } from "@/components/ui/atoms/Switch/Switch";
import { saveCustomWidget } from "@/features/dashboard/widgets/actions";
import type {
  WidgetData,
  WidgetDataMap,
} from "@/features/dashboard/widgets/types";
import {
  type CustomWidgetEntry,
  TEMPLATES,
  type TemplateKey,
  templateWidget,
  type Widget as WidgetModel,
} from "@/features/dashboard/widgets/widgets";
import type { FilterLabelLookups } from "@/features/issues/filters/filterLabels";
import { PanelDetail } from "@/features/widgets/gallery/WidgetPanel";
import type { BucketUnit } from "@/lib/buckets";
import { randomId } from "@/lib/utils/id";
import { WidgetForm } from "../settings/WidgetForm";
import { Widget } from "../tiles/Widget";
import styles from "./customWidgetBuilder.module.scss";

/** A fresh block id. */
const newId = () => randomId().slice(0, 8);

/** Real data for a widget — fetched once per configuration. */
function useLiveData(
  load: (widgets: WidgetModel[]) => Promise<WidgetDataMap | null>,
  widget: WidgetModel | null,
): WidgetData | undefined {
  const [cache, setCache] = useState<Record<string, WidgetData>>({});
  const [last, setLast] = useState<WidgetData | undefined>();
  const key = widget ? JSON.stringify([widget.type, widget.config]) : "";
  useEffect(() => {
    if (!widget || cache[key]) return;
    let live = true;
    const timer = setTimeout(() => {
      void load([{ ...widget, id: "live" }]).then((data) => {
        const found = data?.live;
        if (live && found) {
          setCache((c) => ({ ...c, [key]: found }));
          setLast(found);
        }
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, widget, cache, load]);
  // While a change loads, the last numbers of the same kind stay up —
  // typing a label shouldn't blank the preview.
  if (!widget) return undefined;
  return cache[key] ?? (last?.type === widget.type ? last : undefined);
}

interface Props {
  /** The saved widget being changed; `null` builds a new one. */
  editing: CustomWidgetEntry | null;
  workspaceId: string;
  unit: BucketUnit;
  issueBase: string;
  workspaceSlug: string;
  load: (widgets: WidgetModel[]) => Promise<WidgetDataMap | null>;
  lookups: FilterLabelLookups;
  area: "project" | "my";
  /** After saving; `thenAdd` also puts it on the dashboard. */
  onSaved: (entry: CustomWidgetEntry, thenAdd: boolean) => void;
  onCancel: () => void;
}

/**
 * Builds a custom widget (BARY-170) inside the add panel: name, a starting
 * template, the blocks, whether the workspace shares it — and its preview
 * with this dashboard's real numbers.
 */
export function CustomWidgetBuilder({
  editing,
  workspaceId,
  unit,
  issueBase,
  workspaceSlug,
  load,
  lookups,
  area,
  onSaved,
  onCancel,
}: Props) {
  const t = useTranslations("widgets");
  const [saving, startSaving] = useTransition();
  const [draft, setDraft] = useState<WidgetModel>(() =>
    editing ? editing.widget : templateWidget("kpi", newId),
  );
  const [template, setTemplate] = useState<TemplateKey | null>(
    editing ? null : "kpi",
  );
  const [name, setName] = useState(editing?.name ?? "");
  const [shared, setShared] = useState(editing?.shared ?? false);
  const [activeElement, setActiveElement] = useState<string | null>(null);
  const data = useLiveData(load, draft);

  const save = (thenAdd: boolean) =>
    startSaving(async () => {
      const result = await saveCustomWidget({
        id: editing?.id,
        workspaceId,
        name: name.trim(),
        widget: draft,
        shared,
      });
      if ("ok" in result) onSaved(result.entry, thenAdd);
    });

  return (
    <PanelDetail
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={saving}>
            {t("cancel")}
          </Button>
          <span className={styles.spacer} />
          <Button
            variant="elevated"
            onClick={() => save(false)}
            disabled={saving || !name.trim()}
          >
            {t("save")}
          </Button>
          <Button
            variant="primary"
            icon={<Icon icon="lucide:plus" width={15} />}
            onClick={() => save(true)}
            disabled={saving || !name.trim()}
          >
            {t("customSaveAdd")}
          </Button>
        </>
      }
    >
      <div className={styles.preview}>
        <span
          className={styles.frame}
          data-size={draft.size}
          aria-hidden="true"
        >
          <SegmentContent>
            <span className={styles.real} inert>
              <Widget
                widget={{
                  ...draft,
                  config: { ...draft.config, title: name.trim() || undefined },
                }}
                data={data}
                activeElement={activeElement ?? undefined}
                unit={unit}
                issueBase={issueBase}
                workspaceSlug={workspaceSlug}
              />
            </span>
          </SegmentContent>
        </span>
        <p className={styles.live}>{t("customLive")}</p>
      </div>
      <div className={styles.form}>
        <Input
          label={t("customName")}
          value={name}
          placeholder={t("customNamePlaceholder")}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
        <fieldset className={styles.templates}>
          <legend>{t("template")}</legend>
          {TEMPLATES.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={template === key}
              onClick={() => {
                setTemplate(key);
                setActiveElement(null);
                setDraft((d) => ({
                  ...templateWidget(key, newId, d.config),
                  size: d.size,
                }));
              }}
            >
              {t(`template_${key}`)}
            </button>
          ))}
          <span className={styles.templateHint}>{t("templateHint")}</span>
        </fieldset>
        <WidgetForm
          widget={draft}
          onChange={setDraft}
          title={name || t("type_blocks")}
          lookups={lookups}
          area={area}
          sheet
          hideTitle
          onActiveElement={setActiveElement}
        />
        <div className={styles.shareRow}>
          <span>
            {t("customShare")}
            <small>{t("customShareHint")}</small>
          </span>
          <Switch
            checked={shared}
            onChange={setShared}
            label={t("customShare")}
            labelHidden
          />
        </div>
      </div>
    </PanelDetail>
  );
}
