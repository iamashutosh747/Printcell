import { Line, type Spark } from "../dash";

/** A strip of plain figures, each with what it means. */
export default function Figures({ items }: { items: { label: string; value: React.ReactNode; note?: string; spark?: Spark }[] }) {
  return (
    <dl className="figs">
      {items.map((f) => (
        <div className="fig" key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.value}{f.note && <small>{f.note}</small>}{f.spark && <Line spark={f.spark} />}</dd>
        </div>
      ))}
    </dl>
  );
}
