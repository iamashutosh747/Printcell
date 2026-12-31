import { ThemeToggle } from "@/components/theme-toggle";
import { SignInForm } from "./form";

const PROBLEMS: Record<string, string> = {
  load: "Can't load your account. Try again in a minute.",
  inactive: "This login can't use the portal. Ask an admin.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ problem?: string }> }) {
  const { problem } = await searchParams;
  return (
    <main className="signin">
      <div className="signin-theme"><ThemeToggle /></div>
      <SignInForm problem={(problem && PROBLEMS[problem]) || ""} />
    </main>
  );
}
