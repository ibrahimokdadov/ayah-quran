export function listenerError(error: unknown): string {
  const e = error as { reason?: string; name?: string };
  if (e.reason === "denied" || e.name === "NotAllowedError")
    return "Microphone access was denied. Allow it in your browser settings, then try again, or use a self-check.";
  if (e.reason === "unavailable" || e.name === "NotFoundError")
    return "No microphone is available. Connect one, or continue with a self-check.";
  if (e.reason === "insecure-context")
    return "Listening needs HTTPS or localhost. You can still use a self-check here.";
  return "The listener could not finish. Check your connection for the first model download, then try again. You can also continue with a self-check.";
}
