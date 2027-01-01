import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/atoms/Button/Button";
import buttonStyles from "@/components/ui/atoms/Button/button.module.scss";
import { MessageCard } from "@/components/ui/layout/MessageCard/MessageCard";
import { logout } from "@/features/auth/actions";
import { Link } from "@/i18n/navigation";
import { getAccess, PLATFORM } from "@/lib/permissions";
import styles from "./noWorkspace.module.scss";

/**
 * For an account without a workspace when it can't make one either:
 * creation is off and the default workspace to join is suspended or gone.
 * Sending it to `/create-workspace` looped — that page sends it straight
 * back (BARY-320).
 *
 * Platform administration doesn't need a workspace: whoever may use it gets
 * a way there — a platform admin who suspended the default workspace would
 * otherwise only find "Sign out" (BARY-337).
 */
export async function NoWorkspace() {
  const t = await getTranslations();
  const canAdminister = (await getAccess(PLATFORM)).has("platform.access");
  return (
    <MessageCard
      icon="lucide:building-2"
      title={t("noWorkspace.title")}
      text={t("noWorkspace.text")}
    >
      <div className={styles.actions}>
        {canAdminister && (
          <Link
            href="/admin"
            className={[
              buttonStyles.btn,
              buttonStyles.primary,
              buttonStyles.md,
            ].join(" ")}
          >
            {t("noWorkspace.admin")}
          </Link>
        )}
        <form action={logout}>
          <Button type="submit" variant="outline">
            {t("nav.signOut")}
          </Button>
        </form>
      </div>
    </MessageCard>
  );
}
