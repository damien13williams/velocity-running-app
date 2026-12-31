import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { kmPerMile, formatElapsedTime } from "../training";
import { maxBytes } from "./limits";
import { syntheticFit } from "./syntheticFit";
import RouteOutline from "./RouteOutline.jsx";

const demo = import.meta.env.MODE === "demo";
const DemoRouteMap = demo ? lazy(() => import("../demo/map/DemoRouteMap.jsx")) : null;
const invalid = "Cannot preview this file. Choose one recorded GPX track or FIT running activity, up to 4 MiB and under 24 hours.";
const miles = km => (km / kmPerMile).toFixed(2);
const pace = (seconds, km) => km >= 0.01 ? `${formatElapsedTime(Math.round(seconds / (km / kmPerMile)))}/mi` : "—";
const previewButton = "rounded-lg border border-slate-400 bg-white px-3 py-2 font-semibold text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800";

export default function Preview({ plan, canApply = false, onApply }) {
  const [consent, setConsent] = useState(false);
  const [showOutline, setShowOutline] = useState(false);
  const [mappedSample, setMappedSample] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState("");
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);

  function preview(file, mapped = false) {
    stop.current?.();
    setCopied("");
    setMappedSample(demo && mapped && showOutline);
    if (!consent || !file?.size || file.size > maxBytes || !/\.(gpx|fit)$/i.test(file.name)) return setResult(invalid);
    setResult("Reading activity…");
    try {
      const worker = new Worker(new URL("./preview.worker.js", import.meta.url), { type: "module" });
      const timer = setTimeout(() => finish(null), 3000);
      let active = true;
      stop.current = () => {
        active = false;
        clearTimeout(timer);
        worker.terminate();
      };
      function finish(value) {
        if (!active) return;
        stop.current();
        setResult(value || invalid);
      }
      worker.onmessage = event => finish(event.data);
      worker.onerror = () => finish(null);
      worker.postMessage({ file, includeOutline: showOutline });
    } catch {
      stop.current?.();
      setResult(invalid);
    }
  }

  return <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
    <strong>Private activity preview · GPX / FIT</strong>
    <p>Only on this device. Nothing is uploaded or saved by previewing. You can explicitly copy distance and duration to your unsaved workout form. FIT may include heart rate, cadence, timer time and laps.</p>
    <label className="block"><input type="checkbox" checked={consent} onChange={event => {
      stop.current?.();
      setResult(null);
      setCopied("");
      setShowOutline(false);
      setMappedSample(false);
      setConsent(event.target.checked);
    }} /> Allow local analysis of {demo ? "fictional activity data" : "my activity and optional location or heart-rate data"}</label>
    {consent && <label className="block"><input type="checkbox" checked={showOutline} onChange={event => {
      stop.current?.();
      setResult(null);
      setCopied("");
      setShowOutline(event.target.checked);
      setMappedSample(false);
    }} /> Show a private route outline (optional; relative shape only)</label>}
    {consent && (demo ? <div className="flex flex-wrap gap-3"><button type="button" className={previewButton} onClick={() => preview(new File([
      '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="0" lon="0"><time>2026-01-01T00:00:00Z</time></trkpt><trkpt lat="0" lon="0.045"><time>2026-01-01T00:25:00Z</time></trkpt></trkseg></trk></gpx>'
    ], "synthetic.gpx"))}>Preview fictional GPX run</button><button type="button" className={previewButton} onClick={() => preview(new File([syntheticFit({ gps: true })], "synthetic.fit"))}>Preview fictional FIT run</button></div> :
      <input type="file" aria-label="Choose GPX or FIT activity" accept=".gpx,.fit" className="block w-full min-w-0" onChange={event => {
        const file = event.target.files[0];
        event.target.value = "";
        preview(file);
      }} />)}
    {demo && consent && showOutline && <Suspense fallback={<p>Loading fictional map…</p>}><DemoRouteMap show={mappedSample && typeof result === "object" && !!result?.outline} onPreview={preview} buttonClass={previewButton} /></Suspense>}
    <div role="status" className="tabular-nums">{typeof result === "string" ? result : result &&
      <section aria-label="Local activity results" className="space-y-3 rounded-xl border border-slate-300 bg-white p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Device-only activity summary</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <p className="rounded-lg bg-slate-100 p-3 text-base font-semibold">{result.format === "fit" ? "FIT activity" : "GPX track"} {miles(result.km)} mi · Elapsed {formatElapsedTime(result.elapsed)}</p>
          <p className="rounded-lg bg-slate-100 p-3 text-base font-semibold">{result.format === "fit" ? `Timer ${formatElapsedTime(result.timer)} · Timer pace ${pace(result.timer, result.km)}` : `Elapsed pace ${pace(result.elapsed, result.km)}`}</p>
          {(result.avgHr !== undefined || result.maxHr !== undefined) && <p className="rounded-lg border border-slate-200 p-3">{result.avgHr !== undefined && `Avg HR ${result.avgHr} bpm`}{result.avgHr !== undefined && result.maxHr !== undefined && " · "}{result.maxHr !== undefined && `Max HR ${result.maxHr} bpm`}</p>}
          {(result.stepsPerMinute !== undefined || result.ascent !== undefined) && <p className="rounded-lg border border-slate-200 p-3">{result.stepsPerMinute !== undefined && `Cadence ${result.stepsPerMinute} steps/min`}{result.stepsPerMinute !== undefined && result.ascent !== undefined && " · "}{result.ascent !== undefined && `Ascent ${result.ascent} m`}</p>}
        </div>
        {result.laps && <details className="rounded-lg border border-slate-300 p-3"><summary className="cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800">{result.laps.length} recorded laps</summary><ol className="mt-2 max-h-48 overflow-y-auto divide-y divide-slate-200" aria-label="Recorded lap summaries">{result.laps.map((lap, index) => <li className="py-2" key={index}>Lap {index + 1}: {miles(lap.km)} mi · {formatElapsedTime(lap.timer)}{lap.avgHr !== undefined && ` · ${lap.avgHr} bpm`}</li>)}</ol></details>}
        {onApply && <div className="space-y-2 border-t border-slate-200 pt-3">
          <p className="text-xs text-slate-700">Copying replaces only the distance and duration fields in your unsaved draft. Distance and duration become coach-visible only if you save the workout. Heart rate, route, cadence and lap details are never copied.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={previewButton} disabled={!canApply} onClick={() => { if (consent && onApply(result.km, result.elapsed)) setCopied("Distance and elapsed time copied. Review the draft before saving."); }}>Use distance + elapsed time</button>
            {result.format === "fit" && <button type="button" className={previewButton} disabled={!canApply} onClick={() => { if (consent && onApply(result.km, result.timer)) setCopied("Distance and timer time copied. Review the draft before saving."); }}>Use distance + timer time</button>}
          </div>
          {!canApply && <p className="text-xs text-slate-600">Set workout status to Completed to copy the activity summary.</p>}
          {copied && <p role="status" className="text-sm font-semibold text-emerald-800">{copied}</p>}
        </div>}
        {showOutline && !mappedSample && <RouteOutline outline={result.outline} />}
        <p className="rounded-lg border-l-4 border-lime-700 bg-lime-50 p-3 text-sm font-semibold text-slate-800">{plan > 0 ? `Plan ${miles(plan)} mi · ${miles(Math.abs(result.km - plan))} mi ${result.km >= plan ? "over" : "under"} plan` : "No planned distance"}</p>
      </section>}</div>
  </div>;
}
