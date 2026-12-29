/** A figure over its label. Goes in a <dl>. */
export function Sum({ label, value }: { label: string; value: string }) {
  return (
    <div className="card flex flex-col-reverse justify-end p-4 pl-5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}
