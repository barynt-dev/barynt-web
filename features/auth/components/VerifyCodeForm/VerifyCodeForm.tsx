"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/atoms/Button/Button";
import { sendMagicLink } from "@/features/auth/actions";
import { AuthCard } from "@/features/auth/components/AuthCard/AuthCard";
import { Link } from "@/i18n/navigation";
import styles from "./verifyCodeForm.module.scss";

const CODE_LENGTH = 8;

interface VerifyCodeFormProps {
  email: string;
  callbackUrl?: string;
}

/**
 * Its own page instead of an inline field below the "send magic link"
 * button: eight individual boxes for the code from the email (`auth.ts`'s
 * `generateMagicCode()` — same alphabet, same length). Verification happens
 * via `fetch` against the same next-auth route the link also targets
 * (`/api/auth/callback/nodemailer`) — on success, the response already sets
 * the session cookie, a plain redirect afterward is enough to be signed in.
 * A failure deliberately stays on this page instead of landing on
 * next-auth's `pages.error` destination: this way the entered email is
 * preserved, and a retry doesn't require typing it again.
 */
export function VerifyCodeForm({ email, callbackUrl }: VerifyCodeFormProps) {
  const t = useTranslations();
  const [digits, setDigits] = useState<string[]>(() =>
    Array(CODE_LENGTH).fill(""),
  );
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!seconds) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  const [isVerifying, startVerifying] = useTransition();
  const [isResending, startResending] = useTransition();
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  // `isVerifying` (from useTransition) only takes effect after the next
  // render — between the auto-submit on the eighth character and a click on
  // "confirm code" (the button is, after all, no longer disabled once every
  // box is full), a second call can still slip through. next-auth's
  // magic-link token is single-use — two nearly simultaneous requests
  // trigger two full navigations (`window.location.href`), and the second
  // one then sees an invitation the first has just already accepted. This
  // ref locks synchronously, before React even re-renders.
  const verifyingRef = useRef(false);

  const verify = (fullCode: string) => {
    if (verifyingRef.current || isResending) return;
    verifyingRef.current = true;
    setError("");
    startVerifying(async () => {
      const params = new URLSearchParams({
        token: fullCode,
        email,
        callbackUrl: callbackUrl || "/",
      });
      // Ask Auth.js for the destination instead of streaming the whole
      // dashboard into fetch immediately before the browser loads it again.
      try {
        const res = await fetch(`/api/auth/callback/nodemailer?${params}`, {
          headers: { "X-Auth-Return-Redirect": "1" },
          redirect: "error",
        });
        if (!res.ok) throw new Error("Verification request failed");
        const { url } = await res.json();
        if (
          url &&
          !new URL(url, window.location.origin).searchParams.has("error")
        ) {
          window.location.assign(callbackUrl || "/");
          return;
        }
        setError(t("login.codeInvalid"));
      } catch {
        setError(t("login.verifyFailed"));
      }
      setDigits(Array(CODE_LENGTH).fill(""));
      verifyingRef.current = false;
      requestAnimationFrame(() => inputRefs.current[0]?.focus());
    });
  };

  const fillFrom = (index: number, chars: string) => {
    const next = [...digits];
    let i = index;
    for (const ch of chars) {
      if (i >= CODE_LENGTH) break;
      next[i] = ch;
      i++;
    }
    setDigits(next);
    const focusIndex = Math.min(i, CODE_LENGTH - 1);
    // Move synchronously so the next keystroke cannot hit a full maxLength=1 field.
    inputRefs.current[focusIndex]?.focus();
    if (next.every(Boolean)) verify(next.join(""));
  };

  const onChange = (index: number, raw: string) => {
    const clean = raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (clean) {
      fillFrom(index, clean.slice(-1));
      return;
    }
    const next = [...digits];
    next[index] = "";
    setDigits(next);
  };

  const onPaste = (
    index: number,
    e: React.ClipboardEvent<HTMLInputElement>,
  ) => {
    e.preventDefault();
    const clean = e.clipboardData
      .getData("text")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    if (clean) fillFrom(index, clean);
  };

  const onKeyDown = (
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      e.preventDefault();
      const next = [...digits];
      next[index - 1] = "";
      setDigits(next);
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < CODE_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const resend = () => {
    if (seconds || isResending || verifyingRef.current) return;
    setError("");
    startResending(async () => {
      const result = await sendMagicLink(email, callbackUrl);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setDigits(Array(CODE_LENGTH).fill(""));
      setSeconds(30);
    });
  };

  const isComplete = digits.every(Boolean);

  return (
    <AuthCard
      title={t("login.verifyTitle")}
      subtitle={t("login.verifySubtitle", { email })}
      error={error}
      extra={
        <div className={styles.links}>
          <button
            type="button"
            className={styles.link}
            disabled={isResending || isVerifying || seconds > 0}
            onClick={resend}
          >
            {seconds
              ? t("login.resendWait", { seconds })
              : t("login.resendCode")}
          </button>
          <Link href="/login" className={styles.link}>
            {t("login.backToLogin")}
          </Link>
        </div>
      }
    >
      <div className={styles.boxes}>
        {digits.map((digit, i) => (
          <input
            key={`code-box-${
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed length that's never reordered (CODE_LENGTH)
              i
            }`}
            ref={(el) => {
              inputRefs.current[i] = el;
            }}
            className={styles.box}
            value={digit}
            inputMode="text"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={1}
            disabled={isVerifying || isResending}
            aria-label={`${t("login.codeLabel")} ${i + 1}/${CODE_LENGTH}`}
            onChange={(e) => onChange(i, e.target.value)}
            onPaste={(e) => onPaste(i, e)}
            onKeyDown={(e) => onKeyDown(i, e)}
          />
        ))}
      </div>

      <Button
        type="button"
        variant="primary"
        size="lg"
        full
        disabled={!isComplete || isVerifying || isResending}
        onClick={() => verify(digits.join(""))}
      >
        {t("login.verifyCode")}
      </Button>
    </AuthCard>
  );
}
