import { LoginLinkForm } from "@/features/auth/components/LoginLinkForm/LoginLinkForm";
import { peekLoginLink } from "@/lib/login-link";

// A one-time sign-in link from `barynt login-link` (BARY-270). Looking at
// the link doesn't use it up — the button on the page does.
export default async function LoginLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const link = await peekLoginLink(token);
  return (
    <LoginLinkForm
      token={token}
      email={link?.email ?? null}
      valid={Boolean(link)}
    />
  );
}
