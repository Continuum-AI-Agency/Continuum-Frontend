/**
 * Tears down a response body that a reader is walking away from. `cancel()` rejects only when the
 * stream has already errored or closed, which is the end state cancelling asks for.
 */
export async function cancelStream(
  reader: { cancel(reason?: unknown): Promise<void> } | null | undefined,
  reason?: unknown,
): Promise<void> {
  try {
    await reader?.cancel(reason);
  } catch {
    // Already errored or closed: nothing is left to tear down.
  }
}
