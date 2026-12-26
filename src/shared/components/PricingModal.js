"use client";

import { useState, useEffect } from "react";
import Icon from "./Icon";
import Modal from "./Modal";
import Button from "./Button";
import { getDefaultPricing } from "open-sse/providers/pricing.js";

const RATE_INPUT_CLASS = "data-text min-h-11 w-20 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-end text-[13px] text-[var(--text)] focus:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring-color)]";

export default function PricingModal({ isOpen, onClose, onSave }) {
  const [pricingData, setPricingData] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (isOpen) {
      loadPricing();
    }
  }, [isOpen]);

  const handleClose = () => {
    setSaveError("");
    onClose();
  };

  const loadPricing = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/pricing");
      if (response.ok) {
        const data = await response.json();
        setPricingData(data);
      } else {
        // Fallback to defaults
        const defaults = getDefaultPricing();
        setPricingData(defaults);
      }
    } catch (error) {
      console.error("Failed to load pricing:", error);
      const defaults = getDefaultPricing();
      setPricingData(defaults);
    } finally {
      setLoading(false);
    }
  };

  const handlePricingChange = (provider, model, field, value) => {
    const numValue = parseFloat(value);
    if (isNaN(numValue) || numValue < 0) return;

    setPricingData(prev => {
      const newData = { ...prev };
      if (!newData[provider]) newData[provider] = {};
      if (!newData[provider][model]) newData[provider][model] = {};
      newData[provider][model][field] = numValue;
      return newData;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch("/api/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pricingData)
      });

      if (response.ok) {
        onSave?.();
        onClose();
      } else {
        let detail = "";
        try {
          const error = await response.json();
          detail = error?.error || "";
        } catch {
          detail = "";
        }
        setSaveError(detail ? `Failed to save pricing: ${detail}` : "Failed to save pricing");
      }
    } catch (error) {
      console.error("Failed to save pricing:", error);
      setSaveError("Failed to save pricing");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!confirm("Reset all pricing to defaults? This cannot be undone.")) return;

    setSaveError("");
    try {
      const response = await fetch("/api/pricing", { method: "DELETE" });
      if (response.ok) {
        const defaults = getDefaultPricing();
        setPricingData(defaults);
      } else {
        setSaveError("Failed to reset pricing");
      }
    } catch (error) {
      console.error("Failed to reset pricing:", error);
      setSaveError("Failed to reset pricing");
    }
  };

  if (!isOpen) return null;

  // Get all unique providers and models for display
  const allProviders = Object.keys(pricingData).sort();
  const pricingFields = ["input", "output", "cached", "reasoning", "cache_creation"];

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Pricing Configuration"
      size="lg"
      footer={
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="secondary"
            onClick={handleReset}
            disabled={saving}
            className="wr-btn-danger-text"
          >
            Reset to Defaults
          </Button>
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={handleClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="button" variant="primary" disabled={saving} aria-busy={saving || undefined} onClick={handleSave}>
              {saving ? (
                <>
                  <Icon name="progress_activity" className="text-[18px] motion-safe:animate-spin motion-reduce:hidden" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {saveError && (
          <p role="alert" className="rounded-[var(--radius-compact)] border border-[var(--danger)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--danger)]">
            {saveError}
          </p>
        )}
        {loading ? (
          <div role="status" aria-busy="true" className="py-8 text-center text-sm text-[var(--text-muted)]">
            Loading pricing data...
          </div>
        ) : (
          <div className="space-y-6">
            {/* Instructions */}
            <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-sm">
              <p className="mb-1 font-medium text-[var(--text)]">Pricing Rates Format</p>
              <p className="text-[var(--text-muted)]">
                All rates are in <strong className="text-[var(--text)]">dollars per million tokens</strong> ($/1M tokens).
                Example: Input rate of 2.50 means $2.50 per 1,000,000 input tokens.
              </p>
            </div>

            {/* Pricing Tables */}
            {allProviders.map(provider => {
              const models = Object.keys(pricingData[provider]).sort();
              return (
                <div key={provider} className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)]">
                  <div className="bg-[var(--surface-muted)] px-4 py-2 text-sm font-semibold text-[var(--text)]">
                    {provider.toUpperCase()}
                  </div>
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label={`${provider} pricing rates`}
                    className="overflow-x-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring-color)]"
                  >
                    <table className="w-full min-w-[640px] text-[13px]">
                      <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th scope="col" className="px-3 py-2 text-start font-medium">Model</th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">Input</th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">Output</th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">Cached</th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">Reasoning</th>
                          <th scope="col" className="px-3 py-2 text-end font-medium">Cache Creation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {models.map(model => (
                          <tr key={model} className="hover:bg-[var(--surface-hover)]">
                            <th scope="row" className="px-3 py-2 text-start font-medium font-mono text-[var(--text)]">{model}</th>
                            {pricingFields.map(field => (
                              <td key={field} className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  aria-label={`${model} ${field.replace("_", " ")} rate`}
                                  value={pricingData[provider][model][field] || 0}
                                  onChange={(e) => handlePricingChange(provider, model, field, e.target.value)}
                                  className={RATE_INPUT_CLASS}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}

            {allProviders.length === 0 && (
              <div className="py-8 text-center text-sm text-[var(--text-muted)]">
                No pricing data available
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
