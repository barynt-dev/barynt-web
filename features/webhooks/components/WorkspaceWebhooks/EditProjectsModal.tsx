"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import type {
  WebhookProjectRef,
  WebhookScopeView,
} from "@/features/webhooks/types";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import type { ProjectPick } from "@/lib/webhooks/scope";
import { ProjectPicker } from "./ProjectPicker";
import styles from "./workspaceWebhooks.module.scss";

interface Props {
  url: string;
  scope: WebhookScopeView;
  projects: WebhookProjectRef[];
  mayPickAll: boolean;
  /** Saves the pick. `null` = done, otherwise the error text to show. */
  onSave: (pick: ProjectPick) => Promise<string | null>;
  close: () => void;
  /** A bottom sheet (phone) instead of a dialog. */
  sheet?: boolean;
}

/**
 * "Change projects" for an existing webhook (BARY-265) — the same picker as
 * at creation. Projects already picked that the author can't see aren't in
 * the list and stay picked (`kept`).
 */
export function EditProjectsModal({
  url,
  scope,
  projects,
  mayPickAll,
  onSave,
  close,
  sheet,
}: Props) {
  const t = useTranslations();
  const [initial] = useState<ProjectPick>(() =>
    scope.kind === "all"
      ? "all"
      : scope.kind === "some"
        ? scope.projects.map((p) => p.id)
        : [],
  );
  const [pick, setPick] = useState<ProjectPick>(initial);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);
  const kept = scope.kind === "some" ? scope.hidden : 0;

  // Same as before (in any order) means nothing to save — like the filter.
  const changed =
    pick === "all" || initial === "all"
      ? pick !== initial
      : pick.length !== initial.length ||
        pick.some((id) => !initial.includes(id));
  const canSave =
    changed && (pick === "all" || pick.length > 0 || kept > 0) && !isPending;

  const save = () => {
    if (!canSave) return;
    startTransition(async () => {
      const failure = await onSave(pick);
      if (failure) setError(failure);
      else close();
    });
  };

  const Header = sheet ? SheetHeader : ModalHeader;

  return (
    <Modal
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      <Header
        title={t("webhooks.projectsEditTitle")}
        onClose={close}
        closeLabel={t("actions.close")}
      />

      <ModalBody ref={bodyRef} className={styles.modalBody}>
        <code className={styles.modalUrl}>{url}</code>
        <ProjectPicker
          projects={projects}
          mayPickAll={mayPickAll}
          value={pick}
          onChange={setPick}
          disabled={isPending}
          kept={kept}
        />
        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}
      </ModalBody>

      <ModalFooter>
        {!sheet && (
          <Button
            size={sheet ? "lg" : "md"}
            variant="ghost"
            disabled={isPending}
            onClick={close}
          >
            {t("actions.cancel")}
          </Button>
        )}
        <Button
          size={sheet ? "lg" : "md"}
          variant="primary"
          disabled={!canSave}
          onClick={save}
        >
          {isPending ? t("webhooks.saving") : t("actions.save")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
