import {
  ARTIFACT_MAX_VARIANTS,
  ArtifactVariantCountError,
  ArtifactWorkspaceError,
  CommandId,
  type ArtifactCreateInput,
  type OrchestrationArtifactVariant,
} from "@t3tools/contracts";
import * as Crypto from "effect/Crypto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ArtifactWorkspace from "../../ArtifactWorkspace.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import { ProjectionSnapshotQuery } from "../../../orchestration/Services/ProjectionSnapshotQuery.ts";
import { OrchestrationEngineService } from "../../../orchestration/Services/OrchestrationEngine.ts";
import { ArtifactToolkit } from "./tools.ts";

/** Short, URL-safe id. Scratch paths embed these, so keep them filename-clean. */
const shortId = Effect.fn("ArtifactToolkit.shortId")(function* () {
  const crypto = yield* Crypto.Crypto;
  const uuid = yield* crypto.randomUUIDv4.pipe(Effect.orDie);
  return uuid.replaceAll("-", "").slice(0, 12);
});

const handleCreate = Effect.fn("ArtifactToolkit.create")(function* (input: ArtifactCreateInput) {
  if (input.variants.length === 0 || input.variants.length > ARTIFACT_MAX_VARIANTS) {
    return yield* new ArtifactVariantCountError({ received: input.variants.length });
  }

  const scope = yield* McpInvocationContext.McpInvocationContext;
  if (!scope.capabilities.has("artifact")) {
    return yield* new ArtifactWorkspaceError({
      threadId: scope.threadId,
      detail: "this session was not granted the artifact capability",
    });
  }
  const projections = yield* ProjectionSnapshotQuery;
  const workspace = yield* ArtifactWorkspace.ArtifactWorkspace;
  const engine = yield* OrchestrationEngineService;

  const context = yield* projections.getThreadCheckpointContext(scope.threadId).pipe(
    Effect.catchCause((cause) =>
      Effect.fail(
        new ArtifactWorkspaceError({
          threadId: scope.threadId,
          detail: `projection lookup failed (${String(cause)})`,
        }),
      ),
    ),
  );
  if (Option.isNone(context)) {
    return yield* new ArtifactWorkspaceError({
      threadId: scope.threadId,
      detail: "thread has no projected workspace",
    });
  }
  // A thread running in a worktree must render from that worktree, otherwise
  // previews resolve imports from the wrong checkout.
  const workspaceRoot = context.value.worktreePath ?? context.value.workspaceRoot;

  // Validate before materializing: promote runs much later (on accept), so an
  // unusable path would otherwise be accepted, written to scratch, and
  // committed to the timeline before anything surfaced the problem.
  yield* workspace.validateTarget({ workspaceRoot, targetPath: input.targetPath });

  const artifactId = yield* shortId();
  const variants: Array<OrchestrationArtifactVariant> = [];
  for (const variant of input.variants) {
    variants.push({
      id: yield* shortId(),
      label: variant.label,
      source: variant.source,
      notes: variant.notes ?? null,
    });
  }

  const materialized = yield* workspace.materialize({
    workspaceRoot,
    artifactId,
    variants,
    stylesheetPath: input.stylesheetPath,
  });

  const now = yield* DateTime.now;
  const createdAt = DateTime.formatIso(now);
  const commandId = yield* shortId();

  yield* engine
    .dispatch({
      type: "thread.artifact.upsert",
      commandId: CommandId.make(`artifact-${commandId}`),
      threadId: scope.threadId,
      artifact: {
        id: artifactId,
        turnId: null,
        title: input.title,
        targetPath: input.targetPath,
        variants,
        devServerPort: input.devServerPort ?? null,
        acceptedVariantId: null,
        acceptedAt: null,
        createdAt,
        updatedAt: createdAt,
      },
      createdAt,
    })
    .pipe(
      Effect.catchCause((cause) =>
        Effect.fail(
          new ArtifactWorkspaceError({
            threadId: scope.threadId,
            detail: `dispatch failed (${String(cause)})`,
          }),
        ),
      ),
    );

  return {
    artifactId,
    targetPath: input.targetPath,
    variants: materialized.map((entry) => {
      const variant = variants.find((candidate) => candidate.id === entry.variantId);
      return {
        variantId: entry.variantId,
        label: variant?.label ?? entry.variantId,
        previewPath: entry.previewPath,
      };
    }),
  };
});

export const ArtifactToolkitHandlersLive = ArtifactToolkit.toLayer({
  artifact_create: handleCreate,
});
