// Module IDs are also used by the islands and the workbench action protocol.
export const modulePaths = ["/resume", "/mock", "/apply", "/radar", "/offers"];
export function moduleAt(pathname: string) {
  return modulePaths.indexOf(pathname.replace(/\/$/, "").toLowerCase());
}
export function moduleUrl(page: number) {
  return modulePaths[page] ?? "/";
}
