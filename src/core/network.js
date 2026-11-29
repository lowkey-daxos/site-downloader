// same-origin files go through fetch, the rest through GM_xmlhttpRequest because
// that one ignores CORS. both paths honour the job's abort set, timeout and maxMB.

import { sleep } from '../utils/async.js';
import { cancelErr, sizeErr } from './job.js';

export function gmFetch(url, job, settings) {
  return new Promise((resolve, reject) => {
    const max = settings.maxMB > 0 ? settings.maxMB * 1048576 : 0;
    let req = null;
    let settled = false;

    const abortReq = () => {
      try {
        if (req && req.abort) req.abort();
      } catch (e) {
        // ignore
      }
    };

    // reject right away, onabort often never fires
    const abort = () => {
      abortReq();
      finish(reject, cancelErr());
    };
    job.aborters.add(abort);

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      job.aborters.delete(abort);
      fn(value);
    };

    if (job.cancelled) {
      finish(reject, cancelErr());
      return;
    }

    const details = {
      method: 'GET',
      url,
      responseType: 'arraybuffer',
      timeout: settings.timeout * 1000,
      headers: { Referer: location.href },
      onload: (response) => {
        if ((response.status >= 200 && response.status < 300) || response.status === 0) {
          if (max && response.response && response.response.byteLength > max) {
            return finish(reject, sizeErr());
          }
          finish(resolve, { buf: response.response, finalUrl: response.finalUrl || url });
        } else {
          const err = new Error('HTTP ' + response.status);
          err.httpStatus = response.status;
          finish(reject, err);
        }
      },
      onerror: () => finish(reject, new Error('network error')),
      ontimeout: () => finish(reject, new Error('timed out')),
      onabort: () => finish(reject, job.cancelled ? cancelErr() : new Error('aborted')),
    };

    // stop early when the server tells us the file is too big
    if (max) {
      details.onprogress = (response) => {
        if ((response.lengthComputable && response.total > max) || response.loaded > max) {
          abortReq();
          finish(reject, sizeErr());
        }
      };
    }

    req = GM_xmlhttpRequest(details);
  });
}

export async function nativeFetch(url, job, settings) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  job.aborters.add(abort);
  const timer = setTimeout(abort, settings.timeout * 1000);
  const max = settings.maxMB > 0 ? settings.maxMB * 1048576 : 0;

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      credentials: 'same-origin',
      cache: settings.useCache ? 'force-cache' : 'default',
    });
    if (!res.ok) {
      const err = new Error('HTTP ' + res.status);
      err.httpStatus = res.status;
      throw err;
    }
    const len = +res.headers.get('content-length');
    if (max && len > max) {
      controller.abort();
      throw sizeErr();
    }
    const buf = await res.arrayBuffer();
    if (max && buf.byteLength > max) throw sizeErr();
    return { buf, finalUrl: res.url || url };
  } catch (e) {
    if (job.cancelled) throw cancelErr();
    if (e.name === 'AbortError') throw new Error('timed out');
    throw e;
  } finally {
    clearTimeout(timer);
    job.aborters.delete(abort);
  }
}

// tampermonkey asks permission per domain. without this gate, 20 parallel
// requests to 20 new hosts open 20 dialogs, and cancel does not close them.
export async function gateHost(url, job, run) {
  let host = '';
  try {
    host = new URL(url).host;
  } catch (e) {
    return run();
  }

  const waitOr = async (promise) => {
    await Promise.race([promise, job.promise]);
    if (job.cancelled) throw cancelErr();
  };

  // someone already knocked on this host, just wait for them
  if (job.hosts.has(host)) {
    await waitOr(job.hosts.get(host));
    return run();
  }

  let release;
  const done = new Promise((resolve) => {
    release = resolve;
  });
  job.hosts.set(host, done);

  const prev = job.probe;
  job.probe = prev.then(() => done);

  try {
    await waitOr(prev);
    return await run();
  } finally {
    release();
  }
}

export async function fetchBuf(url, job, settings) {
  let sameOrigin = false;
  try {
    sameOrigin = new URL(url).origin === location.origin;
  } catch (e) {
    /* ignore */
  }

  let lastErr;
  for (let attempt = 0; attempt <= settings.retries; attempt++) {
    if (job.cancelled) throw cancelErr();
    try {
      if (sameOrigin) {
        try {
          return await nativeFetch(url, job, settings);
        } catch (e) {
          // cors or file://, let GM handle it
          if (e.name !== 'TypeError') throw e;
        }
      }
      return await gateHost(url, job, () => gmFetch(url, job, settings));
    } catch (e) {
      lastErr = e;
      if (job.cancelled || e.noRetry) throw e;
      const status = e.httpStatus;
      // 404 or 403 will just fail again, retry everything else
      if (status && status < 500 && status !== 408 && status !== 429) throw e;
      if (attempt < settings.retries) await sleep(300 * Math.pow(2, attempt));
    }
  }
  throw lastErr;
}
