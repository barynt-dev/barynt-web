"use client";

import {
  DeleteWorkflowValueModal,
  type DeleteWorkflowValueModalProps,
} from "@/features/workflow/components/DeleteWorkflowValueModal/DeleteWorkflowValueModal";
import {
  WorkflowValueModal,
  type WorkflowValueTarget,
} from "@/features/workflow/components/WorkflowValueModal/WorkflowValueModal";
import { useModal } from "@/lib/context";
import { PHONE_QUERY, useMediaQuery } from "@/lib/utils/useMediaQuery";

/**
 * Opens the workflow windows: a bottom sheet on a phone, a dialog from a
 * tablet up — the same choice `useOpenCustomFieldModal` makes.
 */
export function useWorkflowModals(workspaceId: string, projectId?: string) {
  const { openModal } = useModal();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const placement = isPhone ? ({ placement: "bottom" } as const) : undefined;

  return {
    openValue: (target: WorkflowValueTarget & { onDone: () => void }) =>
      openModal(
        ({ close }) => (
          <WorkflowValueModal
            {...target}
            workspaceId={workspaceId}
            projectId={projectId}
            close={close}
            sheet={isPhone}
          />
        ),
        placement,
      ),
    openDelete: (
      props: Omit<DeleteWorkflowValueModalProps, "close" | "sheet">,
    ) =>
      openModal(
        ({ close }) => (
          <DeleteWorkflowValueModal {...props} close={close} sheet={isPhone} />
        ),
        placement,
      ),
  };
}
