"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { Button, Icon, Input, Select, cn } from "@/shared/components";

function MemberRow({
  id,
  index,
  total,
  member,
  modelGroups,
  disabled,
  onMove,
  onRemove,
  onReplace,
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const group = modelGroups.find((candidate) =>
    candidate.models.some((model) => model.value === member)
  );
  const providerValue = group ? group.alias : "__unlisted__";

  const handleProviderChange = (nextAlias) => {
    if (nextAlias === "__unlisted__") return;
    const nextGroup = modelGroups.find((candidate) => candidate.alias === nextAlias);
    if (!nextGroup || nextGroup.models.length === 0) return;
    const currentModelId = member.includes("/") ? member.slice(member.indexOf("/") + 1) : member;
    const sameModel = nextGroup.models.find((model) => model.id === currentModelId);
    onReplace(index, sameModel ? sameModel.value : nextGroup.models[0].value);
  };

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex min-w-0 flex-col gap-2 border-b border-[var(--border-subtle)] py-3 last:border-b-0",
        isDragging && "relative z-[1] rounded-[var(--radius-control)] bg-[var(--surface-raised)] px-2 shadow-[var(--shadow-menu)]"
      )}
    >
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:w-auto sm:flex-1 sm:grid-cols-2">
          <Select
            label="Provider"
            value={providerValue}
            onChange={(event) => handleProviderChange(event.target.value)}
            disabled={disabled}
          >
            {!group ? <option value="__unlisted__">Unlisted model</option> : null}
            {modelGroups.map((candidate) => (
              <option key={candidate.alias} value={candidate.alias}>
                {candidate.name || candidate.alias}
              </option>
            ))}
          </Select>
          {group ? (
            <Select
              label="Model"
              value={member}
              onChange={(event) => onReplace(index, event.target.value)}
              disabled={disabled}
            >
              {!group.models.some((model) => model.value === member) ? (
                <option value={member}>{member}</option>
              ) : null}
              {group.models.map((model) => (
                <option key={model.value} value={model.value}>
                  {model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id || model.value}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              label="Model id"
              value={member}
              onChange={(event) => onReplace(index, event.target.value)}
              disabled={disabled}
            />
          )}
        </div>

        <div
          data-member-actions
          className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto"
        >
          <button
            type="button"
            {...attributes}
            {...listeners}
            disabled={disabled}
            aria-label={`Reorder ${member}. Press Space to pick up, arrow keys to move, Space to drop, Escape to cancel.`}
            title="Drag to reorder, or press Space to reorder with the keyboard"
            className="hit-target inline-flex size-11 shrink-0 touch-none items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="drag_indicator" />
          </button>
          <button
            type="button"
            onClick={() => onMove(index, -1)}
            disabled={disabled || index === 0}
            aria-label={`Move ${member} up`}
            title="Move up"
            className="hit-target inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="arrow_upward" />
          </button>
          <button
            type="button"
            onClick={() => onMove(index, 1)}
            disabled={disabled || index === total - 1}
            aria-label={`Move ${member} down`}
            title="Move down"
            className="hit-target inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Icon name="arrow_downward" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(index)}
            disabled={disabled}
            aria-label={`Remove ${member}`}
            title="Remove member"
            className="hit-target inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--danger)] hover:bg-[var(--danger-wash)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="delete" />
          </button>
        </div>
      </div>
    </li>
  );
}

/**
 * Reorderable combo member list. Drag (dnd-kit) is an enhancement only:
 * always-visible Move up / Move down / Remove buttons exist, and the drag
 * handle itself supports Space/Enter pick up and drop, arrow keys to move,
 * Escape to cancel through dnd-kit's KeyboardSensor. DESIGN.md 7.5.
 */
export default function ComboMemberList({ members, onChange, modelGroups, disabled = false }) {
  const [announcement, setAnnouncement] = useState("");
  const [addProvider, setAddProvider] = useState(modelGroups[0]?.alias || "");
  const [addModel, setAddModel] = useState(modelGroups[0]?.models?.[0]?.value || "");
  const [addError, setAddError] = useState("");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const ids = useMemo(() => members.map((member, index) => `${index}:${member}`), [members]);

  const activeGroup = modelGroups.find((group) => group.alias === addProvider) || modelGroups[0] || null;
  const effectiveProvider = activeGroup?.alias || "";
  const effectiveModel = activeGroup?.models.some((model) => model.value === addModel)
    ? addModel
    : activeGroup?.models?.[0]?.value || "";

  const announce = (nextMembers, movedIndex, label) => {
    setAnnouncement(`Moved ${label} to position ${movedIndex + 1} of ${nextMembers.length}`);
  };

  const replaceMember = (index, value) => {
    const next = members.map((current, currentIndex) => (currentIndex === index ? value : current));
    onChange(next);
  };

  const moveMember = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= members.length) return;
    const next = [...members];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
    announce(next, target, members[index]);
  };

  const removeMember = (index) => {
    const label = members[index];
    const next = members.filter((_, currentIndex) => currentIndex !== index);
    onChange(next);
    setAnnouncement(`Removed ${label}. ${next.length} member${next.length === 1 ? "" : "s"} remain.`);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(members, oldIndex, newIndex);
    onChange(next);
    announce(next, newIndex, members[oldIndex]);
  };

  const handleAdd = () => {
    if (!effectiveModel) {
      setAddError("Select a model first.");
      return;
    }
    if (members.includes(effectiveModel)) {
      setAddError("That model is already a member.");
      return;
    }
    setAddError("");
    const next = [...members, effectiveModel];
    onChange(next);
    setAnnouncement(`Added ${effectiveModel} at position ${next.length}`);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p aria-live="polite" className="sr-only">{announcement}</p>

      {members.length === 0 ? (
        <p className="m-0 rounded-[var(--radius-control)] border border-dashed border-[var(--border-strong)] px-3 py-4 text-sm text-[var(--text-muted)]">
          No members yet. Add at least one model to route requests through this combo.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setAnnouncement("Reorder cancelled. Member order is unchanged.")}
          screenReaderInstructions={{
            draggable:
              "To pick up a row, press Space or Enter. While dragging, use the arrow keys to move. Press Space or Enter again to drop, or press Escape to cancel.",
          }}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="m-0 flex list-none flex-col p-0">
              {members.map((member, index) => (
                <MemberRow
                  key={ids[index]}
                  id={ids[index]}
                  index={index}
                  total={members.length}
                  member={member}
                  modelGroups={modelGroups}
                  disabled={disabled}
                  onMove={moveMember}
                  onRemove={removeMember}
                  onReplace={replaceMember}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <p className="m-0 text-xs leading-5 text-[var(--text-muted)]">
        Drag the handle to reorder, or focus it and press Space to pick up, arrow keys to move, Space
        to drop, and Escape to cancel. The Move up and Move down buttons work too.
      </p>

      {modelGroups.length === 0 ? (
        <p className="m-0 text-sm leading-5 text-[var(--text-muted)]">
          No active provider models are available for new members.{" "}
          <Link href="/dashboard/providers" className="font-medium text-[var(--accent)] underline hover:text-[var(--accent-hover)]">
            Connect a provider
          </Link>{" "}
          to add more models.
        </p>
      ) : (
        <div className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)] p-3">
          <p className="m-0 text-xs font-medium text-[var(--text-muted)]">Add member</p>
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                label="Provider"
                value={effectiveProvider}
                onChange={(event) => {
                  const nextGroup = modelGroups.find((group) => group.alias === event.target.value);
                  setAddProvider(event.target.value);
                  setAddModel(nextGroup?.models?.[0]?.value || "");
                  setAddError("");
                }}
                disabled={disabled}
              >
                {modelGroups.map((group) => (
                  <option key={group.alias} value={group.alias}>
                    {group.name || group.alias}
                  </option>
                ))}
              </Select>
              <Select
                label="Model"
                value={effectiveModel}
                onChange={(event) => {
                  setAddModel(event.target.value);
                  setAddError("");
                }}
                disabled={disabled}
              >
                {activeGroup?.models.map((model) => (
                  <option key={model.value} value={model.value}>
                    {model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id || model.value}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              variant="secondary"
              icon="add"
              onClick={handleAdd}
              disabled={disabled}
              className="w-full sm:w-auto"
            >
              Add member
            </Button>
          </div>
          {addError ? (
            <p role="alert" className="m-0 text-xs text-[var(--danger)]">{addError}</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
