import {
  IsoDateTime,
  OrchestrationArtifactId,
  OrchestrationArtifactVariant,
  OrchestrationArtifactVariantId,
  ThreadId,
  TrimmedNonEmptyString,
  TurnId,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

import type { ProjectionRepositoryError } from "../Errors.ts";

/**
 * Variants are stored as one JSON column rather than a child table: they are
 * only ever read and written as a whole set, and never queried across rows.
 */
export const ProjectionThreadArtifact = Schema.Struct({
  artifactId: OrchestrationArtifactId,
  threadId: ThreadId,
  turnId: Schema.NullOr(TurnId),
  title: TrimmedNonEmptyString,
  targetPath: TrimmedNonEmptyString,
  variants: Schema.fromJsonString(Schema.Array(OrchestrationArtifactVariant)),
  devServerPort: Schema.NullOr(Schema.Number),
  acceptedVariantId: Schema.NullOr(OrchestrationArtifactVariantId),
  acceptedAt: Schema.NullOr(IsoDateTime),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type ProjectionThreadArtifact = typeof ProjectionThreadArtifact.Type;

export const ListProjectionThreadArtifactsInput = Schema.Struct({
  threadId: ThreadId,
});
export type ListProjectionThreadArtifactsInput = typeof ListProjectionThreadArtifactsInput.Type;

export const DeleteProjectionThreadArtifactsInput = Schema.Struct({
  threadId: ThreadId,
});
export type DeleteProjectionThreadArtifactsInput = typeof DeleteProjectionThreadArtifactsInput.Type;

export interface ProjectionThreadArtifactRepositoryShape {
  readonly upsert: (
    artifact: ProjectionThreadArtifact,
  ) => Effect.Effect<void, ProjectionRepositoryError>;
  readonly listByThreadId: (
    input: ListProjectionThreadArtifactsInput,
  ) => Effect.Effect<ReadonlyArray<ProjectionThreadArtifact>, ProjectionRepositoryError>;
  readonly deleteByThreadId: (
    input: DeleteProjectionThreadArtifactsInput,
  ) => Effect.Effect<void, ProjectionRepositoryError>;
}

export class ProjectionThreadArtifactRepository extends Context.Service<
  ProjectionThreadArtifactRepository,
  ProjectionThreadArtifactRepositoryShape
>()("t3/persistence/Services/ProjectionThreadArtifacts/ProjectionThreadArtifactRepository") {}
