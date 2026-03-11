import { z } from 'zod';
import { baseProcedure, createTRPCRouter } from '../init';
import { inngest } from '@/inngest/client';
import { createRun, getRun, updateRun } from '@/lib/run-store';

export const appRouter = createTRPCRouter({
  createRun: baseProcedure
    .input(
      z.object({
        prompt: z.string().min(1),
      })
    )
    .mutation(async ({ input }) => {
      const run = createRun(input.prompt);

      try {
        await inngest.send({
          name: "claude/run.requested",
          data: {
            runId: run.id,
            prompt: input.prompt,
          },
        });
      } catch (error) {
        updateRun(run.id, {
          status: "failed",
          error: error instanceof Error ? error.message : "Failed to enqueue Claude run.",
        });

        throw error;
      }

      return {
        runId: run.id,
      };
    }),
  getRun: baseProcedure
    .input(
      z.object({
        runId: z.string().uuid(),
      })
    )
    .query(({ input }) => {
      return getRun(input.runId);
    }),
  hello: baseProcedure
    .input(
      z.object({
        text: z.string(),
      }),
    )
    .query((opts) => {
      return {
        greeting: `hello ${opts.input.text}`,
      };
    }),
});
// export type definition of API
export type AppRouter = typeof appRouter;
