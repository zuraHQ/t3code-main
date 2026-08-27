import type { OrchestrationEvent } from "@t3tools/contracts";
import { makeDrainableWorker } from "@t3tools/shared/DrainableWorker";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";

import * as ArtifactWorkspace from "../../mcp/ArtifactWorkspace.ts";
import { ArtifactReactor, type ArtifactReactorShape } from "../Services/ArtifactReactor.ts";
import { OrchestrationEngineService } from "../Services/OrchestrationEngine.ts";
import { ProjectionSnapshotQuery } from "../Services/ProjectionSnapshotQuery.ts";
import { forkParked } from "../../serverActivation.ts";

type ArtifactAcceptedEvent = Extract<OrchestrationEvent, { type: "thread.artifact-accepted" }>;

const make = Effect.gen(function* () {
  const orchestrationEngine = yield* OrchestrationEngineService;
  const projections = yield* ProjectionSnapshotQuery;
  const workspace = yield* ArtifactWorkspace.ArtifactWorkspace;

  const processAccepted = Effect.fn("processArtifactAccepted")(function* (
    event: ArtifactAcceptedEvent,
  ) {
    const { threadId, artifactId, variantId } = event.payload;

    const snapshot = yield* projections.getSnapshot();
    const thread = snapshot.threads.find((entry) => entry.id === threadId);
    if (!thread) {
      return yield* Effect.logWarning("artifact accept skipped: thread missing", {
        threadId,
        artifactId,
      });
    }
    const artifact = thread.artifacts.find((entry) => entry.id === artifactId);
    if (!artifact) {
      return yield* Effect.logWarning("artifact accept skipped: artifact missing", {
        threadId,
        artifactId,
      });
    }

    const context = yield* projections.getThreadCheckpointContext(threadId);
    if (Option.isNone(context)) {
      return yield* Effect.logWarning("artifact accept skipped: no workspace for thread", {
        threadId,
        artifactId,
      });
    }
    const workspaceRoot = context.value.worktreePath ?? context.value.workspaceRoot;

    const written = yield* workspace.promote({ workspaceRoot, artifact, variantId });
    yield* Effect.logInfo("artifact variant accepted", {
      threadId,
      artifactId,
      variantId,
      path: written,
    });
  });

  const processSafely = (event: ArtifactAcceptedEvent) =>
    processAccepted(event).pipe(
      Effect.catchCause((cause) => {
        if (Cause.hasInterruptsOnly(cause)) {
          return Effect.failCause(cause);
        }
        // Acceptance is already committed by the time this runs, so a failed
        // write leaves the card badged "accepted" with nothing on disk. Log at
        // error level so the mismatch is visible rather than buried.
        return Effect.logError("artifact reactor failed to write accepted variant", {
          eventType: event.type,
          threadId: event.payload.threadId,
          artifactId: event.payload.artifactId,
          variantId: event.payload.variantId,
          cause: Cause.pretty(cause),
        });
      }),
    );

  const worker = yield* makeDrainableWorker(processSafely);

  const start: ArtifactReactorShape["start"] = Effect.fn("start")(function* () {
    yield* forkParked(
      Stream.runForEach(orchestrationEngine.streamDomainEvents, (event) => {
        if (event.type !== "thread.artifact-accepted") {
          return Effect.void;
        }
        return worker.enqueue(event);
      }),
    );
  });

  return {
    start,
    drain: worker.drain,
  } satisfies ArtifactReactorShape;
});

export const ArtifactReactorLive = Layer.effect(ArtifactReactor, make);
