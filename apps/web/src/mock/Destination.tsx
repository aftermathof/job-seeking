import { useState } from "react";
import { ArrowUp, FolderOpen, Pin, House } from "lucide-react";
import type { Folder, Home } from "../../../server/src/mock/types";
import { request } from "./interview";

function leaf(dir: string) {
  return dir.split(/[\\/]/).pop() || dir;
}
export function Destination({
  home,
  refresh,
  disabled,
}: {
  home: Home;
  refresh: () => Promise<void>;
  disabled: boolean;
}) {
  const [listing, setListing] = useState<Folder>();
  const [draft, edit] = useState(home.folder);
  const [error, warn] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, expand] = useState(false);
  async function browse(directory: string) {
    setLoading(true);
    warn("");
    edit(directory);
    try {
      const l = await request<Folder>(
        "/api/mock/folders?dir=" + encodeURIComponent(directory),
      );
      setListing(l);
      edit(l.directory);
    } catch (e) {
      warn((e as Error).message);
      setListing(undefined);
    } finally {
      setLoading(false);
    }
  }
  async function pin() {
    setLoading(true);
    warn("");
    try {
      await request("/api/mock/folders", { directory: draft.trim() });
      await refresh();
      expand(false);
    } catch (e) {
      warn((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="iv-destination">
      <div className="iv-row">
        <h3>
          <Pin size={15} />
          另存目录
        </h3>
        <button
          disabled={disabled || loading}
          onClick={() => {
            if (!open) void browse(home.folder);
            expand(!open);
          }}
          aria-expanded={open}
        >
          {open ? "收起" : "更改"}
        </button>
      </div>
      <p className="iv-path">{home.folder}</p>
      {open && (
        <fieldset disabled={loading || disabled}>
          <div className="iv-inline">
            <input
              aria-label="本机文件夹路径"
              value={draft}
              onChange={(e) => edit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void browse(draft);
              }}
            />
            <button onClick={() => browse(draft)}>前往</button>
          </div>
          <div className="iv-dir-shortcuts">
            <button
              title="个人文件夹"
              aria-label="个人文件夹"
              onClick={() => browse(home.home)}
            >
              <House size={16} />
            </button>
            {listing?.drives.map((d) => (
              <button key={d} onClick={() => browse(d)}>
                {d}
              </button>
            ))}
            {[...new Set([home.base, ...home.folders])].map((d) => (
              <button key={d} title={d} onClick={() => browse(d)}>
                {leaf(d)}
              </button>
            ))}
          </div>
          {listing && (
            <div className="iv-folders">
              {listing.parent !== listing.directory && (
                <button onClick={() => browse(listing.parent)}>
                  <ArrowUp size={15} />
                  上一级
                </button>
              )}
              {listing.children.map((d) => (
                <button key={d} onClick={() => browse(d)}>
                  <FolderOpen size={15} />
                  {leaf(d)}
                </button>
              ))}
              {!listing.children.length && <small>没有可选子目录</small>}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="iv-actions">
            <button
              className="iv-primary"
              disabled={!draft.trim()}
              onClick={pin}
            >
              置顶此目录
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
