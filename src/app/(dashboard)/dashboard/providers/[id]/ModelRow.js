import PropTypes from "prop-types";
import { CapacityBadges } from "@/shared/components";
import Icon from "@/shared/components/Icon";

export default function ModelRow({ model, fullModel, alias, copied, onCopy, testStatus, isCustom, isFree, onDeleteAlias, onTest, isTesting, onDisable, caps, thinkingSuffix }) {
  const displayModel = thinkingSuffix ? `${fullModel}(${thinkingSuffix})` : fullModel;
  const iconTone = testStatus === "ok"
    ? "text-[var(--success)]"
    : testStatus === "error"
    ? "text-[var(--danger)]"
    : "text-[var(--text-muted)]";

  return (
    <div
      data-test={testStatus || undefined}
      className="provider-model-row group w-full min-w-0 max-w-full px-3 py-2 sm:w-auto"
    >
      <div className="flex min-w-0 items-start gap-2 sm:items-center">
        <Icon
          name={testStatus === "ok" ? "check_circle" : testStatus === "error" ? "cancel" : "smart_toy"}
          size={16}
          className={`mt-0.5 shrink-0 sm:mt-0 ${iconTone}`}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <code className="w-fit max-w-full break-all rounded-[var(--radius-compact)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-xs text-[var(--text)] sm:max-w-[360px] sm:truncate">{displayModel}</code>
          <span className="flex min-w-0 items-center gap-1 pl-1 text-micro">
            {model.name && <span className="break-all text-micro italic text-[var(--text-muted)] sm:truncate">{model.name}</span>}
            <CapacityBadges caps={caps} colorOverride="text-[var(--text-muted)]" size={12} />
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          {onTest && (
            <div className="group/btn relative shrink-0">
              <button
                onClick={onTest}
                disabled={isTesting}
                aria-label={`Test ${displayModel}`}
                className={`-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] transition-opacity hover:bg-[var(--surface-muted)] hover:text-[var(--accent)] ${isTesting ? "opacity-100" : "opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"}`}
              >
                <Icon name={isTesting ? "progress_activity" : "science"} size={14} className={isTesting ? "animate-spin" : ""} />
              </button>
              <span className="pointer-events-none absolute left-1/2 top-5 mt-1 -translate-x-1/2 whitespace-nowrap text-micro text-[var(--text-muted)] opacity-0 transition-opacity group-hover/btn:opacity-100">
                {isTesting ? "Testing..." : "Test"}
              </span>
            </div>
          )}
          <div className="group/btn relative shrink-0">
            <button
              onClick={() => onCopy(displayModel, `model-${model.id}`)}
              aria-label={`Copy ${displayModel}`}
              className="-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--accent)]"
            >
              <Icon name={copied === `model-${model.id}` ? "check" : "content_copy"} size={14} />
            </button>
            <span className="pointer-events-none absolute left-1/2 top-5 mt-1 -translate-x-1/2 whitespace-nowrap text-micro text-[var(--text-muted)] opacity-0 transition-opacity group-hover/btn:opacity-100">
              {copied === `model-${model.id}` ? "Copied!" : "Copy"}
            </span>
          </div>
          {isCustom ? (
            <button
              onClick={onDeleteAlias}
              aria-label={`Remove ${displayModel}`}
              className="-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-[var(--danger-pill-bg)] hover:text-[var(--danger)] sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
              title="Remove custom model"
            >
              <Icon name="close" size={14} />
            </button>
          ) : onDisable ? (
            <button
              onClick={onDisable}
              aria-label={`Disable ${displayModel}`}
              className="-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-compact)] text-[var(--text-muted)] opacity-100 transition-opacity hover:bg-[var(--danger-pill-bg)] hover:text-[var(--danger)] sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
              title="Disable this model"
            >
              <Icon name="close" size={14} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

ModelRow.propTypes = {
  model: PropTypes.shape({
    id: PropTypes.string.isRequired,
  }).isRequired,
  fullModel: PropTypes.string.isRequired,
  alias: PropTypes.string,
  copied: PropTypes.string,
  onCopy: PropTypes.func.isRequired,
  testStatus: PropTypes.oneOf(["ok", "error"]),
  isCustom: PropTypes.bool,
  isFree: PropTypes.bool,
  onDeleteAlias: PropTypes.func,
  onTest: PropTypes.func,
  isTesting: PropTypes.bool,
  onDisable: PropTypes.func,
  caps: PropTypes.object,
  thinkingSuffix: PropTypes.string,
};
