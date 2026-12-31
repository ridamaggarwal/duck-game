// The two big files body tracking needs. On a first visit they take a while, so
// `loaded()` says how much has arrived, from 0 to 1.

// Unpacked sizes in bytes. They only fill the bar, so being slightly out does no harm.
const SIZES = { engine: 13_793_926, model: 5_777_746 };
const STALLED = 20000; // ms without any data before giving up

async function fetchParts(url, onBytes) {
  const control = new AbortController();
  let timer;
  const waitForData = () => {
    clearTimeout(timer);
    timer = setTimeout(() => control.abort(new Error(`No data for ${STALLED / 1000} seconds: ${url}`)), STALLED);
  };
  waitForData();
  try {
    const response = await fetch(url, { signal: control.signal });
    if (!response.ok) throw new Error(`${response.status} for ${url}`);
    const parts = [];
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return parts;
      waitForData();
      parts.push(value);
      onBytes(value.length);
    }
  } finally {
    clearTimeout(timer);
  }
}

const got = { engine: 0, model: 0 };
const loads = {}; // what is on its way or here, so a retry only repeats what failed

export function loaded() {
  const part = (got.engine + got.model) / (SIZES.engine + SIZES.model);
  return part < 1 ? Math.min(0.99, part) : 1;
}

function load(name, url, onProgress) {
  loads[name] ??= (async () => {
    try {
      const parts = await fetchParts(url, (bytes) => {
        got[name] = Math.min(SIZES[name] - 1, got[name] + bytes);
        onProgress();
      });
      got[name] = SIZES[name];
      onProgress();
      return parts;
    } catch (error) {
      got[name] = 0;
      delete loads[name];
      throw error;
    }
  })();
  return loads[name];
}

export async function downloadTracking(urls, onProgress) {
  const [engine, model] = await Promise.all([load('engine', urls.engine, onProgress), load('model', urls.model, onProgress)]);
  return {
    engine: new Blob(engine, { type: 'application/wasm' }),
    model: new Uint8Array(await new Blob(model).arrayBuffer()),
  };
}

// Once tracking runs it has its own copy.
export function forgetDownloads() {
  delete loads.engine;
  delete loads.model;
}
