"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { InlinePicker } from "@/components/ui/atoms/InlinePicker/InlinePicker";
import { Input } from "@/components/ui/atoms/Input/Input";
import { SelectMenu } from "@/components/ui/atoms/SelectMenu/SelectMenu";
import {
  type CheckGroup,
  CheckGroups,
} from "@/components/ui/layout/CheckGroups/CheckGroups";
import { ModalFooter } from "@/components/ui/layout/Modal/components/ModalFooter";
import { ModalHeader } from "@/components/ui/layout/Modal/components/ModalHeader";
import { SheetHeader } from "@/components/ui/layout/Modal/components/SheetHeader";
import { Modal, ModalBody } from "@/components/ui/layout/Modal/Modal";
import { API_SCOPES, type ApiScope } from "@/lib/api/scopes";
import { useSwipeToClose } from "@/lib/utils/useSwipeToClose";
import styles from "./accountApiKeys.module.scss";

type ExpiryChoice = "never" | "30" | "60" | "90";

/** The resources in `API_SCOPES`' order — one group each, read before
 *  write. */
type ApiResource = ApiScope extends `${infer R}:${string}` ? R : never;
const RESOURCES = [
  ...new Set(API_SCOPES.map((scope) => scope.split(":")[0] as ApiResource)),
];

export interface NewApiKeyInput {
  name: string;
  scopes: ApiScope[];
  expiresAt: Date | undefined;
}

interface NewApiKeyModalProps {
  /** One sentence per scope, translated by the caller. */
  scopeDesc: Record<ApiScope, string>;
  /** Creates the key. `null` = done, otherwise the error text to show. */
  onCreate: (input: NewApiKeyInput) => Promise<string | null>;
  close: () => void;
  /** A bottom sheet (phone) instead of a dialog. */
  sheet?: boolean;
}

/**
 * "New key": name, expiry and the scopes it may use. A dialog from a tablet
 * up, a bottom sheet on a phone (`sheet`). The one-time reveal of the secret
 * stays on the page (`AccountApiKeys`), so it isn't lost with this window.
 */
export function NewApiKeyModal({
  scopeDesc,
  onCreate,
  close,
  sheet,
}: NewApiKeyModalProps) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Set<ApiScope>>(new Set());
  const [expiry, setExpiry] = useState<ExpiryChoice>("90");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const bodyRef = useRef<HTMLDivElement>(null);
  const swipe = useSwipeToClose(close, bodyRef);

  const scopeGroups: CheckGroup[] = RESOURCES.map((resource) => ({
    id: resource,
    label: t(`apiKeys.res_${resource}`),
    items: API_SCOPES.filter((scope) => scope.startsWith(`${resource}:`)).map(
      (scope) => ({
        id: scope,
        label: scope.endsWith(":read")
          ? t("apiKeys.actionRead")
          : t("apiKeys.actionWrite"),
        hint: scopeDesc[scope],
        code: scope,
      }),
    ),
  }));

  const canCreate = !!name.trim() && scopes.size > 0 && !isPending;

  const create = () => {
    if (!canCreate) return;
    startTransition(async () => {
      const failure = await onCreate({
        name: name.trim(),
        scopes: [...scopes],
        expiresAt:
          expiry === "never"
            ? undefined
            : new Date(Date.now() + Number(expiry) * 24 * 60 * 60 * 1000),
      });
      if (failure) setError(failure);
      else close();
    });
  };

  return (
    <Modal
      variant={sheet ? "sheet" : "dialog"}
      style={sheet ? swipe.style : undefined}
      {...(sheet ? swipe.handlers : {})}
    >
      {sheet ? (
        <SheetHeader
          title={t("apiKeys.newKey")}
          onClose={close}
          closeLabel={t("actions.close")}
        />
      ) : (
        <ModalHeader
          title={t("apiKeys.newKey")}
          onClose={close}
          closeLabel={t("actions.close")}
        />
      )}

      <ModalBody ref={bodyRef} className={styles.modalBody}>
        <div className={styles.formTop}>
          <Input
            autoFocus={!sheet}
            label={t("fields.name")}
            placeholder={t("apiKeys.namePlaceholder")}
            value={name}
            disabled={isPending}
            onChange={(e) => setName(e.target.value)}
          />
          <div className={styles.field}>
            <span className={styles.fieldLabel}>
              {t("apiKeys.expiryFieldLabel")}
            </span>
            <InlinePicker
              trigger={
                <button type="button" className={styles.expiryTrigger}>
                  {expiry === "never"
                    ? t("apiKeys.expiryNever")
                    : t("apiKeys.expiresInDays", { count: Number(expiry) })}
                  <Icon icon="lucide:chevron-down" width={14} />
                </button>
              }
              width={200}
              stop
            >
              {(closePicker) => (
                <SelectMenu
                  items={[
                    { value: "never", label: t("apiKeys.expiryNever") },
                    {
                      value: "30",
                      label: t("apiKeys.expiresInDays", { count: 30 }),
                    },
                    {
                      value: "60",
                      label: t("apiKeys.expiresInDays", { count: 60 }),
                    },
                    {
                      value: "90",
                      label: t("apiKeys.expiresInDays", { count: 90 }),
                    },
                  ]}
                  value={expiry}
                  onPick={(value) => {
                    setExpiry(value as ExpiryChoice);
                    closePicker();
                  }}
                  onClose={closePicker}
                />
              )}
            </InlinePicker>
          </div>
        </div>

        <div className={styles.scopeSection}>
          <span className={styles.fieldLabel}>{t("apiKeys.scopesLabel")}</span>
          <CheckGroups
            label={t("apiKeys.scopesLabel")}
            groups={scopeGroups}
            value={scopes}
            onChange={(next) => setScopes(next as Set<ApiScope>)}
            disabled={isPending}
            searchPlaceholder={t("apiKeys.scopeSearch")}
            presets={[
              {
                id: "read",
                label: t("apiKeys.presetRead"),
                ids: API_SCOPES.filter((scope) => scope.endsWith(":read")),
              },
              {
                id: "all",
                label: t("apiKeys.presetAll"),
                ids: [...API_SCOPES],
              },
            ]}
          />
        </div>

        {error && (
          <p className={styles.error} role="alert">
            <Icon icon="lucide:circle-alert" width={14} />
            {error}
          </p>
        )}
      </ModalBody>

      <ModalFooter>
        {!sheet && (
          <Button variant="ghost" disabled={isPending} onClick={close}>
            {t("actions.cancel")}
          </Button>
        )}
        <Button variant="primary" disabled={!canCreate} onClick={create}>
          {t("apiKeys.create")}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
