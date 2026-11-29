// one download run = one job, so a single cancel hits every request at once

// the promise resolves the moment cancel() is called
export function makeJob() {
  const aborters = new Set();
  let resolveCancel;
  const promise = new Promise((resolve) => {
    resolveCancel = resolve;
  });

  return {
    cancelled: false,
    aborters,
    promise,
    hosts: new Map(), // host -> first request to that host
    probe: Promise.resolve(), // chain, so only one new host is tried at a time
    cancel() {
      if (this.cancelled) return;
      this.cancelled = true;
      resolveCancel();
      const list = Array.from(aborters);
      aborters.clear();
      list.forEach((abort) => {
        try {
          abort();
        } catch (e) {
          // ignore
        }
      });
    },
  };
}

// nobody waits for a cancelled download, just bail out
export const cancelErr = () => {
  const err = new Error('cancelled');
  err.cancelled = true;
  err.noRetry = true;
  return err;
};

// a file over maxMB is skipped, not retried
export const sizeErr = () => {
  const err = new Error('over size limit');
  err.skipped = true;
  err.noRetry = true;
  return err;
};
