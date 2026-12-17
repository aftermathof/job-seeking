import type { Choice } from "../../../models.ts";

export type Setup = {
  company: string;
  position: string;
  jd: string;
  round: string;
  limit: number;
};
export type ResumeSnapshot = {
  id: string;
  createdAt: string;
  source: string;
  text: string;
  ledger: string;
};
export type Turn = {
  question: string;
  intent: string;
  required: string;
  answer?: string;
  assessment?: Assessment;
  hint?: string;
  choice: Choice;
};
export type Assessment = {
  status: string;
  evidence: string;
  next: string;
  score?: number;
  reference?: string;
  criteria?: number[];
  choice?: Choice;
};
export type Review = {
  score?: number;
  summary: string;
  warning: string;
  actions: string;
  items: Assessment[];
  choice: Choice;
};
export type Session = Setup & {
  id: string;
  created: string;
  updated: string;
  version: number;
  resume: ResumeSnapshot;
  turns: Turn[];
  review?: Review;
  prior?: string;
  file?: string;
  archiveError?: string;
  note?: string;
};
export type Brief = Pick<
  Session,
  "id" | "updated" | "company" | "position" | "round" | "limit"
> & { count: number; reviewed: number; resumeVersion: string };
export type Home = {
  rows: Brief[];
  folder: string;
  folders: string[];
  base: string;
  home: string;
};
export type Folder = {
  directory: string;
  parent: string;
  children: string[];
  drives: string[];
};
