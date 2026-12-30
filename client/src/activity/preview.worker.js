import { summarize } from "./gpx"; import { maxBytes } from "./limits";

globalThis.onmessage = async ({ data }) => {
  try {
    if (!(data instanceof Blob) || data.size > maxBytes) throw new Error();
    globalThis.postMessage(summarize(await data.arrayBuffer()));
  } catch {
    globalThis.postMessage(null);
  }
};
