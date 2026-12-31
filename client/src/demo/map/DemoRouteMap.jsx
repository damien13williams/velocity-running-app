import { useState } from "react";
import basemap from "./centralParkBasemap.json";
import { mappedGpx, mileSplits, visibleSegments, totalDistance, totalElapsed } from "./syntheticMappedRun.js";
import { formatElapsedTime } from "../../training.js";

const [west,south,,north] = basemap.bounds;
const scale=basemap.height/(north-south);
const project=([lon,lat])=>[(lon-west)*Math.cos((north+south)/2*Math.PI/180)*scale,(north-lat)*scale];
const line=s=>[project(s.start),project(s.end)].map(p=>p.join(",")).join(" ");
const mapButton="rounded-lg border border-slate-500 bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300 disabled:opacity-50";
const splits=mileSplits();
const paceColor=p=>p<445?"#b8f644":p<467?"#e6ef65":"#fbbf45";
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
function MapPanel() {
  const [hideEnds,setHideEnds]=useState(false);
  const [zoom,setZoom]=useState(1);
  const [center,setCenter]=useState([basemap.width/2,basemap.height/2]);
  const visible=visibleSegments(hideEnds);
  const w=basemap.width/zoom,h=basemap.height/zoom;
  const x=clamp(center[0]-w/2,0,basemap.width-w),y=clamp(center[1]-h/2,0,basemap.height-h);
  const [start,end]=[project(visible[0].start),project(visible.at(-1).end)];
  const pan=(dx,dy)=>setCenter([clamp(x+w/2+dx*w*.25,w/2,basemap.width-w/2),clamp(y+h/2+dy*h*.25,h/2,basemap.height-h/2)]);
  const reset=()=>{setZoom(1);setCenter([basemap.width/2,basemap.height/2]);};
  return <section aria-label="Fictional GPS street map" className="overflow-hidden rounded-xl border border-slate-700 bg-slate-900 p-3 text-slate-100 sm:p-4">
    <div className="mb-3 flex flex-wrap items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-widest text-lime-300">Route intelligence</p><h3 className="mt-1 text-lg font-bold">Central Park progression</h3><p className="text-xs text-slate-300">Fictional GPS · real local basemap</p></div><span className="rounded-full border border-slate-500 px-2 py-1 text-xs text-lime-300">Offline demo</span></div>
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div className="min-w-0 rounded-lg border border-slate-600 bg-[#131d29]">
        <svg viewBox={`${x} ${y} ${w} ${h}`} role="img" aria-label="Central Park geographic streets and pace-colored fictional GPS track; start lime, finish dark" className="block max-h-[25rem] w-full rounded-t-lg">
          <rect width={basemap.width} height={basemap.height} fill="#161f2c"/>
          <path d={basemap.paths.park} fill="#253e35" stroke="#344b3c" strokeWidth=".7"/>
          <path d={basemap.paths.water} fill="#233f57" stroke="#3c566c" strokeWidth=".6"/>
          <path d={basemap.paths.path} fill="none" stroke="#52645b" strokeWidth=".8"/>
          <path d={basemap.paths.minor} fill="none" stroke="#43536a" strokeWidth="1.1"/>
          <path d={basemap.paths.major} fill="none" stroke="#697789" strokeWidth="2.4"/>
          <text x={basemap.width*.47} y={basemap.height*.49} fill="#bee0bc" fontSize="13" fontWeight="500" textAnchor="middle">CENTRAL PARK</text>
          {visible.map((s,i)=><polyline key={i} points={line(s)} fill="none" stroke="#0c1520" strokeWidth={8.5/zoom} strokeLinecap="round" />)}
          {visible.map((s,i)=><polyline key={i} data-route-segment="" points={line(s)} fill="none" stroke={paceColor(s.pace)} strokeWidth={5.8/zoom} strokeLinecap="round"/>)}
          <circle data-start-marker="" cx={start[0]} cy={start[1]} r={7/zoom} fill="#bcf54b" stroke="#fff" strokeWidth={1.8/zoom}/>
          <circle data-finish-marker="" cx={end[0]} cy={end[1]} r={7/zoom} fill="#142132" stroke="#fff" strokeWidth={1.8/zoom}/>
        </svg>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] text-slate-200"><span>● Lime start · ○ Dark finish</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="text-slate-200 underline">© OpenStreetMap contributors</a></div>
        <div className="flex flex-wrap gap-1 border-t border-slate-600 p-2" aria-label="Map controls">
          <button type="button" className={mapButton} onClick={()=>setZoom(v=>Math.min(3,v+.5))} aria-label="Zoom in" disabled={zoom>=3}>+</button><button type="button" className={mapButton} onClick={()=>setZoom(v=>Math.max(1,v-.5))} aria-label="Zoom out" disabled={zoom<=1}>−</button>
          {[["←",-1,0,"Pan left"],["↑",0,-1,"Pan up"],["↓",0,1,"Pan down"],["→",1,0,"Pan right"]].map(([label,dx,dy,name])=><button key={name} type="button" className={mapButton} onClick={()=>pan(dx,dy)} aria-label={name} disabled={zoom===1}>{label}</button>)}
          <button type="button" className={mapButton} onClick={reset}>Fit route</button>
        </div>
      </div>
      <div className="space-y-3">
        <div className="rounded-lg bg-slate-800 p-3"><p className="text-xs font-semibold uppercase text-slate-300">GPS distance</p><p className="text-3xl font-black tabular-nums text-lime-300">{(totalDistance/1609.344).toFixed(2)} <span className="text-sm font-semibold text-slate-300">mi</span></p><p className="mt-1 text-sm text-slate-200">{formatElapsedTime(totalElapsed)} · {formatElapsedTime(Math.round(totalElapsed/(totalDistance/1609.344)))}/mi</p></div>
        <div><p className="mb-2 text-xs font-bold uppercase tracking-wider text-lime-300">Mile splits</p><ol className="space-y-2">{splits.map((s,i)=><li className="grid grid-cols-[2rem_1fr_3rem] items-center gap-2 text-xs" key={i}><span>{s.miles>.999?i+1:"Last"}</span><span className="h-2 overflow-hidden rounded bg-slate-700"><span className="block h-full rounded" style={{width:`${Math.min(100,390/s.pace*100)}%`,backgroundColor:paceColor(s.pace)}} /></span><span className="text-right font-semibold">{formatElapsedTime(Math.round(s.pace))}</span></li>)}</ol><p className="mt-2 text-[11px] text-slate-300">Lime is faster · amber is slower</p></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={hideEnds} onChange={e=>setHideEnds(e.target.checked)} className="accent-lime-300" /> Hide first and last 300 m</label>
        <p className="text-xs text-slate-300">This is a visibility preview, not a sharing feature. Hiding endpoints does not guarantee anonymity.</p>
      </div>
    </div><p className="mt-3 text-[11px] leading-relaxed text-slate-300">Public map geography is bundled with the demo. The route and pace are fictional; no map provider, actual athlete data or network connection is used.</p>
  </section>;
}

export default function DemoRouteMap({show,onPreview,buttonClass}) {
  return <><button type="button" className={buttonClass} onClick={()=>onPreview(new File([mappedGpx()],"fictional-map.gpx"),true)}>Preview fictional mapped GPX run</button>{show && <MapPanel />}</>;
}
