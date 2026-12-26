import { makeKv } from "../helpers/kvStore.js";

const sessionsKv = makeKv("playgroundSessions");

export async function getPlaygroundSessions() {
  const all = await sessionsKv.getAll();
  return Object.values(all)
    .filter((session) => session && typeof session === "object" && typeof session.id === "string")
    .sort((a, b) => (Date.parse(b.updatedAt || "") || 0) - (Date.parse(a.updatedAt || "") || 0));
}

export async function getPlaygroundSession(id) {
  if (!id) return null;
  const session = await sessionsKv.get(id, null);
  return session && typeof session === "object" ? session : null;
}

export async function savePlaygroundSession(session) {
  if (!session?.id) throw new Error("Session id is required");
  await sessionsKv.set(session.id, session);
  return session;
}

export async function savePlaygroundSessions(sessions) {
  const list = Array.isArray(sessions) ? sessions.filter((session) => session?.id) : [];
  if (list.length === 0) return [];
  const byId = {};
  for (const session of list) byId[session.id] = session;
  await sessionsKv.setMany(byId);
  return list;
}

export async function deletePlaygroundSession(id) {
  if (!id) return false;
  await sessionsKv.remove(id);
  return true;
}
