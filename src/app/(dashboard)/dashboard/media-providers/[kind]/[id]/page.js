"use client";

import Icon from "@/shared/components/Icon";
import { useParams, notFound, useRouter } from "next/navigation";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Badge, Button, AddCustomEmbeddingModal, NoAuthProxyCard, ProviderInfoCard } from "@/shared/components";
import ProviderIcon from "@/shared/components/ProviderIcon";
import { MEDIA_PROVIDER_KINDS, AI_PROVIDERS, isCustomEmbeddingProvider } from "@/shared/constants/providers";
import ConnectionsCard from "@/app/(dashboard)/dashboard/providers/components/ConnectionsCard";
import ModelsCard from "@/app/(dashboard)/dashboard/providers/components/ModelsCard";
import { KIND_EXAMPLE_CONFIG } from "./components/exampleShared";
import { EmbeddingExampleCard } from "./components/EmbeddingExampleCard";
import { TtsExampleCard } from "./components/TtsExampleCard";
import { GenericExampleCard } from "./components/GenericExampleCard";
import { SttExampleCard } from "./components/SttExampleCard";

// MediaProviderDetailPage
export default function MediaProviderDetailPage() {
  const { kind, id } = useParams();
  const router = useRouter();
  const kindConfig = MEDIA_PROVIDER_KINDS.find((k) => k.id === kind);
  const isCustom = isCustomEmbeddingProvider(id) && kind === "embedding";

  const handleDeleteCustom = async () => {
    if (!confirm("Delete this Custom Embedding node?")) return;
    try {
      const res = await fetch(`/api/provider-nodes/${id}`, { method: "DELETE" });
      if (res.ok) router.push(`/dashboard/media-providers/${kind}`);
    } catch (error) {
      console.log("Error deleting custom embedding node:", error);
    }
  };

  const [customNode, setCustomNode] = useState(null);
  const [customLoading, setCustomLoading] = useState(isCustom);
  const [showEditModal, setShowEditModal] = useState(false);

  // Fetch custom node info from API for custom embedding nodes
  useEffect(() => {
    if (!isCustom) return;
    let cancelled = false;
    fetch("/api/provider-nodes", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setCustomNode((d.nodes || []).find((n) => n.id === id) || null);
        setCustomLoading(false);
      })
      .catch(() => { if (!cancelled) setCustomLoading(false); });
    return () => { cancelled = true; };
  }, [id, isCustom]);

  if (!kindConfig) return notFound();

  const builtInProvider = AI_PROVIDERS[id];

  // For custom embedding nodes, build a synthetic provider object
  const provider = isCustom
    ? (customNode ? { id, name: customNode.name || "Custom Embedding", textIcon: "CE" } : null)
    : builtInProvider;

  if (!isCustom && !builtInProvider) return notFound();
  if (isCustom && !customLoading && !customNode) return notFound();
  if (isCustom && customLoading) {
    return <div role="status" className="media-panel mx-auto max-w-xl p-6 text-center text-sm text-[var(--text-muted)]">Loading...</div>;
  }

  const kinds = isCustom ? ["embedding"] : (provider.serviceKinds ?? ["llm"]);
  if (!isCustom && !kinds.includes(kind)) return notFound();
  const showsModels = kind !== "tts" && kind !== "webSearch" && kind !== "webFetch";
  const hasInfoConfig = !isCustom && (provider.searchConfig || provider.fetchConfig || provider.ttsConfig || provider.sttConfig || provider.embeddingConfig || provider.searchViaChat);
  const hasExample = kind === "embedding" || kind === "tts" || (kind === "stt" && !isCustom) || (!isCustom && KIND_EXAMPLE_CONFIG[kind]);

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb" className="min-w-0">
        <Link
          href={`/dashboard/media-providers/${kind}`}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--accent)]"
        >
          <Icon name="arrow_back" size={18} />
          {kindConfig.label}
        </Link>
      </nav>

      <header className="media-page-head media-detail-hero flex flex-col gap-4 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="media-page-head__main flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="media-icon-tile size-12 rounded-[var(--radius-control)]">
            <ProviderIcon
              src={isCustom ? null : `/providers/${provider.id}.png`}
              alt={provider.name}
              size={40}
              className="object-contain max-w-[40px] max-h-[40px]"
              fallbackText={provider.textIcon || provider.id.slice(0, 2).toUpperCase()}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-micro font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">{kindConfig.label} provider</p>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <h1 className="page-title text-title font-semibold tracking-[-0.02em]">{provider.name}</h1>
              {!isCustom && provider.notice?.apiKeyUrl && (
                <a
                  href={provider.notice.apiKeyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
                >
                  <Icon name="open_in_new" size={14} />
                  Get API Key
                </a>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {isCustom && <Badge variant="default" size="sm">Custom · {customNode?.prefix}</Badge>}
              {kinds.map((k) => (
                <Badge key={k} variant={k === kind ? "primary" : "default"} size="sm">
                  {k.toUpperCase()}
                </Badge>
              ))}
            </div>
          </div>
        </div>
        {isCustom && (
          <div className="media-page-head__actions flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Button size="sm" variant="secondary" icon="edit" onClick={() => setShowEditModal(true)}>
              Edit
            </Button>
            <Button size="sm" variant="danger" icon="delete" onClick={handleDeleteCustom}>
              Delete
            </Button>
          </div>
        )}
      </header>

      <dl className="media-detail-facts m-0 grid grid-cols-1 gap-px overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--border-subtle)] sm:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
          <dt className="text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Provider ID</dt>
          <dd className="data-text m-0 truncate text-sm text-[var(--text)]">{provider.id}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
          <dt className="text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Credential mode</dt>
          <dd className="m-0 text-sm text-[var(--text)]">{!isCustom && provider.noAuth ? "No key required" : "API key or connection"}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 bg-[var(--surface)] px-4 py-3">
          <dt className="text-micro font-medium uppercase tracking-[0.04em] text-[var(--text-muted)]">Service kinds</dt>
          <dd className="data-text m-0 truncate text-sm text-[var(--text)]">{kinds.join(", ")}</dd>
        </div>
      </dl>

      {/* Kind-specific notice (e.g. codex/image requires Plus) */}
      {!isCustom && provider.kindNotice?.[kind] && (
        <div className="media-notice media-notice--warning" role="status">
          <Icon name="warning" size={20} className="media-notice__icon" />
          <p className="media-notice__body">{provider.kindNotice[kind]}</p>
        </div>
      )}

      {/* Provider notice text (only when there's actual text content) */}
      {!isCustom && provider.notice?.text && !provider.deprecated && (
        <div className="media-notice media-notice--info">
          <Icon name="info" size={16} className="media-notice__icon" />
          <p className="media-notice__body">{provider.notice.text}</p>
          {provider.notice.apiKeyUrl && (
            <a
              href={provider.notice.apiKeyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="media-control media-control--primary inline-flex min-h-11 shrink-0 items-center justify-center"
            >
              Get API Key →
            </a>
          )}
        </div>
      )}

      <div className="media-detail-stack flex min-w-0 flex-col gap-5">
        <section className="media-detail-block min-w-0" aria-labelledby="media-detail-connections-title">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="data-text inline-flex size-6 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">01</span>
            <h2 id="media-detail-connections-title" className="m-0 text-lg font-semibold text-[var(--text)]">Connections</h2>
          </div>
          {!isCustom && provider.noAuth ? (
            <NoAuthProxyCard providerId={id} />
          ) : (
            <ConnectionsCard providerId={id} isOAuth={false} />
          )}
        </section>

        {showsModels && (
          <section className="media-detail-block min-w-0" aria-labelledby="media-detail-models-title">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="data-text inline-flex size-6 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">02</span>
              <h2 id="media-detail-models-title" className="m-0 text-lg font-semibold text-[var(--text)]">Models</h2>
            </div>
            <ModelsCard
              providerId={id}
              kindFilter={kind}
              providerAliasOverride={isCustom ? customNode?.prefix : undefined}
            />
          </section>
        )}

        {hasInfoConfig && (
          <section className="media-detail-block min-w-0" aria-labelledby="media-detail-info-title">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="data-text inline-flex size-6 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">03</span>
              <h2 id="media-detail-info-title" className="m-0 text-lg font-semibold text-[var(--text)]">{kindConfig.label} configuration</h2>
            </div>
            <ProviderInfoCard
              config={
                kind === "webFetch" ? provider.fetchConfig
                  : kind === "tts" ? provider.ttsConfig
                  : kind === "stt" ? provider.sttConfig
                  : kind === "embedding" ? provider.embeddingConfig
                  : provider.searchConfig || { mode: "chat-completions", defaultModel: provider.searchViaChat?.defaultModel, pricingUrl: provider.searchViaChat?.pricingUrl, freeTier: provider.searchViaChat?.freeTier }
              }
              provider={provider}
              title={`${kindConfig.label} Config`}
            />
          </section>
        )}

        {hasExample && (
          <section className="media-detail-block min-w-0" aria-labelledby="media-detail-example-title">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="data-text inline-flex size-6 items-center justify-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold text-[var(--accent)]" aria-hidden="true">04</span>
              <h2 id="media-detail-example-title" className="m-0 text-lg font-semibold text-[var(--text)]">Example request</h2>
            </div>
            {kind === "embedding" && (
              <EmbeddingExampleCard providerId={id} customAlias={customNode?.prefix} />
            )}
            {kind === "tts" && <TtsExampleCard providerId={id} />}
            {kind === "stt" && !isCustom && <SttExampleCard providerId={id} />}
            {!isCustom && KIND_EXAMPLE_CONFIG[kind] && <GenericExampleCard providerId={id} kind={kind} />}
          </section>
        )}
      </div>

      {isCustom && (
        <AddCustomEmbeddingModal
          isOpen={showEditModal}
          node={customNode}
          onClose={() => setShowEditModal(false)}
          onSaved={(updated) => {
            setCustomNode(updated);
            setShowEditModal(false);
          }}
        />
      )}
    </div>
  );
}
