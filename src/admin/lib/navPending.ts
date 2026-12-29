type Listener = (pendingPath: string | null) => void;

let pendingPath: string | null = null;
let loadingChunk = false;
const listeners = new Set<Listener>();

const emit = () => {
  const visible = loadingChunk ? pendingPath : null;
  listeners.forEach((listener) => listener(visible));
};

export function setPendingNavigation(path: string | null): void {
  pendingPath = path;
  if (!path) loadingChunk = false;
  emit();
}

export function notifyChunkLoading(): void {
  if (!pendingPath) return;
  loadingChunk = true;
  emit();
}

export function clearPendingNavigation(): void {
  pendingPath = null;
  loadingChunk = false;
  emit();
}

export function subscribePendingNavigation(listener: Listener): () => void {
  listeners.add(listener);
  listener(loadingChunk ? pendingPath : null);
  return () => {
    listeners.delete(listener);
  };
}
