// Small SVG charts, no chart library.
export function Bars({ title, data }: { title: string; data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value)), w = 100 / data.length;
  return (<figure className="rounded-2xl border border-line bg-surface p-4">
    <figcaption className="flex justify-between text-sm font-bold"><span>{title}</span><span className="tabular-nums">{data.reduce((a, d) => a + d.value, 0).toLocaleString()}</span></figcaption>
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-3 h-32 w-full" role="img" aria-label={title}>
      {data.map((d, i) => <rect key={d.label} x={i * w + w * 0.15} y={40 - (d.value / max) * 38} width={w * 0.7} height={(d.value / max) * 38 || 0.4} rx="0.8" className="fill-brand"><title>{`${d.label}: ${d.value}`}</title></rect>)}
    </svg>
    <div className="flex justify-between text-[10px] text-mute"><span>{data[0]?.label}</span><span>{data[data.length - 1]?.label}</span></div>
  </figure>);
}
