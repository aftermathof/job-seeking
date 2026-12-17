import path from "node:path";
import { readResume } from "../resume/index.ts";
import { createMockRouter } from "./router.ts";

export const mockRouter = createMockRouter(
  path.resolve(import.meta.dirname, "../../../../workspace"),
  readResume,
  undefined,
  path.resolve(import.meta.dirname, "../../../../History"),
);
