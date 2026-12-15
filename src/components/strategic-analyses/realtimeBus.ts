type CatchUpHandler = () => Promise<void> | void;

const registry = new Map<string, Set<CatchUpHandler>>();

export function registerStrategicRunsCatchUp(brandId: string, handler: CatchUpHandler): () => void {
  const handlers = registry.get(brandId) ?? new Set<CatchUpHandler>();
  handlers.add(handler);
  registry.set(brandId, handlers);
  return () => {
    if (handlers.delete(handler) && handlers.size === 0) registry.delete(brandId);
  };
}

export async function requestStrategicRunsCatchUp(brandId: string): Promise<void> {
  await Promise.all(Array.from(registry.get(brandId) ?? [], (handler) => handler()));
}
