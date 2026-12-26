"use client";

import Icon from "@/shared/components/Icon";
import { useState, useEffect, useId, useRef } from "react";
import Modal from "./Modal";
import Input from "./Input";
import Button from "./Button";
import ModelSelectModal from "./ModelSelectModal";

const VALID_NAME_REGEX = /^[a-zA-Z0-9_.\-]+$/;

function moveItem(list, from, to) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// Inline editable model item with drag handle, Move up/Move down buttons, and keyboard reorder.
function ModelItem({
  index,
  model,
  isFirst,
  isLast,
  isDragging,
  dropPosition,
  pickedUp,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDragEnd,
  onDrop,
  onReorderKeyDown,
  onRename,
  onMoveUp,
  onMoveDown,
  onRemove,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(model);
  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed && trimmed !== model) onRename(trimmed);
    else setDraft(model);
    setEditing(false);
  };
  const handleKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setDraft(model);
      setEditing(false);
    }
  };
  return (
    <div
      role="listitem"
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDragEnd={onDragEnd}
      onDrop={onDrop}
      className={`combo-member-row relative flex min-w-0 flex-wrap items-center gap-2 rounded-[var(--radius-control)] border bg-[var(--surface)] px-2 py-1.5 transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] motion-reduce:transition-none ${isDragging ? "border-[var(--accent)] opacity-60" : "border-[var(--border)]"}`}
    >
      {dropPosition === "before" ? <span data-testid="combo-form-drop-indicator" aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-[var(--accent)]" /> : null}
      {dropPosition === "after" ? <span data-testid="combo-form-drop-indicator" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-0.5 bg-[var(--accent)]" /> : null}
      <span className="combo-member-index inline-flex min-h-11 min-w-8 shrink-0 items-center justify-center font-mono text-micro tabular-nums text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span>
      <div className="combo-member-field min-w-0 flex-1">
        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={handleKeyDown}
            aria-label={`Model ID at position ${index + 1}`}
            className="min-h-11 w-full min-w-0 rounded-[var(--radius-compact)] border border-[var(--accent)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--text)] outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="Click to edit"
            className="flex min-h-11 w-full min-w-0 cursor-text items-center truncate rounded-[var(--radius-compact)] px-2 text-start font-mono text-xs text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            {model}
          </button>
        )}
      </div>
      <div className="combo-member-actions ms-auto flex flex-none flex-wrap items-center gap-2">
        <button
          type="button"
          onKeyDown={(e) => onReorderKeyDown(index, e)}
          aria-label="Drag to reorder"
          aria-pressed={pickedUp}
          title="Drag to reorder. Press Space or Enter, arrow keys move, Escape cancels."
          className={`inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-[var(--radius-control)] active:cursor-grabbing ${pickedUp ? "bg-[var(--accent-wash)] text-[var(--accent)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="9" cy="4" r="2" /><circle cx="15" cy="4" r="2" />
            <circle cx="9" cy="12" r="2" /><circle cx="15" cy="12" r="2" />
            <circle cx="9" cy="20" r="2" /><circle cx="15" cy="20" r="2" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label="Move up"
          title="Move up"
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] ${isFirst ? "cursor-not-allowed text-[var(--text-subtle)] opacity-50" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
        >
          <Icon name="arrow_upward" size={16} />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label="Move down"
          title="Move down"
          className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] ${isLast ? "cursor-not-allowed text-[var(--text-subtle)] opacity-50" : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"}`}
        >
          <Icon name="arrow_downward" size={16} />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove model"
          title="Remove"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--danger)] transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] hover:bg-[var(--danger-wash)] motion-reduce:transition-none"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

// Reusable Combo create/edit modal. forcePrefix auto-prepends to name.
export default function ComboFormModal({ isOpen, combo, onClose, onSave, activeProviders, kindFilter = null, forcePrefix = "", title }) {
  // Strip prefix when editing existing combo so user only edits suffix
  const initialName = combo?.name
    ? (forcePrefix && combo.name.startsWith(forcePrefix) ? combo.name.slice(forcePrefix.length) : combo.name)
    : "";
  const [name, setName] = useState(initialName);
  const [models, setModels] = useState(combo?.models || []);
  const [showModelSelect, setShowModelSelect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState("");
  const [modelAliases, setModelAliases] = useState({});
  const [announcement, setAnnouncement] = useState("");
  const [draggingIndex, setDraggingIndex] = useState(-1);
  const [dropSlot, setDropSlot] = useState(null);
  const [pickedIndex, setPickedIndex] = useState(-1);
  const dragSourceRef = useRef(-1);
  const nameFieldId = useId();

  useEffect(() => {
    if (!isOpen) return;
    fetch("/api/models/alias").then((r) => r.ok ? r.json() : null).then((d) => d && setModelAliases(d.aliases || {})).catch(() => {});
  }, [isOpen]);

  const validateName = (value) => {
    if (!value.trim()) { setNameError("Name is required"); return false; }
    const full = forcePrefix + value;
    if (!VALID_NAME_REGEX.test(full)) { setNameError("Only letters, numbers, -, _ and . allowed"); return false; }
    setNameError("");
    return true;
  };

  const handleNameChange = (e) => {
    let value = e.target.value;
    // If user types prefix manually, strip it (we always prepend)
    if (forcePrefix && value.startsWith(forcePrefix)) value = value.slice(forcePrefix.length);
    setName(value);
    if (value) validateName(value); else setNameError("");
  };

  const handleAddModel = (model) => {
    if (!models.includes(model.value)) setModels([...models, model.value]);
  };
  const handleDeselectModel = (model) => {
    setModels(models.filter((m) => m !== model.value));
  };
  const handleRemoveModel = (i) => setModels(models.filter((_, idx) => idx !== i));
  const handleMoveUp = (i) => {
    if (i === 0) return;
    const a = [...models]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setModels(a);
    setAnnouncement(`${models[i]} moved from position ${i + 1} to ${i}`);
  };
  const handleMoveDown = (i) => {
    if (i === models.length - 1) return;
    const a = [...models]; [a[i], a[i + 1]] = [a[i + 1], a[i]]; setModels(a);
    setAnnouncement(`${models[i]} moved from position ${i + 1} to ${i + 2}`);
  };

  const handleDragStart = (index, event) => {
    dragSourceRef.current = index;
    setDraggingIndex(index);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
  };
  const handleDragOver = (index, event) => {
    if (dragSourceRef.current < 0) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const rect = event.currentTarget.getBoundingClientRect();
    setDropSlot({ index, after: event.clientY >= rect.top + rect.height / 2 });
  };
  const handleDragLeave = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setDropSlot(null);
  };
  const handleDragEnd = () => {
    dragSourceRef.current = -1;
    setDraggingIndex(-1);
    setDropSlot(null);
  };
  const handleDrop = (index, event) => {
    event.preventDefault();
    const source = dragSourceRef.current;
    const rect = event.currentTarget.getBoundingClientRect();
    const slot = index + (event.clientY >= rect.top + rect.height / 2 ? 1 : 0);
    const target = slot - (source < slot ? 1 : 0);
    dragSourceRef.current = -1;
    setDraggingIndex(-1);
    setDropSlot(null);
    if (source < 0 || source >= models.length || source === target) return;
    setModels(moveItem(models, source, target));
    setAnnouncement(`${models[source]} moved from position ${source + 1} to ${target + 1}`);
  };
  const handleReorderKeyDown = (index, event) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      setPickedIndex((active) => (active === index ? -1 : index));
      return;
    }
    if (event.key === "Escape") {
      setPickedIndex(-1);
      return;
    }
    if (pickedIndex !== index) return;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (index > 0) {
        handleMoveUp(index);
        setPickedIndex(index - 1);
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (index < models.length - 1) {
        handleMoveDown(index);
        setPickedIndex(index + 1);
      }
    }
  };

  const handleSave = async () => {
    if (!validateName(name)) return;
    setSaving(true);
    await onSave({ name: forcePrefix + name.trim(), models });
    setSaving(false);
  };

  const isEdit = !!combo;

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} title={title || (isEdit ? "Edit Combo" : "Create Combo")}>
        <div className="flex flex-col gap-4">
          <div>
            {forcePrefix ? (
              <>
                <label htmlFor={nameFieldId} className="mb-1 block text-sm font-medium text-[var(--text)]">Combo Name</label>
                <div className="flex items-stretch overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)]">
                  <span className="inline-flex min-h-11 items-center border-e border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 font-mono text-sm text-[var(--text-muted)]">{forcePrefix}</span>
                  <input id={nameFieldId} value={name} onChange={handleNameChange} placeholder="my-combo"
                    aria-invalid={nameError ? "true" : undefined}
                    aria-describedby={`${nameFieldId}-help`}
                    className="min-h-11 min-w-0 flex-1 border-0 bg-transparent px-3 font-mono text-sm text-[var(--text)] placeholder:text-[var(--input-placeholder)] focus:outline-none" />
                </div>
                {nameError && <p role="alert" className="mt-1 text-xs text-[var(--danger)]">{nameError}</p>}
                <p id={`${nameFieldId}-help`} className="mt-1 text-xs text-[var(--text-muted)]">
                  Auto-prefixed with &quot;{forcePrefix}&quot;. Only letters, numbers, -, _ and . allowed
                </p>
              </>
            ) : (
              <>
                <Input label="Combo Name" value={name} onChange={handleNameChange} placeholder="my-combo" error={nameError} />
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Only letters, numbers, -, _ and . allowed
                </p>
              </>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-[var(--text)]">Models</label>
            {models.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-4 py-5 text-center">
                <Icon name="layers" size={20} className="text-[var(--text-muted)]" />
                <p className="text-xs text-[var(--text-muted)]">No models added yet</p>
              </div>
            ) : (
              <div role="list" aria-label="Combo members" className="combo-member-list flex max-h-[55vh] min-w-0 flex-col gap-2 overflow-y-auto p-1 sm:max-h-[350px]">
                <p className="sr-only">Press Space or Enter on a drag handle to pick up a model, use the arrow keys to move it, and press Escape to cancel.</p>
                {models.map((model, index) => (
                  <ModelItem
                    key={`${model}-${index}`}
                    index={index}
                    model={model}
                    isFirst={index === 0}
                    isLast={index === models.length - 1}
                    isDragging={draggingIndex === index}
                    dropPosition={dropSlot && dropSlot.index === index ? (dropSlot.after ? "after" : "before") : null}
                    pickedUp={pickedIndex === index}
                    onDragStart={(event) => handleDragStart(index, event)}
                    onDragOver={(event) => handleDragOver(index, event)}
                    onDragLeave={handleDragLeave}
                    onDragEnd={handleDragEnd}
                    onDrop={(event) => handleDrop(index, event)}
                    onReorderKeyDown={handleReorderKeyDown}
                    onRename={(v) => { const a = [...models]; a[index] = v; setModels(a); }}
                    onMoveUp={() => handleMoveUp(index)}
                    onMoveDown={() => handleMoveDown(index)}
                    onRemove={() => handleRemoveModel(index)}
                  />
                ))}
              </div>
            )}
            <span className="sr-only" aria-live="polite">{announcement}</span>
            <button
              type="button"
              onClick={() => setShowModelSelect(true)}
              className="mt-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] bg-[var(--surface)] text-sm font-medium text-[var(--accent)] transition-colors duration-[var(--duration-base)] ease-[var(--ease-standard)] hover:bg-[var(--accent-wash)] motion-reduce:transition-none"
            >
              <Icon name="add" size={17} />
              Add Model
            </button>
          </div>

          <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3 sm:flex-row sm:justify-end">
            <Button type="button" onClick={onClose} variant="secondary" size="sm" className="w-full sm:w-auto">Cancel</Button>
            <Button type="button" onClick={handleSave} size="sm" className="w-full sm:w-auto" disabled={!name.trim() || !!nameError || saving}>
              {saving ? "Saving..." : isEdit ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </Modal>

      {showModelSelect && (
        <ModelSelectModal isOpen={showModelSelect} onClose={() => setShowModelSelect(false)}
          onSelect={handleAddModel} onDeselect={handleDeselectModel}
          onSelectBatch={(items) => {
            const vals = items.map((m) => m?.value || m?.name || m).filter(Boolean);
            setModels((prev) => [...new Set([...prev, ...vals])]);
          }}
          onDeselectBatch={(items) => {
            const vals = new Set(items.map((m) => m?.value || m?.name || m).filter(Boolean));
            setModels((prev) => prev.filter((m) => !vals.has(m)));
          }}
          activeProviders={activeProviders} modelAliases={modelAliases}
          title="Add Model to Combo" kindFilter={kindFilter}
          addedModelValues={models} closeOnSelect={false} />
      )}
    </>
  );
}
