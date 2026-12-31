// Shared fetch timeout/signal helper for provider requests.
// Combines a per-attempt AbortSignal.timeout with an optional caller signal so
// neither a stalled upstream nor a cancelled client leaves a fetch pending.

export function buildTimeoutSignal(timeoutMs, parentSignal) {
  const timeoutSignal = typeof AbortSignal?.timeout === "function" && timeoutMs > 0
    ? AbortSignal.timeout(timeoutMs)
    : null;

  if (parentSignal && timeoutSignal) {
    if (typeof AbortSignal?.any === "function") {
      return AbortSignal.any([parentSignal, timeoutSignal]);
    }
    if (parentSignal.aborted) return parentSignal;
    const controller = new AbortController();
    const abort = (source) => controller.abort(source?.reason);
    parentSignal.addEventListener("abort", () => abort(parentSignal), { once: true });
    timeoutSignal.addEventListener("abort", () => abort(timeoutSignal), { once: true });
    if (timeoutSignal.aborted) abort(timeoutSignal);
    return controller.signal;
  }

  return parentSignal || timeoutSignal || undefined;
}
