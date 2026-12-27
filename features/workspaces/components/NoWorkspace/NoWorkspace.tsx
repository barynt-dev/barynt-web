import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/atoms/Button/Button";
import { MessageCard } from "@/components/ui/layout/MessageCard/MessageCard";
import { logout } from "@/features/auth/actions";

/**
 * For an account without a workspace when it can't make one either:
 * creation is off and the default workspace to join is suspended or gone.
 * Sending it to `/create-workspace` looped — that page sends it straight
 * back (BARY-320).
 */
export async function NoWorkspace() {
  const t = await getTranslations();
  return (
    <MessageCard
      icon="lucide:building-2"
      title={t("noWorkspace.title")}
      text={t("noWorkspace.text")}
    >
      <form action={logout}>
        <Button type="submit" variant="outline">
          {t("nav.signOut")}
        </Button>
      </form>
    </MessageCard>
  );
}
