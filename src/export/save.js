// saving a blob as <host>_<date>.<ext>

// the anchor trick works everywhere and needs no extra GM permission
export function saveBlob(blob, ext) {
  const date = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp =
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}-${pad(date.getMinutes())}`;

  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = `${location.hostname || 'page'}_${stamp}.${ext}`;
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    URL.revokeObjectURL(anchor.href);
    anchor.remove();
  }, 60000);
}

// "3 too large, 1 third-party" for the status line
export function skipNote(stats) {
  const out = [];
  if (stats.skippedLarge) out.push(`${stats.skippedLarge} too large`);
  if (stats.skippedThird) out.push(`${stats.skippedThird} third-party`);
  if (stats.skippedBinary) out.push(`${stats.skippedBinary} binary`);
  return out;
}
