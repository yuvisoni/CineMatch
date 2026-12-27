import type {
  HeroSlideMovie,
  MovieCollectionSpec,
} from "@/components/home/types";
import type { TmdbCardEnrichment } from "@/types";

export interface DeferredHomePayload {
  heroSlides: HeroSlideMovie[];
  modernCollections: MovieCollectionSpec[];
  secondaryCollections: MovieCollectionSpec[];
  enrichedCards: TmdbCardEnrichment[];
}

type Listener = (payload: DeferredHomePayload) => void;

const listeners = new Set<Listener>();
let latestPayload: DeferredHomePayload | null = null;

export function publishDeferredHomePayload(payload: DeferredHomePayload): void {
  latestPayload = payload;
  for (const listener of listeners) {
    listener(payload);
  }
}

export function subscribeDeferredHomePayload(listener: Listener): () => void {
  if (latestPayload) {
    listener(latestPayload);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetDeferredHomePayloadForNavigation(): void {
  latestPayload = null;
}
