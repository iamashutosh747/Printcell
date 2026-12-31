import { Today } from "@/components/portal/today";
import { canOpen } from "@/lib/access";
import { APPS } from "@/lib/apps";
import { requireMe } from "@/lib/session";
import "./portal.css";

export default async function Home() {
  const me = await requireMe();
  return <Today apps={APPS.filter((a) => canOpen(me, a.key)).map((a) => a.key)} />;
}
