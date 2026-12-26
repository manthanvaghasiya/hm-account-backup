/**
 * Thin fetch wrapper with explicit AbortController timeout protection.
 * Prevents hung upstream APIs (Leegality, Signzy, MSG91, Meta Cloud, webhooks)
 * from exhausting Node/Render worker connections.
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = 10_000) {
  const safeTimeout = Math.max(1_000, Math.min(60_000, Number(timeoutMs) || 10_000));
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, safeTimeout);

  const callerSignal = options?.signal;
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(
        `External service timed out after ${Math.round(safeTimeout / 1000)}s. Please try again.`
      );
      timeoutErr.name = 'TimeoutError';
      timeoutErr.code = 'ETIMEDOUT';
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }
}
