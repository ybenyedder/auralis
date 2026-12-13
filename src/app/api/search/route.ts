import { search } from "@/server/library/repository";
import { json } from "@/server/http";
import { getRequestUser } from "@/server/auth";
import { onlineSearch, type OnlineResult } from "@/server/library/downloader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = getRequestUser(request);
  if (!user) return json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const limit = Math.min(Math.max(Number.parseInt(url.searchParams.get("limit") ?? "50", 10) || 50, 1), 200);
  const wantOnline = url.searchParams.get("online") === "1";
  if (!q) {
    return json({ tracks: [], albums: [], artists: [], query: "", online: { enabled: true, results: [] } });
  }

  const local = search(q, limit);
  // `online=1`: also ask the JS YouTube engine for hits so the client can stream
  // tracks that are NOT in the local library yet (zero disk download).
  let online: { enabled: boolean; results: OnlineResult[]; error?: string };
  if (wantOnline) {
    const onlineLimit = Math.min(limit, 25);
    const res = await onlineSearch(q, onlineLimit, { bypassDownloadGate: true });
    online = { enabled: res.enabled, results: res.results, ...(res.error ? { error: res.error } : {}) };
  } else {
    online = { enabled: true, results: [] };
  }
  return json({ ...local, query: q, online });
}
