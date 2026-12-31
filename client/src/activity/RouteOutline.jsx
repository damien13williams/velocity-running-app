import { maxOutlinePoints } from "./routeOutline.js";

function valid(outline) {
  if (!Array.isArray(outline) || !outline.length || outline.length > 40) return false;
  let count = 0;
  return outline.every(segment => Array.isArray(segment) && segment.length >= 2 &&
    (count += segment.length) <= maxOutlinePoints && segment.every(point => Array.isArray(point) && point.length === 2 &&
      point.every(value => Number.isInteger(value) && value >= 0 && value <= 1000)));
}

export default function RouteOutline({ outline }) {
  if (!valid(outline)) return <p className="text-xs text-slate-600">No usable GPS route outline was found in this activity.</p>;
  const start = outline[0][0], end = outline.at(-1).at(-1);
  return <section className="space-y-2 rounded-lg border border-slate-300 bg-white p-3" aria-label="Private route outline">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">Private route outline</h3><span className="rounded bg-lime-50 px-2 py-1 text-xs font-semibold text-slate-700">Device only</span></div>
    <svg viewBox="0 0 1000 1000" className="mx-auto h-auto max-h-56 w-full rounded-lg bg-slate-100" role="img" aria-label="Approximate relative route shape, green dot start and dark dot finish, no geographic labels">
      {[250,500,750].map(n => <g key={n} stroke="#cbd5e1" strokeWidth="2" opacity=".65"><path d={`M ${n} 15 V 985`}/><path d={`M 15 ${n} H 985`}/></g>)}
      {outline.map((segment, index) => <polyline key={index} points={segment.map(pair=>pair.join(",")).join(" ")} fill="none" stroke="#365314" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round"/>)}
      <circle cx={start[0]} cy={start[1]} r="19" fill="#65a30d" stroke="#fff" strokeWidth="7"/><circle cx={end[0]} cy={end[1]} r="19" fill="#142132" stroke="#fff" strokeWidth="7"/>
    </svg>
    <div className="flex gap-4 text-xs text-slate-700"><span>● Green: start</span><span>● Dark: finish</span></div>
    <p className="text-xs text-slate-600">Approximate shape, not a street map or scale. No map service is contacted; the outline is not stored or shared with your coach.</p>
  </section>;
}
