"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useRef } from "react";
import { Card, Button, Badge, Modal, Input, ModelSelectModal } from "@/shared/components";
import Image from "next/image";
import { pickDefaultKeyId, labelForMaskedKey } from "@/lib/maskedKeyClient";
import { useOnDemandKey } from "@/shared/hooks/useOnDemandKey";

export default function AntigravityToolCard({
  tool,
  isExpanded,
  onToggle,
  baseUrl,
  apiKeys,
  activeProviders,
  hasActiveProviders,
  cloudEnabled,
  initialStatus,
}) {
  const [status, setStatus] = useState(initialStatus || null);
  const [loading, setLoading] = useState(false);
  const [startingStep, setStartingStep] = useState(null); // "cert" | "server" | "dns" | null
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [sudoPassword, setSudoPasswordState] = useState("");
  // Mirror of the typed sudo password, read when an action runs so retry
  // closures never capture the value itself.
  const sudoPasswordRef = useRef("");
  // Key ID only: the raw key is revealed at Start time, never kept in state.
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [message, setMessage] = useState(null);
  const [modelMappings, setModelMappings] = useState({});
  const [modalOpen, setModalOpen] = useState(false);
  const [currentEditingAlias, setCurrentEditingAlias] = useState(null);
  const [modelAliases, setModelAliases] = useState({});
  const onDemand = useOnDemandKey();

  const setSudoPassword = (value) => {
    sudoPasswordRef.current = value;
    setSudoPasswordState(value);
  };
  const clearSudoPassword = () => setSudoPassword("");

  // Never keep the sudo password after the card goes away.
  useEffect(() => () => { sudoPasswordRef.current = ""; }, []);

  useEffect(() => {
    if (apiKeys?.length > 0 && !selectedKeyId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectedKeyId(pickDefaultKeyId(apiKeys) || "");
    }
  }, [apiKeys, selectedKeyId]);

  useEffect(() => {
    if (initialStatus) setStatus(initialStatus);
  }, [initialStatus]);

  useEffect(() => {
    if (!isExpanded) return;
    if (!status) fetchStatus();
    loadSavedMappings();
    fetchModelAliases();
  }, [isExpanded]);

  const loadSavedMappings = async () => {
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm/alias?tool=antigravity");
      if (res.ok) {
        const data = await res.json();
        const aliases = data.aliases || {};

        if (Object.keys(aliases).length > 0) {
          setModelMappings(aliases);
        }
      }
    } catch (error) {
      console.log("Error loading saved mappings:", error);
    }
  };

  const fetchModelAliases = async () => {
    try {
      const res = await fetch("/api/models/alias");
      const data = await res.json();
      if (res.ok) setModelAliases(data.aliases || {});
    } catch (error) {
      console.log("Error fetching model aliases:", error);
    }
  };

  const fetchStatus = async () => {
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm");
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch (error) {
      console.log("Error fetching status:", error);
      setStatus({ running: false });
    }
  };

  // MITM elevation is decided by the server OS, not by this browser's OS.
  const serverIsWindows = status?.isWin === true;
  const canRunWithoutPassword = serverIsWindows || status?.hasCachedPassword || status?.needsSudoPassword === false;

  const handleStart = () => {
    if (canRunWithoutPassword) {
      doStart("");
    } else {
      setShowPasswordModal(true);
      setMessage(null);
    }
  };

  const handleStop = () => {
    if (canRunWithoutPassword) {
      doStop("");
    } else {
      setShowPasswordModal(true);
      setMessage(null);
    }
  };

  // Retry re-reads the password at retry time; if it was cleared (modal
  // closed, selection changed) and one is needed, ask for it again.
  const retryStart = () => {
    const password = sudoPasswordRef.current;
    if (!canRunWithoutPassword && !password) {
      setShowPasswordModal(true);
      return;
    }
    doStart(password);
  };

  const doStart = async (password) => {
    setLoading(true);
    setMessage(null);
    // Show steps progressing in order
    setStartingStep("cert");
    try {
      let keyToUse = null;
      const keyId = selectedKeyId || pickDefaultKeyId(apiKeys);
      if (keyId) {
        // Lazy single-record reveal at click time; a failure (429 included)
        // shows an inline alert with Retry and leaves Start enabled.
        await onDemand.withKey(keyId, (raw) => { keyToUse = raw; }, "start", {
          retry: retryStart,
        });
        if (!keyToUse) {
          setStartingStep(null);
          return;
        }
      } else if (!cloudEnabled) {
        keyToUse = "sk_krouter9";
      }

      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: keyToUse, sudoPassword: password }),
      });

      const data = await res.json();
      if (res.ok) {
        setStartingStep(null);
        setMessage({ type: "success", text: "MITM started" });
        setShowPasswordModal(false);
        clearSudoPassword();
        fetchStatus();
      } else {
        setStartingStep(null);
        setMessage({ type: "error", text: data.error || "Failed to start" });
      }
    } catch (error) {
      setStartingStep(null);
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const doStop = async (password) => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sudoPassword: password }),
      });

      const data = await res.json();
      if (res.ok) {
        setMessage({ type: "success", text: "MITM stopped" });
        setShowPasswordModal(false);
        clearSudoPassword();
        fetchStatus();
      } else {
        setMessage({ type: "error", text: data.error || "Failed to stop" });
      }
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPassword = () => {
    if (!sudoPassword.trim()) {
      setMessage({ type: "error", text: "Sudo password is required" });
      return;
    }
    if (status?.running) {
      doStop(sudoPassword);
    } else {
      doStart(sudoPassword);
    }
  };

  const openModelSelector = (alias) => {
    setCurrentEditingAlias(alias);
    setModalOpen(true);
  };

  const handleModelSelect = (model) => {
    if (currentEditingAlias) {
      setModelMappings(prev => ({
        ...prev,
        [currentEditingAlias]: model.value,
      }));
    }
  };

  const handleModelMappingChange = (alias, value) => {
    setModelMappings(prev => ({
      ...prev,
      [alias]: value,
    }));
  };

  const handleSaveMappings = async () => {
    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch("/api/cli-tools/antigravity-mitm/alias", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "antigravity", mappings: modelMappings }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save mappings");
      }

      setMessage({ type: "success", text: "Mappings saved!" });
    } catch (error) {
      setMessage({ type: "error", text: error.message });
    } finally {
      setLoading(false);
    }
  };

  const isRunning = status?.running;

  return (
    <Card padding="xs" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 hover:cursor-pointer sm:items-center" onClick={onToggle}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="size-8 flex items-center justify-center shrink-0">
            <Image
              src="/providers/antigravity.png"
              alt={tool.name}
              width={32}
              height={32}
              className="size-8 object-contain rounded-[var(--radius-control)]"
              sizes="32px"
              onError={(e) => { e.target.style.display = "none"; }}
            loading="lazy"
            decoding="async"
            />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 className="font-medium text-sm">{tool.name}</h3>
              {isRunning ? (
                <Badge variant="success" size="sm">Active</Badge>
              ) : (
                <Badge variant="default" size="sm">Inactive</Badge>
              )}
            </div>
            <p className="text-xs text-[var(--text-muted)] truncate">{tool.description}</p>
          </div>
        </div>
        <Icon name="expand_more" className={`text-[var(--text-muted)] text-[20px] transition-transform ${isExpanded ? "rotate-180" : ""}`} />
      </div>

      {isExpanded && (
        <div className="mt-4 pt-4 border-t border-[var(--border)] flex flex-col gap-4">
          {/* Status indicators — ordered: Cert → Server → DNS */}
          <div className="flex items-center gap-1">
            {[
              { key: "cert", label: "Cert", ok: status?.certExists },
              { key: "server", label: "Server", ok: status?.running },
              { key: "dns", label: "DNS", ok: status?.dnsConfigured },
            ].map(({ key, label, ok }, i) => {
              const isLoading = startingStep === key;
              return (
                <div key={key} className="flex items-center">
                  <div className="flex items-center gap-1 px-2 py-1 rounded-[var(--radius-compact)]">
                    {isLoading ? (
                      <Icon name="progress_activity" className="text-[14px] text-[var(--accent)] animate-spin" />
                    ) : (
                      <Icon name={ok ? "check_circle" : "radio_button_unchecked"} className={`text-[14px] ${ok ? "text-[var(--success)]" : "text-[var(--text-muted)]"}`} />
                    )}
                    <span className={`text-xs font-medium ${isLoading ? "text-[var(--accent)]" : ok ? "text-[var(--success)]" : "text-[var(--text-muted)]"}`}>
                      {label}
                    </span>
                  </div>
                  {i < 2 && <Icon name="arrow_forward" className="text-[12px] text-[var(--text-muted)]" />}
                </div>
              );
            })}
          </div>

          {/* Start/Stop Button */}
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
            {isRunning ? (
              <button
                onClick={handleStop}
                disabled={loading}
                className="min-h-11 px-4 py-2 rounded-[var(--radius-control)] bg-[var(--danger-wash)] border border-[var(--danger)] text-[var(--danger)] font-medium text-sm flex items-center gap-2 hover:bg-[var(--danger-wash)] transition-colors disabled:opacity-50"
              >
                <Icon name="stop_circle" className="text-[18px]" />
                Stop MITM
              </button>
            ) : (
              <button
                onClick={handleStart}
                disabled={loading || !hasActiveProviders}
                className="min-h-11 px-4 py-2 rounded-[var(--radius-control)] bg-[var(--accent-wash)] border border-[var(--accent)] text-[var(--accent)] font-medium text-sm flex items-center gap-2 hover:bg-[var(--accent-wash)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Icon name="play_circle" className="text-[18px]" />
                Start MITM
              </button>
            )}
          </div>

          {onDemand.error && (
            <div role="alert" className="flex flex-wrap items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs bg-[var(--danger-wash)] text-[var(--danger)]">
              <Icon name="error" className="text-[14px]" />
              <span className="break-words">{onDemand.error}</span>
              <button type="button" onClick={onDemand.retry} className="min-h-11 px-2 underline hover:text-[var(--accent)]">Retry</button>
            </div>
          )}

          {message?.type === "error" && (
            <div className="flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs bg-[var(--danger-wash)] text-[var(--danger)]">
              <Icon name="error" className="text-[14px]" />
              <span>{message.text}</span>
            </div>
          )}

          {/* When running: API Key + Model Mappings */}
          {isRunning && (
            <>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">API Key</span>
                <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                {apiKeys.length > 0 ? (
                  <select
                    aria-label="API key for Antigravity"
                    value={selectedKeyId}
                    onChange={(e) => { onDemand.reset(); clearSudoPassword(); setSelectedKeyId(e.target.value); }}
                    className="min-h-11 w-full min-w-0 px-2 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] text-xs border border-[var(--border-strong)] focus:border-[var(--accent)] sm:py-1.5"
                  >
                    {apiKeys.map((key) => <option key={key.id} value={key.id}>{labelForMaskedKey(key)}</option>)}
                  </select>
                ) : (
                  <span className="min-w-0 rounded-[var(--radius-control)] bg-[var(--surface-muted)] px-2 py-2 text-xs text-[var(--text-muted)] sm:py-1.5">
                    {cloudEnabled ? "No API keys - Create one in Keys page" : "sk_krouter9 (default)"}
                  </span>
                )}
              </div>

              {tool.defaultModels.map((model) => (
                <div key={model.alias} className="grid grid-cols-1 gap-1.5 sm:grid-cols-[8rem_auto_1fr_auto] sm:items-center sm:gap-2">
                  <span className="text-xs font-semibold text-[var(--text)] sm:text-right sm:text-sm">{model.name}</span>
                  <Icon name="arrow_forward" className="hidden text-[var(--text-muted)] text-[14px] sm:inline" />
                  <div className="relative w-full min-w-0">
                    <input
                      type="text"
                      value={modelMappings[model.alias] || ""}
                      onChange={(e) => handleModelMappingChange(model.alias, e.target.value)}
                      placeholder="provider/model-id"
                      className="min-h-11 w-full min-w-0 pl-2 pr-7 py-2 bg-[var(--surface)] rounded-[var(--radius-control)] border border-[var(--border-strong)] text-xs focus:border-[var(--accent)] sm:py-1.5"
                    />
                    {modelMappings[model.alias] && (
                      <button
                        onClick={() => handleModelMappingChange(model.alias, "")}
                        type="button"
                        aria-label={`Clear mapping for ${model.alias}`}
                        className="hit-target absolute right-1 top-1/2 -translate-y-1/2 inline-flex size-6 items-center justify-center p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)] rounded-[var(--radius-control)] transition-colors"
                        title="Clear"
                      >
                        <Icon name="close" className="text-[14px]" />
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => openModelSelector(model.alias)}
                    disabled={!hasActiveProviders}
                    className={`min-h-11 w-full sm:w-auto rounded-[var(--radius-control)] border px-2 py-2 text-xs transition-colors sm:py-1.5 whitespace-nowrap sm:shrink-0 ${hasActiveProviders ? "bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer" : "opacity-50 cursor-not-allowed border-[var(--border)]"}`}
                  >
                    Select
                  </button>
                </div>
              ))}

              <div className="grid grid-cols-1 gap-2 sm:flex sm:items-center">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveMappings}
                  disabled={loading || Object.keys(modelMappings).length === 0}
                >
                  <Icon name="save" className="text-[14px] mr-1" />
                  Save Mappings
                </Button>
              </div>
            </>
          )}

          {/* Windows admin warning */}
          {!isRunning && serverIsWindows && (
            <div className="flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs bg-[var(--warning-wash)] text-[var(--warning)] border border-[var(--warning)]">
              <Icon name="warning" className="text-[14px]" />
              <span>Windows: Run terminal (KRouter9) as Administrator to enable MITM</span>
            </div>
          )}

          {/* When stopped: how it works */}
          {!isRunning && (
            <div className="flex flex-col gap-1.5 px-1">
              <p className="text-xs text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text)]">How it works:</span> Intercepts Antigravity traffic via DNS redirect, letting you reroute models through KRouter9.
              </p>
              <div className="flex flex-col gap-0.5 text-[11px] text-[var(--text-muted)]">
                <span>1. Generates SSL cert & adds to system keychain</span>
                <span>2. Redirects <code className="text-micro bg-[var(--surface)] px-1 rounded-[var(--radius-control)]">daily-cloudcode-pa.googleapis.com</code> → localhost</span>
                <span>3. Maps Antigravity models to any provider via KRouter9</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Password Modal */}
      <Modal
        isOpen={showPasswordModal}
        onClose={() => {
          setShowPasswordModal(false);
          clearSudoPassword();
          setMessage(null);
        }}
        title="Sudo Password Required"
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 p-3 bg-[var(--warning-wash)] border border-[var(--warning)] rounded-[var(--radius-control)]">
            <Icon name="warning" className="text-[var(--warning)] text-[20px]" />
            <p className="text-xs text-[var(--text-muted)]">Required for SSL certificate and DNS configuration</p>
          </div>

          <Input
            type="password"
            placeholder="Enter sudo password"
            value={sudoPassword}
            onChange={(e) => setSudoPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !loading) handleConfirmPassword();
            }}
          />

          {message && (
            <div className={`flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-control)] text-xs ${message.type === "success" ? "bg-[var(--success-wash)] text-[var(--success)]" : "bg-[var(--danger-wash)] text-[var(--danger)]"}`}>
              <Icon name={message.type === "success" ? "check_circle" : "error"} className="text-[14px]" />
              <span>{message.text}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setShowPasswordModal(false); clearSudoPassword(); setMessage(null); }}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleConfirmPassword}
              loading={loading}
            >
              Confirm
            </Button>
          </div>
        </div>
      </Modal>

      {/* Model Select Modal */}
      {modalOpen && (
        <ModelSelectModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          onSelect={handleModelSelect}
          selectedModel={currentEditingAlias ? modelMappings[currentEditingAlias] : null}
          activeProviders={activeProviders}
          modelAliases={modelAliases}
          title={`Select model for ${currentEditingAlias}`}
        />
      )}
    </Card>
  );
}
