import { APPS, type AppKey } from "@/lib/apps";
import { requireApp } from "@/lib/session";
import { OpenCurrent } from "./open-current";

/** Stands in for an app that has not moved yet. The access check here is the real one. */
export async function PendingApp({ app }: { app: AppKey }) {
  await requireApp(app);
  const { name, ink } = APPS.find((a) => a.key === app)!;
  return (
    <main>
      <header className="bar"><h1>{name}</h1></header>
      <section className="sheet narrow" style={{ "--band": ink } as React.CSSProperties}>
        <h2>Not moved yet</h2>
        <div className="pending">
          <p>This page will hold {name}. Until then, use the current one.</p>
          <OpenCurrent app={app} name={name} />
        </div>
      </section>
    </main>
  );
}
