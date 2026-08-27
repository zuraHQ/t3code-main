/**
 * ArtifactReactor - writes an accepted artifact variant to its target file.
 *
 * Acceptance is recorded as a domain event first; this reactor performs the
 * filesystem side effect afterwards, so the timeline stays the source of truth
 * and the write is replayable rather than hidden inside command dispatch.
 *
 * @module ArtifactReactor
 */
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

export interface ArtifactReactorShape {
  /**
   * Start reacting to thread.artifact-accepted orchestration domain events.
   *
   * The returned effect must be run in a scope so worker fibers are finalized
   * on shutdown.
   */
  readonly start: () => Effect.Effect<void, never, Scope.Scope>;

  /** Resolves when the internal processing queue is empty and idle. */
  readonly drain: Effect.Effect<void>;
}

export class ArtifactReactor extends Context.Service<ArtifactReactor, ArtifactReactorShape>()(
  "t3/orchestration/Services/ArtifactReactor",
) {}
