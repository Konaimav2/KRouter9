"use client";

import Icon from "@/shared/components/Icon";
import Badge from "./Badge";
import Button from "./Button";
import { useEffect, useMemo, useState } from "react";
import Modal from "./Modal";

const REGISTRY_ENDPOINT = "/api/cli-tools/cowork-mcp-registry";
const TOOLS_ENDPOINT = "/api/cli-tools/cowork-mcp-tools";

const FIELD_CLASS = "wr-field min-h-11 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[16px] text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)] sm:text-sm";

export default function McpMarketplaceModal({ isOpen, onClose, onAdd, addedNames = [] }) {
  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState(null);
  const [expandedUrl, setExpandedUrl] = useState(null);
  const [toolsCache, setToolsCache] = useState({});
  const [toolsLoading, setToolsLoading] = useState({});
  const [toolSelection, setToolSelection] = useState({});

  useEffect(() => {
    if (!isOpen) return;
    if (servers.length > 0) return;
    setLoading(true);
    fetch(REGISTRY_ENDPOINT)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) setError(d.error);
        else setServers(d.servers || []);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [isOpen]);

  const addedSet = useMemo(() => new Set(addedNames), [addedNames]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return servers.filter((s) => {
      if (filter === "authless" && s.oauth) return false;
      if (filter === "oauth" && !s.oauth) return false;
      if (!q) return true;
      return (
        (s.title || "").toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q) ||
        (s.name || "").toLowerCase().includes(q)
      );
    });
  }, [servers, search, filter]);

  const fetchTools = async (server) => {
    if (toolsCache[server.url]) return;
    setToolsLoading((p) => ({ ...p, [server.url]: true }));
    try {
      const r = await fetch(TOOLS_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: server.url }),
      });
      const d = await r.json();
      const tools = d.tools || [];
      const fallback = Array.isArray(server.toolNames) ? server.toolNames : [];
      const toolNames = tools.length > 0 ? tools.map((t) => t.name) : fallback;
      setToolsCache((p) => ({ ...p, [server.url]: { tools, requiresAuth: !!d.requiresAuth, error: d.error } }));
      // Default: all checked
      setToolSelection((p) => ({ ...p, [server.url]: Object.fromEntries(toolNames.map((t) => [t, true])) }));
    } catch (e) {
      setToolsCache((p) => ({ ...p, [server.url]: { tools: [], error: e.message } }));
    } finally {
      setToolsLoading((p) => ({ ...p, [server.url]: false }));
    }
  };

  const expandServer = (server) => {
    if (expandedUrl === server.url) {
      setExpandedUrl(null);
      return;
    }
    setExpandedUrl(server.url);
    fetchTools(server);
  };

  const toggleTool = (url, tool) => {
    setToolSelection((prev) => ({ ...prev, [url]: { ...prev[url], [tool]: !prev[url]?.[tool] } }));
  };

  const setAllTools = (url, value) => {
    const sel = toolSelection[url] || {};
    setToolSelection((prev) => ({ ...prev, [url]: Object.fromEntries(Object.keys(sel).map((t) => [t, value])) }));
  };

  const confirmAdd = (server) => {
    const sel = toolSelection[server.url] || {};
    const enabled = Object.keys(sel).filter((t) => sel[t]);
    onAdd?.({
      name: server.slug || server.name,
      title: server.title,
      description: server.description,
      url: server.url,
      transport: server.transport,
      oauth: server.oauth,
      toolNames: enabled,
    });
    setExpandedUrl(null);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Browse MCP Marketplace" size="lg">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or description..."
            aria-label="Search MCP servers"
            className={`${FIELD_CLASS} min-w-0 flex-1`}
          />
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Filter servers"
            className={`${FIELD_CLASS} pe-8`}
          >
            <option value="all">All</option>
            <option value="authless">Authless</option>
            <option value="oauth">OAuth</option>
          </select>
        </div>

        {error && (
          <div role="alert" className="rounded-[var(--radius-compact)] border border-[var(--danger)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {loading && (
          <div role="status" aria-busy="true" className="flex items-center justify-center gap-2 py-4 text-xs text-[var(--text-muted)]">
            <Icon name="progress_activity" className="text-[18px] motion-safe:animate-spin motion-reduce:hidden" />
            <span>Loading registry...</span>
          </div>
        )}

        {!loading && (
          <div className="flex max-h-[60vh] flex-col divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]">
            {filtered.length === 0 && (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">No servers match filter</div>
            )}
            {filtered.map((s) => {
              const added = addedSet.has(s.slug || s.name);
              const expanded = expandedUrl === s.url;
              const cache = toolsCache[s.url];
              const isLoadingTools = toolsLoading[s.url];
              const sel = toolSelection[s.url] || {};
              const toolKeys = Object.keys(sel);
              const selectedCount = Object.values(sel).filter(Boolean).length;
              return (
                <div key={s.url} className="min-w-0">
                  <div className="flex items-start gap-2 px-3 py-2.5 hover:bg-[var(--surface-hover)]">
                    {s.iconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.iconUrl} alt="" className="size-7 shrink-0 rounded-[var(--radius-compact)] object-contain" onError={(e) => { e.target.style.display = "none"; }} loading="lazy" decoding="async" />
                    ) : (
                      <div className="size-7 shrink-0 rounded-[var(--radius-compact)] bg-[var(--surface-muted)]" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-[var(--text)]">{s.title}</span>
                        {s.oauth ? (
                          <Badge variant="warning" size="sm">OAuth</Badge>
                        ) : (
                          <Badge variant="success" size="sm">Authless</Badge>
                        )}
                        {s.toolCount > 0 && (
                          <span className="text-micro text-[var(--text-muted)]">{s.toolCount} tools</span>
                        )}
                      </div>
                      {s.description && (
                        <p className="mt-0.5 line-clamp-2 text-micro text-[var(--text-muted)]">{s.description}</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={added ? "secondary" : expanded ? "secondary" : "primary"}
                      disabled={added}
                      onClick={() => added ? null : expandServer(s)}
                      className="shrink-0"
                    >
                      {added ? "Added" : expanded ? "Cancel" : "+ Add"}
                    </Button>
                  </div>
                  {expanded && (
                    <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-3">
                      {isLoadingTools && (
                        <div role="status" className="flex items-center gap-2 py-1 text-micro text-[var(--text-muted)]">
                          <Icon name="progress_activity" className="text-[14px] motion-safe:animate-spin motion-reduce:hidden" />
                          <span>Probing server for tools...</span>
                        </div>
                      )}
                      {!isLoadingTools && cache?.requiresAuth && (
                        <p className="rounded-[var(--radius-compact)] border border-[var(--warning)] bg-[var(--surface)] px-2 py-1.5 text-micro text-[var(--warning)]">
                          OAuth required. Add now and authenticate after Apply; tool list will be discovered after first connect.
                        </p>
                      )}
                      {!isLoadingTools && cache?.error && !cache?.requiresAuth && (
                        <p role="alert" className="rounded-[var(--radius-compact)] border border-[var(--danger)] bg-[var(--surface)] px-2 py-1.5 text-micro text-[var(--danger)]">
                          Probe failed: {cache.error}
                        </p>
                      )}
                      {!isLoadingTools && toolKeys.length === 0 && !cache?.requiresAuth && !cache?.error && (
                        <p className="text-micro text-[var(--text-muted)]">No tools advertised by server.</p>
                      )}
                      {!isLoadingTools && toolKeys.length > 0 && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-micro text-[var(--text-muted)]">{selectedCount}/{toolKeys.length} tools enabled</span>
                            <div className="flex items-center gap-1">
                              <button type="button" onClick={() => setAllTools(s.url, true)} className="min-h-11 rounded-[var(--radius-compact)] px-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]">All</button>
                              <span aria-hidden="true" className="text-micro text-[var(--text-muted)]">·</span>
                              <button type="button" onClick={() => setAllTools(s.url, false)} className="min-h-11 rounded-[var(--radius-compact)] px-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]">None</button>
                            </div>
                          </div>
                          <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
                            {toolKeys.map((t) => (
                              <label key={t} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-compact)] px-2 text-xs text-[var(--text)] hover:bg-[var(--surface-hover)]">
                                <input
                                  type="checkbox"
                                  checked={!!sel[t]}
                                  onChange={() => toggleTool(s.url, t)}
                                  className="size-4 accent-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]"
                                />
                                <span className="truncate">{t}</span>
                              </label>
                            ))}
                          </div>
                        </>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => confirmAdd(s)}
                        className="self-end"
                      >
                        Confirm Add
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="text-end text-micro text-[var(--text-muted)]">
          {filtered.length} of {servers.length} servers
        </div>
      </div>
    </Modal>
  );
}
