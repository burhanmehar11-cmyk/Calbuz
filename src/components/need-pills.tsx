/** Things to tick, each with how many a visit needs when there's more than one. Read with readNeeds. */
export function NeedPills({ items }: { items: { id: string; name: string; max: number; needed?: number }[] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-2">
      {items.map((x) => (
        <div key={x.id} className="group/need inline-flex items-center gap-2">
          <label>
            <input type="checkbox" name="needs" value={x.id} defaultChecked={!!x.needed} className="peer sr-only" />
            <span className="btn-sm btn cursor-pointer border border-line bg-surface peer-checked:border-brand peer-checked:bg-tint peer-checked:text-brand peer-focus-visible:outline-2 peer-focus-visible:outline-brand">{x.name}</span>
          </label>
          {x.max > 1 ? (
            <label key={x.max} className="mr-2 hidden items-center gap-1.5 text-sm text-muted group-has-[:checked]/need:inline-flex">
              needs
              <input type="number" name={`needed:${x.id}`} min={1} max={x.max} defaultValue={Math.min(x.needed ?? 1, x.max)} aria-label={`${x.name} needs how many`} className="field w-16 px-2 py-1.5 text-center" />
            </label>
          ) : null}
        </div>
      ))}
    </div>
  );
}
