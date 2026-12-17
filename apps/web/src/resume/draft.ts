export type Version = { id: string; createdAt: string };
export type Versions = {
  versions: Version[];
  latest_confirmed_version_id: string | null;
  hasDraft: boolean;
};
export type ProjectImage = { name: string; id: string };
export type Draft = {
  files: ProjectImage[];
  source: string;
  ledger: string;
  jd: string;
};
export type Initial = Draft & Versions & { revision: string; preview?: Compile | null };
export type Compile = {
  id: string;
  warnings: string[];
  error?: string;
  line?: number;
};
export const api = "/api/resume";
export function message(e: unknown) {
  return e instanceof Error ? e.message : "操作失败，请重试。";
}
export async function request<T>(
  route: string,
  data?: object,
  method = "POST",
): Promise<T> {
  const r = await fetch(
    api + route,
    data
      ? {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  if (!r.ok) {
    const reply = await r.json().catch(() => ({}));
    throw Error(
      reply.error ??
        (r.status === 413
          ? "内容过大，请减小文件后重试。"
          : "本地服务未能完成操作，请重试。"),
    );
  }
  return r.json();
}
let queue = Promise.resolve();
export async function loadDraft() {
  await queue;
  return request<Initial>("/");
}
export class Saver {
  revision: string;
  constructor(revision: string) {
    this.revision = revision;
  }
  save(draft: Draft) {
    const work = queue.then(async () => {
      const { revision } = await request<{ revision: string }>(
        "/draft",
        { ...draft, revision: this.revision },
        "PUT",
      );
      this.revision = revision;
      return revision;
    });
    queue = work.then(
      () => {},
      () => {},
    );
    return work;
  }
}
