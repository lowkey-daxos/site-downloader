// wait a bit
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// let the browser paint before we start a heavy step
export const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
