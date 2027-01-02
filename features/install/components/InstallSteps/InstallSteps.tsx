"use client";

import { Icon } from "@iconify/react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { InstallState } from "../../installState";
import styles from "./installSteps.module.scss";

interface Step {
  /** The button's own symbol, as the browser shows it. */
  icon: string;
  /** What to do, the button's name in bold. */
  text: React.ReactNode;
}

const SYSTEM_NAMES = { ios: "iOS", android: "Android", other: null } as const;
const BROWSER_NAMES = {
  safari: "Safari",
  chrome: "Chrome",
  firefox: "Firefox",
  edge: "Edge",
  samsung: "Samsung Internet",
  other: null,
} as const;

type StepsState = Pick<
  InstallState,
  "platform" | "browser" | "iosMajor" | "inApp" | "shareSpot"
>;

/**
 * How to put Barynt on the home screen by hand, for the device at hand
 * (BARY-350): the symbols the browser itself shows, so they're recognised
 * at a glance; on iOS the way to Share for that version (behind "⋯" from
 * iOS 26 on an iPhone, the toolbar before, the top bar on an iPad); and
 * inside another app's browser, the way out to the real one first. All on
 * one view — no paging. Shared by the card and the window.
 */
export function InstallSteps({ state }: { state: StepsState }) {
  const t = useTranslations("install");
  const bold = (chunks: React.ReactNode) => <b>{chunks}</b>;

  if (state.inApp) return <OpenInBrowser state={state} />;

  let steps: Step[] | null = null;
  if (state.platform === "ios") {
    const share: Step = {
      icon: "lucide:share",
      text: t.rich(
        state.shareSpot === "bar"
          ? "iosShareBar"
          : state.shareSpot === "top"
            ? "iosShareTop"
            : state.shareSpot === "more"
              ? "iosShareAfterMore"
              : "iosShareBrowser",
        { b: bold },
      ),
    };
    steps = [
      ...(state.shareSpot === "more"
        ? [{ icon: "lucide:ellipsis", text: t.rich("iosMore", { b: bold }) }]
        : []),
      share,
      {
        icon: "lucide:square-plus",
        text: t.rich("iosAddToHome", { b: bold }),
      },
    ];
  } else if (state.platform === "android") {
    steps = [
      {
        icon: "lucide:ellipsis-vertical",
        text: t.rich("androidMenu", { b: bold }),
      },
      { icon: "lucide:download", text: t.rich("androidInstall", { b: bold }) },
    ];
  }

  if (!steps) return <p className={styles.note}>{t("desktop")}</p>;

  return (
    <>
      <ol className={styles.steps} data-system={state.platform}>
        {steps.map((step, index) => (
          <li key={step.icon}>
            <span className={styles.glyph}>
              <Icon icon={step.icon} width={20} aria-hidden="true" />
            </span>
            <span>
              <span className={styles.number}>{index + 1}</span> {step.text}
            </span>
          </li>
        ))}
      </ol>
      {state.platform === "ios" && (
        <p className={styles.note}>
          <Icon icon="lucide:info" width={14} aria-hidden="true" />
          {t("iosSignIn")}
        </p>
      )}
      <Detected state={state} />
    </>
  );
}

/** Inside Instagram, Slack & co.: out to the real browser, link at hand. */
function OpenInBrowser({ state }: { state: StepsState }) {
  const t = useTranslations("install");
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const browser = state.platform === "ios" ? "Safari" : "Chrome";
  // The instance itself is enough to install from; no filters or issue in
  // the clipboard.
  const link = typeof window === "undefined" ? "" : window.location.origin;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("yes");
    } catch {
      // Many in-app browsers allow no clipboard (BARY-353): the link to
      // select by hand instead.
      setCopied("failed");
    }
  };

  return (
    <>
      <p className={styles.lead}>{t("inAppLead", { browser })}</p>
      <ol className={styles.steps} data-system={state.platform}>
        <li>
          <span className={styles.glyph}>
            <Icon
              icon={
                state.platform === "ios"
                  ? "lucide:share"
                  : "lucide:ellipsis-vertical"
              }
              width={20}
              aria-hidden="true"
            />
          </span>
          <span>{t.rich("inAppStep", { browser, b: (c) => <b>{c}</b> })}</span>
        </li>
      </ol>
      {copied === "failed" ? (
        <>
          <p className={styles.note} role="status">
            {t("copyFailed", { browser })}
          </p>
          <input
            className={styles.link}
            readOnly
            value={link}
            aria-label={t("copyLink")}
            onFocus={(e) => e.currentTarget.select()}
            // biome-ignore lint/a11y/noAutofocus: the one thing to do now is select it.
            autoFocus
          />
        </>
      ) : (
        <button type="button" className={styles.copy} onClick={copy}>
          <Icon
            icon={copied === "yes" ? "lucide:check" : "lucide:link"}
            width={16}
            aria-hidden="true"
          />
          <span role="status">
            {copied === "yes" ? t("linkCopied") : t("copyLink")}
          </span>
        </button>
      )}
      <Detected state={state} />
    </>
  );
}

/** "Recognised: iOS 26 · Safari" — so a wrong guess is easy to spot. */
function Detected({ state }: { state: StepsState }) {
  const t = useTranslations("install");
  const system = SYSTEM_NAMES[state.platform];
  if (!system) return null;
  const label = [
    state.iosMajor ? `${system} ${state.iosMajor}` : system,
    BROWSER_NAMES[state.browser],
  ]
    .filter(Boolean)
    .join(" · ");
  return <p className={styles.detected}>{t("detected", { label })}</p>;
}
