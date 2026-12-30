import { useEffect, useRef, useState } from "react";
import { kmPerMile, formatElapsedTime } from "../training";
import { maxBytes } from "./limits";

const demo = import.meta.env.MODE === "demo";
const invalid = "Cannot preview this file. Choose one GPX track with UTC times, up to 4 MiB and 25,000 points, under 24 hours.";
const miles = km => (km / kmPerMile).toFixed(2);

export default function Preview({ plan }) {
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState(null);
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);

  function preview(file) {
    stop.current?.();
    if (!consent || !file?.size || file.size > maxBytes || !/\.gpx$/i.test(file.name)) return setResult(invalid);
    setResult("Reading track…");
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
      worker.postMessage(file);
    } catch {
      stop.current?.();
      setResult(invalid);
    }
  }

  return <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-800">
    <strong>Private GPX preview</strong>
    <p>Only on this device. Nothing is uploaded, saved or added to your log. Enter mileage manually.</p>
    <label className="block"><input type="checkbox" checked={consent} onChange={event => {
      stop.current?.();
      setResult(null);
      setConsent(event.target.checked);
    }} /> Allow local analysis of {demo ? "a fictional track" : "my location data"}</label>
    {consent && (demo ? <button type="button" className="underline" onClick={() => preview(new File([
      '<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="0" lon="0"><time>2026-01-01T00:00:00Z</time></trkpt><trkpt lat="0" lon="0.045"><time>2026-01-01T00:25:00Z</time></trkpt></trkseg></trk></gpx>'
    ], "synthetic.gpx"))}>Preview fictional run</button> :
      <input type="file" aria-label="Choose GPX track" accept=".gpx" className="block w-full min-w-0" onChange={event => {
        const file = event.target.files[0];
        event.target.value = "";
        preview(file);
      }} />)}
    <div role="status" className="tabular-nums">{typeof result === "string" ? result : result &&
      <><p>Track {miles(result.km)} mi · Elapsed {formatElapsedTime(result.elapsed)}</p>
        <p>{plan > 0 ? `Plan ${miles(plan)} mi · ${miles(Math.abs(result.km - plan))} mi ${result.km >= plan ? "over" : "under"} plan` : "No planned distance"}</p></>}</div>
  </div>;
}
