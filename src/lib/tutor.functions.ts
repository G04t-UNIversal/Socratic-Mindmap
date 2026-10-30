import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const input = z.object({
  mode: z.enum(["start", "next", "focus", "answer", "explain", "ask"]),
  goal: z.string().min(1).max(500),
  intake: z.string().max(800).optional(),
  criteria: z.array(z.string().max(300)).max(8).optional(),
  criteriaMet: z.array(z.number()).max(8).optional(),
  map: z.string().max(12000).optional(),
  activeNodeId: z.string().max(40).optional(),
  question: z.string().max(1000).optional(),
  answer: z.string().max(3000).optional(),
  recent: z.string().max(4000).optional(),
});

export const tutorTurn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data }) => {
    const { runTutor } = await import("./tutor.server");
    return runTutor(data);
  });
