/** A wake arriving during a read may describe a newer commit. Keep one trailing read. */
export function coalesceRefresh(read: () => Promise<void>) {
  let current: Promise<void> | undefined;
  let pending = false;
  return () => {
    if (current) {
      pending = true;
      return current;
    }
    current = (async () => {
      try {
        do {
          pending = false;
          await read();
        } while (pending);
      } finally {
        current = undefined;
      }
    })();
    return current;
  };
}
