import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SqlClient from "effect/unstable/sql/SqlClient";
import * as SqlSchema from "effect/unstable/sql/SqlSchema";

import { toPersistenceSqlError } from "../Errors.ts";
import {
  DeleteProjectionThreadArtifactsInput,
  ListProjectionThreadArtifactsInput,
  ProjectionThreadArtifact,
  ProjectionThreadArtifactRepository,
  type ProjectionThreadArtifactRepositoryShape,
} from "../Services/ProjectionThreadArtifacts.ts";

const makeProjectionThreadArtifactRepository = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const upsertProjectionThreadArtifactRow = SqlSchema.void({
    Request: ProjectionThreadArtifact,
    execute: (row) => sql`
      INSERT INTO projection_thread_artifacts (
        artifact_id,
        thread_id,
        turn_id,
        title,
        target_path,
        variants,
        dev_server_port,
        accepted_variant_id,
        accepted_at,
        created_at,
        updated_at
      )
      VALUES (
        ${row.artifactId},
        ${row.threadId},
        ${row.turnId},
        ${row.title},
        ${row.targetPath},
        ${row.variants},
        ${row.devServerPort},
        ${row.acceptedVariantId},
        ${row.acceptedAt},
        ${row.createdAt},
        ${row.updatedAt}
      )
      ON CONFLICT (artifact_id)
      DO UPDATE SET
        thread_id = excluded.thread_id,
        turn_id = excluded.turn_id,
        title = excluded.title,
        target_path = excluded.target_path,
        variants = excluded.variants,
        dev_server_port = excluded.dev_server_port,
        accepted_variant_id = excluded.accepted_variant_id,
        accepted_at = excluded.accepted_at,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at
    `,
  });

  const listProjectionThreadArtifactRows = SqlSchema.findAll({
    Request: ListProjectionThreadArtifactsInput,
    Result: ProjectionThreadArtifact,
    execute: ({ threadId }) => sql`
      SELECT
        artifact_id AS "artifactId",
        thread_id AS "threadId",
        turn_id AS "turnId",
        title AS "title",
        target_path AS "targetPath",
        variants AS "variants",
        dev_server_port AS "devServerPort",
        accepted_variant_id AS "acceptedVariantId",
        accepted_at AS "acceptedAt",
        created_at AS "createdAt",
        updated_at AS "updatedAt"
      FROM projection_thread_artifacts
      WHERE thread_id = ${threadId}
      ORDER BY created_at ASC, artifact_id ASC
    `,
  });

  const deleteProjectionThreadArtifactRows = SqlSchema.void({
    Request: DeleteProjectionThreadArtifactsInput,
    execute: ({ threadId }) => sql`
      DELETE FROM projection_thread_artifacts
      WHERE thread_id = ${threadId}
    `,
  });

  const upsert: ProjectionThreadArtifactRepositoryShape["upsert"] = (row) =>
    upsertProjectionThreadArtifactRow(row).pipe(
      Effect.mapError(toPersistenceSqlError("ProjectionThreadArtifactRepository.upsert:query")),
    );

  const listByThreadId: ProjectionThreadArtifactRepositoryShape["listByThreadId"] = (input) =>
    listProjectionThreadArtifactRows(input).pipe(
      Effect.mapError(
        toPersistenceSqlError("ProjectionThreadArtifactRepository.listByThreadId:query"),
      ),
    );

  const deleteByThreadId: ProjectionThreadArtifactRepositoryShape["deleteByThreadId"] = (input) =>
    deleteProjectionThreadArtifactRows(input).pipe(
      Effect.mapError(
        toPersistenceSqlError("ProjectionThreadArtifactRepository.deleteByThreadId:query"),
      ),
    );

  return {
    upsert,
    listByThreadId,
    deleteByThreadId,
  } satisfies ProjectionThreadArtifactRepositoryShape;
});

export const ProjectionThreadArtifactRepositoryLive = Layer.effect(
  ProjectionThreadArtifactRepository,
  makeProjectionThreadArtifactRepository,
);
