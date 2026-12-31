import { summarize } from "./gpx";
import { summarizeFit } from "./fit";
import { maxBytes } from "./limits";

globalThis.onmessage = async ({ data }) => {
  try {
    if (!(data instanceof Blob) || data.size > maxBytes) throw new Error();
    const bytes = await data.arrayBuffer();
    // The UI accepts only the two known extensions; signature checks in each parser are authoritative.
    if (typeof data.name !== "string") throw new Error();
    if (/\.fit$/i.test(data.name)) globalThis.postMessage(summarizeFit(bytes));
    else if (/\.gpx$/i.test(data.name)) globalThis.postMessage(summarize(bytes));
    else throw new Error();
  } catch {
    globalThis.postMessage(null);
  }
};
