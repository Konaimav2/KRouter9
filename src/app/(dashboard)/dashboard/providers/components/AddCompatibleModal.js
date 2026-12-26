"use client";

import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { Badge, Button, Input, Modal, Select } from "@/shared/components";
import AdvancedNodeFields from "@/shared/components/AdvancedNodeFields";
import { textToHeaders } from "@/shared/utils/nodeHeaders";
import { NODE_UA_PRESET_OPTIONS, resolveNodeUserAgentPreset } from "@/shared/constants/uaPresets";

const VARIANT_CONFIG = {
  openai: {
    title: "Add OpenAI Compatible",
    type: "openai-compatible",
    defaultBaseUrl: "https://api.openai.com/v1",
    namePlaceholder: "OpenAI Compatible (Prod)",
    prefixPlaceholder: "oc-prod",
    baseUrlHint: "Use the base URL (ending in /v1) for your OpenAI-compatible API.",
    modelIdPlaceholder: "e.g. gpt-4, claude-3-opus",
    errorLabel: "OpenAI Compatible",
    hasApiType: true,
  },
  anthropic: {
    title: "Add Anthropic Compatible",
    type: "anthropic-compatible",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    namePlaceholder: "Anthropic Compatible (Prod)",
    prefixPlaceholder: "ac-prod",
    baseUrlHint: "Use the base URL (ending in /v1) for your Anthropic-compatible API. The system will append /messages.",
    modelIdPlaceholder: "e.g. claude-3-opus",
    errorLabel: "Anthropic Compatible",
    hasApiType: false,
  },
};

const API_TYPE_OPTIONS = [
  { value: "chat", label: "Chat Completions" },
  { value: "responses", label: "Responses API" },
];

function AddCompatibleModal({ variant, isOpen, onClose, onCreated }) {
  const config = VARIANT_CONFIG[variant];
  const initialFormData = () => ({
    name: "",
    prefix: "",
    ...(config.hasApiType ? { apiType: "chat" } : {}),
    baseUrl: config.defaultBaseUrl,
  });

  const [formData, setFormData] = useState(initialFormData);
  const [submitting, setSubmitting] = useState(false);
  const [checkKey, setCheckKey] = useState("");
  const [checkModelId, setCheckModelId] = useState("");
  const [uaPreset, setUaPreset] = useState("krouter9");
  const [uaCustom, setUaCustom] = useState("");
  const [uaTimeout, setUaTimeout] = useState("");
  const [uaHeadersText, setUaHeadersText] = useState("");
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [submitError, setSubmitError] = useState("");

  // openai: reset baseUrl when apiType changes; anthropic: reset checks when opened
  useEffect(() => {
    if (config.hasApiType) {
      setFormData((prev) => ({ ...prev, baseUrl: config.defaultBaseUrl }));
    } else if (isOpen) {
      setValidationResult(null);
      setCheckKey("");
      setCheckModelId("");
    }
  }, [config.hasApiType ? formData.apiType : isOpen]);

  const handleSubmit = async () => {
    if (!formData.name.trim() || !formData.prefix.trim() || !formData.baseUrl.trim()) return;
    setSubmitting(true);
    setSubmitError("");
    try {
      const userAgent = resolveNodeUserAgentPreset(uaPreset, uaCustom);
      const customHeaders = textToHeaders(uaHeadersText);
      const res = await fetch("/api/provider-nodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          prefix: formData.prefix,
          ...(config.hasApiType ? { apiType: formData.apiType } : {}),
          baseUrl: formData.baseUrl,
          type: config.type,
          ...(userAgent ? { userAgent } : {}),
          ...(Number(uaTimeout) > 0 ? { timeoutMs: Number(uaTimeout) } : {}),
          ...(Object.keys(customHeaders).length ? { customHeaders } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        onCreated(data.node);
        setFormData(initialFormData());
        setCheckKey("");
        setUaPreset("krouter9");
        setUaCustom("");
        setUaTimeout("");
        setUaHeadersText("");
        setValidationResult(null);
      } else {
        setSubmitError(data.error || `Could not create the endpoint (HTTP ${res.status}). Check the gateway and retry.`);
      }
    } catch (error) {
      console.log(`Error creating ${config.errorLabel} node:`, error);
      setSubmitError("Could not create the endpoint. Check the gateway and retry.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleValidate = async () => {
    setValidating(true);
    try {
      const res = await fetch("/api/provider-nodes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseUrl: formData.baseUrl,
          apiKey: checkKey,
          type: config.type,
          modelId: checkModelId.trim() || undefined,
        }),
      });
      const data = await res.json();
      setValidationResult(data);
    } catch {
      setValidationResult({ valid: false, error: "Network error" });
    } finally {
      setValidating(false);
    }
  };

  const renderValidationResult = () => {
    if (!validationResult) return null;
    const { valid, error, method } = validationResult;
    if (valid) {
      return (
        <>
          <Badge variant="success">Valid</Badge>
          {method === "chat" && (
            <span className="text-sm text-[var(--text-muted)]">(via inference test)</span>
          )}
        </>
      );
    }
    return (
      <div className="flex flex-col gap-1">
        <Badge variant="error">Invalid</Badge>
        {error && <span className="text-sm text-[var(--danger)]">{error}</span>}
      </div>
    );
  };

  return (
    <Modal isOpen={isOpen} title={config.title} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-4" aria-label="Endpoint details">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Endpoint</h3>
          <Input
            label="Name"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder={config.namePlaceholder}
            hint="Required. A friendly label for this node."
          />
          <Input
            label="Prefix"
            value={formData.prefix}
            onChange={(e) => setFormData({ ...formData, prefix: e.target.value })}
            placeholder={config.prefixPlaceholder}
            hint="Required. Used as the provider prefix for model IDs."
          />
          {config.hasApiType && (
            <Select
              label="API Type"
              options={API_TYPE_OPTIONS}
              value={formData.apiType}
              onChange={(e) => setFormData({ ...formData, apiType: e.target.value })}
            />
          )}
          <Input
            label="Base URL"
            value={formData.baseUrl}
            onChange={(e) => setFormData({ ...formData, baseUrl: e.target.value })}
            placeholder={config.defaultBaseUrl}
            hint={config.baseUrlHint}
          />
        </section>
        <section className="flex flex-col gap-4 border-t border-[var(--border-subtle)] pt-4" aria-label="Request identity">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Request identity</h3>
          <Select
            label="User-Agent"
            options={NODE_UA_PRESET_OPTIONS}
            value={uaPreset}
            onChange={(e) => setUaPreset(e.target.value)}
            hint="Sent with every upstream request from this node. Default = no override."
          />
          {uaPreset === "custom" && (
            <Input
              label="Custom User-Agent"
              value={uaCustom}
              onChange={(e) => setUaCustom(e.target.value)}
              placeholder="myapp/1.0"
            />
          )}
          <AdvancedNodeFields
            timeoutMs={uaTimeout}
            onTimeoutMs={setUaTimeout}
            headersText={uaHeadersText}
            onHeadersText={setUaHeadersText}
          />
        </section>
        <section className="flex flex-col gap-4 border-t border-[var(--border-subtle)] pt-4" aria-label="Connection check">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">Connection check</h3>
          <Input
            label="API Key (for Check)"
            type="password"
            value={checkKey}
            onChange={(e) => setCheckKey(e.target.value)}
          />
          <Input
            label="Model ID (optional)"
            value={checkModelId}
            onChange={(e) => setCheckModelId(e.target.value)}
            placeholder={config.modelIdPlaceholder}
            hint="If provider lacks /models endpoint, enter a model ID to validate via chat/completions instead."
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button
              onClick={handleValidate}
              disabled={!checkKey || validating || !formData.baseUrl.trim()}
              variant="secondary"
              className="w-full sm:w-auto"
            >
              {validating ? "Checking..." : "Check"}
            </Button>
            {renderValidationResult()}
          </div>
        </section>
        {submitError ? (
          <p role="alert" className="rounded-[var(--radius-control)] border border-[var(--danger)] bg-[var(--danger-pill-bg)] px-3 py-2 text-sm text-[var(--danger)]">
            {submitError}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <Button onClick={onClose} variant="ghost" fullWidth className="sm:w-auto">
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            fullWidth
            className="sm:w-auto"
            disabled={
              !formData.name.trim() ||
              !formData.prefix.trim() ||
              !formData.baseUrl.trim() ||
              submitting
            }
          >
            {submitting ? "Creating..." : "Create"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

AddCompatibleModal.propTypes = {
  variant: PropTypes.oneOf(["openai", "anthropic"]).isRequired,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onCreated: PropTypes.func.isRequired,
};

export default AddCompatibleModal;
