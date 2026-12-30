/**
 * Calls back once the current content is on the screen. A window that Windows
 * does not draw yet gets no frames, so it calls back after `limit` ms anyway.
 * Returns a function that cancels it.
 */
export function afterPaint(callback: () => void, limit = 300) {
  let frame = requestAnimationFrame(() => {
    // This runs before the paint, and the next one after it.
    frame = requestAnimationFrame(finish);
  });
  const timeout = window.setTimeout(finish, limit);

  function finish() {
    cancel();
    callback();
  }

  function cancel() {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
  }

  return cancel;
}
