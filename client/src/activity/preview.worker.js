import { summarize } from "./gpx";
import { summarizeFit } from "./fit";
import { maxBytes } from "./limits";

globalThis.onmessage = async ({ data }) => {
  try {
    const { file, includeOutline = false } = data || {};
    if (!(file instanceof Blob) || file.size > maxBytes || typeof includeOutline !== "boolean") throw new Error();
    const bytes = await file.arrayBuffer();
    // The UI accepts only the two known extensions; signature checks in each parser are authoritative.
    if (typeof file.name !== "string") throw new Error();
    if (/\.fit$/i.test(file.name)) globalThis.postMessage(summarizeFit(bytes, { includeOutline }));
    else if (/\.gpx$/i.test(file.name)) globalThis.postMessage(summarize(bytes, { includeOutline }));
    else throw new Error();
  } catch {
    globalThis.postMessage(null);
  }
};
