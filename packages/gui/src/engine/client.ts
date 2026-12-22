// The GUI side of the engine worker: sends messages and hands the worker's messages to subscribers. Requests that expect a
// reply (a replay, a deck check) carry an id.
import type { DeckList } from "@sve/core";
import type { FromWorker, Replay, ToWorker } from "./protocol";

type Listener = (message: FromWorker) => void;

export class EngineClient {
  private readonly worker: Worker;
  private readonly listeners = new Set<Listener>();
  private nextRequest = 1;

  /** `between`: what takes the worker's messages first and shows them to the subscribers (app/ward-entry.ts). */
  constructor(between: (send: (message: ToWorker) => void, show: Listener) => Listener) {
    this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: "sve-engine" });
    const take = between(
      (message) => this.send(message),
      (message) => this.emit(message),
    );
    this.worker.onmessage = (event: MessageEvent<FromWorker>) => take(event.data);
    this.worker.onerror = (event: ErrorEvent) => take({ kind: "error", message: `engine worker: ${event.message}` });
  }

  send(message: ToWorker): void {
    this.worker.postMessage(message);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  exportReplay(): Promise<Replay | null> {
    const requestId = this.nextRequest++;
    return this.request((m) => (m.kind === "replay" && m.requestId === requestId ? m.replay : undefined), { kind: "exportReplay", requestId });
  }

  validateDeck(deck: DeckList, deckRestrictions: boolean): Promise<string[]> {
    const requestId = this.nextRequest++;
    return this.request((m) => (m.kind === "deckValidation" && m.requestId === requestId ? m.errors : undefined), {
      kind: "validateDeck",
      requestId,
      deck,
      deckRestrictions,
    });
  }

  private request<T>(match: (message: FromWorker) => T | undefined, message: ToWorker): Promise<T> {
    return new Promise((resolve) => {
      const stop = this.subscribe((m) => {
        const result = match(m);
        if (result !== undefined) {
          stop();
          resolve(result);
        }
      });
      this.send(message);
    });
  }

  private emit(message: FromWorker): void {
    for (const listener of [...this.listeners]) listener(message);
  }
}
