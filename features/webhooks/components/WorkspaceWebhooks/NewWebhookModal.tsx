"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { Input } from "@/components/ui/atoms/Input/Input";
import {
  type CheckGroup,
  CheckGroups,
} from "@/components/ui/layout/CheckGroups/CheckGroups";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type { WebhookProjectRef } from "@/features/webhooks/types";
import {
  checkWebhookUrl,
  type WebhookCreateError,
  type WebhookUrlProblem,
} from "@/features/webhooks/url";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import { WEBHOOK_EVENTS, type WebhookEvent } from "@/lib/webhooks/events";
import type { ProjectPick } from "@/lib/webhooks/scope";
import { FilterPicker } from "./FilterPicker";
import { ProjectPicker } from "./ProjectPicker";
import styles from "./workspaceWebhooks.module.scss";

export interface NewWebhookInput {
  url: string;
  events: WebhookEvent[];
  /** A workspace webhook's projects (BARY-265). */
  projects: ProjectPick;
  /** A personal webhook's filter (BARY-266). */
  onlyMine: boolean;
}

/** What the webhook hears about beyond its events: a workspace webhook's
 *  projects, or a personal one's filter. */
export type NewWebhookScope =
  | { kind: "workspace"; projects: WebhookProjectRef[]; mayPickAll: boolean }
  | { kind: "personal" };

interface NewWebhookModalProps {
  /** One label per event, translated by the caller. */
  eventLabel: Record<WebhookEvent, string>;
  scope: NewWebhookScope;
  /** Creates the webhook. `null` = done, otherwise what went wrong — with
   *  `urlProblem` when it's the address. */
  onCreate: (input: NewWebhookInput) => Promise<WebhookCreateError | null>;
  close: () => void;
  /** A bottom sheet (phone) instead of a dialog. */
  sheet?: boolean;
}

/** The events by what they're about — one block of rows each in step two. */
const EVENT_GROUPS: {
  key: "issues" | "comments" | "views";
  events: WebhookEvent[];
}[] = [
  {
    key: "issues",
    events: ["issue.created", "issue.updated", "issue.deleted"],
  },
  { key: "comments", events: ["comment.created"] },
  { key: "views", events: ["view.created", "view.updated", "view.deleted"] },
];

/**
 * "New webhook", in two steps: where it sends (the address, and the projects
 * it hears about — BARY-265 — or, for a personal webhook, its scope —
 * BARY-266), then what it sends (the events, grouped). A dialog from a
 * tablet up, a bottom sheet on a phone (`sheet`). The one-time reveal of the
 * signing secret stays on the page (`SecretReveal`), so it isn't lost with
 * this window.
 */
export function NewWebhookModal({
  eventLabel,
  scope,
  onCreate,
  close,
  sheet,
}: NewWebhookModalProps) {
  const t = useTranslations();
  const [step, setStep] = useState<1 | 2>(1);
  const [url, setUrl] = useState("");
  // The address is judged once something typed in it is left — not while
  // typing, and not for an empty field (focus moving on as the dialog
  // opens would blur it; "Next" says why it's off anyway).
  const [urlTouched, setUrlTouched] = useState(false);
  // What the server said about the address; gone as soon as it's edited.
  const [serverUrlProblem, setServerUrlProblem] =
    useState<WebhookUrlProblem | null>(null);
  const urlCheck = checkWebhookUrl(url);
  const urlProblem =
    serverUrlProblem ??
    (urlTouched && !urlCheck.ok && urlCheck.problem !== "empty"
      ? urlCheck.problem
      : null);
  const urlError = urlProblem ? t(`webhooks.url_${urlProblem}`) : undefined;
  const urlValid = urlCheck.ok && !serverUrlProblem;

  const [events, setEvents] = useState<Set<WebhookEvent>>(new Set());
  const workspace = scope.kind === "workspace" ? scope : null;
  const [pick, setPick] = useState<ProjectPick>(
    !workspace || workspace.mayPickAll ? "all" : [],
  );
  const [onlyMine, setOnlyMine] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);

  // A new step starts at its top, with focus on its heading: a screen reader
  // reads where it is now, and the keyboard goes on from there. Only once
  // nothing is pending — a disabled field can't take the focus.
  const focusNext = useRef<"heading" | "url" | null>(null);
  const goTo = (to: 1 | 2, focus: "heading" | "url" = "heading") => {
    focusNext.current = focus;
    setStep(to);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `step` is the trigger — the new step's elements exist only after it renders.
  useEffect(() => {
    if (isPending || !focusNext.current) return;
    bodyRef.current?.scrollTo({ top: 0 });
    // Back with an address problem: straight into the field — on a phone
    // only the heading, so the keyboard doesn't pop up uninvited.
    if (focusNext.current === "url" && !sheet) urlRef.current?.focus();
    else headingRef.current?.focus();
    focusNext.current = null;
  }, [step, isPending, sheet]);

  const eventGroups: CheckGroup[] = EVENT_GROUPS.map((group) => ({
    id: group.key,
    label: t(`webhooks.group_${group.key}`),
    hint: group.key === "views" ? t("webhooks.group_viewsHint") : undefined,
    items: group.events.map((event) => ({
      id: event,
      label: eventLabel[event],
      code: event,
    })),
  }));

  const projectsOk = pick === "all" || pick.length > 0;
  const canContinue = urlValid && projectsOk && !isPending;
  const canCreate = canContinue && events.size > 0;

  const next = () => {
    if (!canContinue) {
      setUrlTouched(url.trim() !== "");
      return;
    }
    setError("");
    goTo(2);
  };

  const create = () => {
    if (!canCreate || !urlCheck.ok) return;
    startTransition(async () => {
      const failure = await onCreate({
        url: urlCheck.url,
        events: [...events],
        projects: pick,
        onlyMine,
      });
      if (!failure) return close();
      if (failure.urlProblem) {
        // Shown where it's fixed: back at the field, the rest kept.
        setServerUrlProblem(failure.urlProblem);
        setError("");
        goTo(1, "url");
      } else setError(failure.error);
    });
  };

  const reach = workspace
    ? pick === "all"
      ? t("webhooks.projectsAll")
      : t("webhooks.summaryProjects", { count: pick.length })
    : onlyMine
      ? t("webhooks.filterMine")
      : t("webhooks.filterAll");

  // Step two's footer says why "Create" is off, or what's about to be
  // created. Step one says it at the picker itself ("Select at least one
  // project"), right where it's fixed.
  const footHint =
    step === 1
      ? null
      : events.size === 0
        ? t("webhooks.pickEvent")
        : `${t("webhooks.summaryEvents", { count: events.size })} · ${reach}`;

  return (
    <Modal
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      {sheet ? (
        <SheetHeader
          title={t("webhooks.newWebhook")}
          onClose={close}
          closeLabel={t("actions.close")}
        />
      ) : (
        <ModalHeader
          title={t("webhooks.newWebhook")}
          onClose={close}
          closeLabel={t("actions.close")}
        />
      )}

      {/* One bar per step with its title under it: the current one bright,
          the other quiet. The current title is the heading a step change
          focuses. */}
      <ol className={styles.stepper}>
        {([1, 2] as const).map((n) => {
          const title =
            n === 1 ? t("webhooks.stepWhere") : t("webhooks.stepWhat");
          const current = n === step;
          return (
            <li
              key={n}
              className={styles.step}
              data-on={n <= step || undefined}
              aria-current={current ? "step" : undefined}
            >
              <span className={styles.stepBar} aria-hidden />
              {current ? (
                <h2 ref={headingRef} tabIndex={-1} className={styles.stepName}>
                  <span className={styles.srOnly}>
                    {t("webhooks.stepOf", { step })}:{" "}
                  </span>
                  {title}
                </h2>
              ) : (
                <span className={styles.stepName}>{title}</span>
              )}
            </li>
          );
        })}
      </ol>

      <ModalBody ref={bodyRef} className={styles.modalBody}>
        {step === 1 ? (
          <>
            <div className={styles.urlField} data-valid={urlValid || undefined}>
              <Input
                ref={urlRef}
                autoFocus={!sheet}
                label={t("webhooks.urlLabel")}
                placeholder={t("webhooks.urlPlaceholder")}
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                value={url}
                error={urlError}
                disabled={isPending}
                iconRight={
                  urlValid ? (
                    <Icon
                      icon="lucide:circle-check"
                      width={16}
                      className={styles.urlOkIcon}
                      aria-label={t("webhooks.urlValid")}
                    />
                  ) : undefined
                }
                onChange={(e) => {
                  setUrl(e.target.value);
                  setServerUrlProblem(null);
                }}
                onBlur={() => setUrlTouched(url.trim() !== "")}
                onKeyDown={(e) => {
                  if (e.key === "Enter") next();
                }}
              />
            </div>

            {workspace ? (
              <ProjectPicker
                projects={workspace.projects}
                mayPickAll={workspace.mayPickAll}
                value={pick}
                onChange={setPick}
                disabled={isPending}
              />
            ) : (
              <FilterPicker
                onlyMine={onlyMine}
                onChange={setOnlyMine}
                disabled={isPending}
              />
            )}
          </>
        ) : (
          <>
            <Button
              variant="outline"
              size="md"
              full
              textAlign="left"
              type="button"
              className={styles.urlSummary}
              onClick={() => goTo(1)}
              disabled={isPending}
              aria-label={t("webhooks.urlEditLabel", {
                url: urlCheck.ok ? urlCheck.url : url,
              })}
              icon={
                <Icon
                  icon="lucide:circle-check"
                  width={16}
                  className={styles.urlOkIcon}
                  aria-hidden
                />
              }
            >
              <span className={styles.urlText}>
                {urlCheck.ok ? urlCheck.url : url}
              </span>
              <span className={styles.urlEdit}>
                <Icon icon="lucide:pencil" width={12} />
                {t("webhooks.urlEdit")}
              </span>
            </Button>

            <CheckGroups
              label={t("webhooks.eventsLabel")}
              groups={eventGroups}
              value={events}
              onChange={(next) => setEvents(next as Set<WebhookEvent>)}
              disabled={isPending}
              initiallyOpen="all"
              searchPlaceholder={t("webhooks.eventSearch")}
              presets={[
                {
                  id: "created",
                  label: t("webhooks.presetCreated"),
                  ids: WEBHOOK_EVENTS.filter((e) => e.endsWith(".created")),
                },
                {
                  id: "all",
                  label: t("webhooks.presetAll"),
                  ids: [...WEBHOOK_EVENTS],
                },
              ]}
            />

            {error && (
              <p className={styles.error} role="alert">
                <Icon icon="lucide:circle-alert" width={14} />
                {error}
              </p>
            )}
          </>
        )}
      </ModalBody>

      <ModalFooter
        hint={
          footHint ? (
            <span
              className={styles.footSummary}
              data-need={events.size === 0 || undefined}
              aria-live="polite"
            >
              {footHint}
            </span>
          ) : undefined
        }
      >
        {step === 1 ? (
          !sheet && (
            <Button
              size={sheet ? "lg" : "md"}
              variant="ghost"
              disabled={isPending}
              onClick={close}
            >
              {t("actions.cancel")}
            </Button>
          )
        ) : (
          <Button
            size={sheet ? "lg" : "md"}
            variant="ghost"
            disabled={isPending}
            onClick={() => goTo(1)}
          >
            {t("webhooks.back")}
          </Button>
        )}
        {step === 1 ? (
          <Button
            size={sheet ? "lg" : "md"}
            variant="primary"
            disabled={!canContinue}
            onClick={next}
          >
            {t("webhooks.next")}
          </Button>
        ) : (
          <Button
            size={sheet ? "lg" : "md"}
            variant="primary"
            disabled={!canCreate}
            onClick={create}
          >
            {isPending ? t("webhooks.creating") : t("webhooks.create")}
          </Button>
        )}
      </ModalFooter>
    </Modal>
  );
}
