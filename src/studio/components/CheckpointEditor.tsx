import React, { useState } from "react";
import {
  TENSION_LEVELS, type ArcBridge, type Checkpoint, type CheckpointEffects, type PrimitiveValue, type RosterMember, type TalkControl, type TensionLevel,
} from "@engine/index";
import { useDraftStore } from "../draft";
import { addCheckpoint, clearStartCheckpoint, removeCheckpoint, setArcBridges, setStartCheckpoint, updateCheckpoint } from "../mutations";
import { setCheckpointMotive } from "../innerVoiceMutations";
import { declaredCardFields } from "@engine/cardFields";
import AgencyEditor from "./AgencyEditor";
import SnapshotEditor from "./SnapshotEditor";
import EffectsEditor from "./EffectsEditor";
import ScopePreview from "./ScopePreview";
import TalkControlEditor from "./TalkControlEditor";
import GuidanceEditor from "./GuidanceEditor";
import StretchEditor from "./StretchEditor";
import { stretchExits } from "../stretchDraft";
import OffersEditor from "./OffersEditor";
import DiscoveriesEditor from "./DiscoveriesEditor";
import { rosterMemberIsPlayer } from "../playerRole";
import { CHECKPOINT_SECTIONS, type CheckpointSection } from "../diagnosticTarget";
import "../mobile.css";
import { Button } from "@components/ui/Button";
import { IconButton } from "@components/ui/IconButton";

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="flex flex-col gap-1 text-sm">
    <span className="text-xs st-muted">{label}</span>
    {children}
  </label>
);

const Sec: React.FC<{ id: CheckpointSection; title: string; hint?: string; children: React.ReactNode }> = ({ id, title, hint, children }) => (
  <section data-so-section={id} id={`so-cp-${id}`} className="so-cp-section" aria-labelledby={`so-cp-${id}-title`}>
    <h4 id={`so-cp-${id}-title`} className="so-cp-section-title">{title}</h4>
    {hint && <p className="so-cp-section-hint">{hint}</p>}
    {children}
  </section>
);

const SectionIndex = ({ labelled }: { labelled: string }) => (
  <nav className="so-cp-index" aria-label={`Sections of ${labelled}`} data-so="checkpoint-sections">
    {CHECKPOINT_SECTIONS.map((section) => (
      <button key={section.id} type="button" className="so-cp-index-link" data-section={section.id}
        onClick={(event) => {
          const target = event.currentTarget.closest(".so-editor-detail")?.querySelector<HTMLElement>(`[data-so-section="${section.id}"]`);
          target?.scrollIntoView({ block: "start", behavior: "smooth" });
        }}>{section.label}</button>
    ))}
  </nav>
);

const optionalInt = (raw: string): number | undefined => {
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const optionalFloat = (raw: string): number | undefined => {
  const parsed = parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const ArcBridgesPanel: React.FC = () => {
  const draft = useDraftStore((state) => state.draft);
  const mutate = useDraftStore((state) => state.mutate);
  const bridges = draft.arc_bridges ?? [];
  const anchors = draft.checkpoints.filter((checkpoint) => checkpoint.type === "anchor");

  const update = (index: number, patch: Partial<ArcBridge>) => mutate((current) => setArcBridges(current, bridges.map((entry, entryIndex) => (entryIndex === index ? { ...entry, ...patch } : entry))));

  return (
    <div className="st-subpanel mt-3 flex flex-col gap-2 p-3">
      <div className="text-xs st-muted">Story arc bridges — when a resolved arc matches the keyword, add progress toward the anchor</div>
      {bridges.map((bridge, index) => (
        <div key={index} className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-[9rem] flex-1 flex-col gap-1 text-xs st-muted">
            <span>Arc keyword</span>
            <input
              className="text_pole st-input w-full min-w-0"
              aria-label={`Arc match ${index + 1}`}
              placeholder="e.g. missing brother"
              value={bridge.arcMatch}
              onChange={(event) => update(index, { arcMatch: event.target.value })}
            />
          </label>
          <label className="flex min-w-0 max-w-full flex-col gap-1 text-xs st-muted">
            <span>Toward anchor</span>
            <select
              className="text_pole st-input w-full max-w-full"
              aria-label={`Arc bridge anchor ${index + 1}`}
              value={bridge.anchor}
              onChange={(event) => update(index, { anchor: event.target.value })}
            >
              <option value="" disabled>anchor…</option>
              {anchors.map((anchor) => <option key={anchor.id} value={anchor.id}>{anchor.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs st-muted">
            <span>Progress</span>
            <input
              type="number"
              className="text_pole st-input w-24"
              aria-label={`Arc bridge amount ${index + 1}`}
              value={bridge.amount}
              onChange={(event) => update(index, { amount: optionalFloat(event.target.value) ?? 0 })}
            />
          </label>
          <IconButton icon="fa-xmark"
            label={`Remove arc bridge ${index + 1}`}
            onClick={() => mutate((current) => setArcBridges(current, bridges.filter((_, entryIndex) => entryIndex !== index)))} />
        </div>
      ))}
      <Button
        className="self-start"
        onClick={() => mutate((current) => setArcBridges(current, [...bridges, { arcMatch: "", anchor: anchors[0]?.id ?? "", amount: 1 }]))}
        disabled={anchors.length === 0}
      >+ Arc bridge</Button>
    </div>
  );
};

type Draft = ReturnType<typeof useDraftStore.getState>["draft"];
type Patch = (change: Partial<Checkpoint>) => void;

const CheckpointList = ({ checkpoints, selectedId, onAdd, onSelect }: { checkpoints: Checkpoint[]; selectedId: string | null; onAdd: () => void; onSelect: (id: string) => void }) => (
  <div className="flex w-full flex-col gap-2 sm:w-56">
    <Button variant="primary" onClick={onAdd}>+ Checkpoint</Button>
    <ul className="flex flex-col gap-1" aria-label="Checkpoints">
      {checkpoints.map((checkpoint) => (
        <li key={checkpoint.id}>
          <button
            type="button"
            aria-pressed={checkpoint.id === selectedId}
            className={`st-chip flex w-full items-center justify-between px-2 py-1 text-left text-sm ${checkpoint.id === selectedId ? "st-tab-active" : ""}`}
            onClick={() => onSelect(checkpoint.id)}
          >
            <span className="truncate">{checkpoint.name || checkpoint.id}</span>
            <span className="text-[10px] st-muted">{checkpoint.start ? "start · " : ""}{checkpoint.type}</span>
          </button>
        </li>
      ))}
    </ul>
  </div>
);

const CheckpointBasics = ({ selected, roster, patch, onStart }: { selected: Checkpoint; roster: RosterMember[]; patch: Patch; onStart: (checked: boolean) => void }) => (
  <>
    <Sec id="basics" title="Basics">
    <Field label="Name">
      <input className="text_pole st-input" value={selected.name} onChange={(event) => patch({ name: event.target.value })} />
    </Field>
    <Field label="Objective">
      <textarea className="text_pole st-input min-h-[3rem]" value={selected.objective} onChange={(event) => patch({ objective: event.target.value })} />
    </Field>
    </Sec>
    <Sec id="player" title="What the player sees" hint="Only these fields appear in the player recap. Leave them empty for a neutral “Current scene”. The objective stays author-only.">
      <Field label="Public scene name"><input className="text_pole st-input" value={selected.player_name ?? ""} onChange={(event) => patch({ player_name: event.target.value || undefined })} /></Field>
      <Field label="Public situation">
        <textarea className="text_pole st-input min-h-[3rem]" value={selected.player_text ?? ""}
          onChange={(event) => patch({ player_text: event.target.value || undefined })} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" aria-label="Illustrate this checkpoint" checked={selected.illustrate !== false}
          onChange={(event) => patch({ illustrate: event.target.checked ? undefined : false })} />
        Automatic pictures while here (when the story asks for illustrations)
      </label>
    </Sec>
    <Sec id="pacing" title="Pacing">
    <div className="grid grid-cols-2 gap-3">
      <Field label="Type">
        <select aria-label="Checkpoint type" className="text_pole st-input" value={selected.type} onChange={(event) => patch({ type: event.target.value as Checkpoint["type"] })}>
          <option value="anchor">anchor</option>
          <option value="intermediate">intermediate</option>
        </select>
      </Field>
      <label className="flex items-end gap-2 pb-1 text-sm">
        <input type="checkbox" checked={!!selected.start} onChange={(event) => onStart(event.target.checked)} />
        Start checkpoint
      </label>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Field label="Tension target">
        <select className="text_pole st-input" value={selected.tension_target ?? ""} onChange={(event) => patch({ tension_target: (event.target.value || undefined) as TensionLevel | undefined })}>
          <option value="">— none —</option>
          {TENSION_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
        </select>
      </Field>
      <Field label="Target turn length">
        <input type="number" className="text_pole st-input" value={selected.target_turn_length ?? ""} onChange={(event) => patch({ target_turn_length: optionalInt(event.target.value) })} />
      </Field>
      <Field label="Convergence threshold">
        <input type="number" className="text_pole st-input" value={selected.convergence_threshold ?? ""} onChange={(event) => patch({ convergence_threshold: optionalFloat(event.target.value) })} />
      </Field>
    </div>
    {selected.type === "anchor" || selected.stretch?.mode !== "open" ? <DwellFields key={selected.id} selected={selected} patch={patch} /> : null}
    <GuidanceEditor guidance={selected.guidance} roster={roster} onChange={(guidance) => patch({ guidance })} />
    </Sec>
  </>
);

const leadsFrom = (text: string): string[] | undefined => {
  const leads = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return leads.length ? leads : undefined;
};

const DwellFields = ({ selected, patch }: { selected: Checkpoint; patch: Patch }) => {
  const [leadText, setLeadText] = useState((selected.leads ?? []).join("\n"));
  return (
    <div className="flex flex-col gap-3" data-so="dwell-fields">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Minimum player turns">
          <input type="number" min={1} max={20} aria-label="Minimum player turns" className="text_pole st-input" value={selected.min_turns ?? ""}
            onChange={(event) => patch({ min_turns: optionalInt(event.target.value) })} />
        </Field>
        <Field label="Stuck after (player turns)">
          <input type="number" min={1} max={20} aria-label="Stuck after" placeholder="6" className="text_pole st-input" value={selected.stuck_after ?? ""}
            onChange={(event) => patch({ stuck_after: optionalInt(event.target.value) })} />
        </Field>
      </div>
      <Field label="Leads for a stuck player (one per line, up to 4)">
        <textarea aria-label="Leads" className="text_pole st-input min-h-[3rem]" value={leadText}
          onChange={(event) => { setLeadText(event.target.value); patch({ leads: leadsFrom(event.target.value) }); }} />
      </Field>
    </div>
  );
};

const MotivesEditor = ({ selected, draft }: { selected: Checkpoint; draft: Draft }) => {
  const mutate = useDraftStore((state) => state.mutate);
  if (!draft.roster.length) return <div className="text-xs st-muted">Add cast in the Roster tab to give each character a motive here.</div>;
  return (
    <div data-so="motives-editor" className="flex flex-col gap-2">
      {draft.roster.map((member) => (
        <label key={member.id} className="flex flex-col gap-1 text-xs">
          <span>{member.name || member.id}</span>
          <input
            className="text_pole st-input"
            aria-label={`Motive for ${member.name || member.id}`}
            maxLength={200}
            placeholder="optional — what they want in this beat"
            value={selected.motives?.[member.id] ?? ""}
            onChange={(event) => mutate((current) => setCheckpointMotive(current, selected.id, member.id, event.target.value))}
          />
        </label>
      ))}
    </div>
  );
};

const CheckpointBehaviour = ({ selected, draft, backgroundNames, patch }: { selected: Checkpoint; draft: Draft; backgroundNames: string[]; patch: Patch }) => (
  <>
    <Sec id="state" title="State on arrival" hint="Values the story sets when it reaches this checkpoint.">
      <SnapshotEditor
        snapshot={selected.state_snapshot ?? {}}
        qualities={draft.qualities}
        onChange={(next: Record<string, PrimitiveValue>) => patch({ state_snapshot: Object.keys(next).length ? next : undefined })}
      />
    </Sec>

    <Sec id="effects" title="Effects" hint="What changes when the story arrives here.">
      <EffectsEditor
        effects={selected.effects ?? {}}
        roster={draft.roster}
        castable={draft.roster.filter((member) => !rosterMemberIsPlayer(member, draft))}
        backgroundNames={backgroundNames}
        cardFields={declaredCardFields(draft.roster, draft.player, draft.qualities)}
        checkpointIds={draft.checkpoints.map((checkpoint) => checkpoint.id).filter((id) => id !== selected.id)}
        onChange={(next: CheckpointEffects) => patch({ effects: Object.keys(next).length ? next : undefined })}
      />
    </Sec>

    <Sec id="cast" title="Cast" hint="Who speaks here, and what each character wants in this beat (each is told only their own motive).">
      <TalkControlEditor
        control={selected.talk_control}
        roster={draft.roster}
        onChange={(next: TalkControl | undefined) => patch({ talk_control: next })}
        defaults={draft.talk_defaults}
        activeReplies={(selected.effects?.npc_replies ?? []).some((reply) => reply.trigger !== "onEnter" && reply.enabled !== false)}
      />
      <MotivesEditor selected={selected} draft={draft} />
    </Sec>

    <Sec id="stretch" title={selected.type === "anchor" ? "Open opening" : "Open stretch"}>
      <StretchEditor
        anchor={selected.type === "anchor"}
        stretch={selected.stretch}
        exits={stretchExits(selected.id, draft.transitions, draft.checkpoints)}
        hasPlayerText={Boolean(selected.player_text)}
        onChange={(next) => patch({ stretch: next })}
      />
    </Sec>

    <Sec id="offers" title="Offers">
      <OffersEditor checkpoint={selected} qualities={draft.qualities} />
    </Sec>

    <Sec id="discoveries" title="Discoveries" hint="Codex facts the player earns one at a time by effort (a question or an investigation), in this order.">
      <DiscoveriesEditor checkpoint={selected} codex={draft.codex} />
    </Sec>

    <Sec id="agency" title="Agency">
      <AgencyEditor
        policy={selected.agency}
        checkpoints={draft.checkpoints.filter((checkpoint) => checkpoint.id !== selected.id)}
        onChange={(next) => patch({ agency: next })}
      />
    </Sec>

    <Sec id="scope" title="Extraction scope preview">
      <ScopePreview checkpointId={selected.id} />
    </Sec>
  </>
);

const CheckpointDeleteRow = ({ confirming, touchingTransitions, onDelete }: { confirming: boolean; touchingTransitions: number; onDelete: () => void }) => (
<div className="flex items-center gap-2 border-t st-divider pt-3">
  <Button variant="danger" onClick={onDelete}>Delete checkpoint</Button>
  {confirming ? (
    <span className="text-xs st-text-error">{touchingTransitions > 0 ? `Also removes ${touchingTransitions} connected ` +
      `transition${touchingTransitions === 1 ? "" : "s"} — ` : ""}click Delete again to confirm.</span>
  ) : null}
</div>
);

const CheckpointEditor: React.FC<{ backgroundNames?: string[]; compact?: boolean }> = ({ backgroundNames = [], compact = false }) => {
  const draft = useDraftStore((state) => state.draft);
  const mutate = useDraftStore((state) => state.mutate);
  const checkpoints = draft.checkpoints;
  const selectedId = useDraftStore((state) => state.selectedCheckpointId);
  const setSelectedId = useDraftStore((state) => state.selectCheckpoint);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editing, setEditing] = useState(Boolean(selectedId));

  const selected = checkpoints.find((checkpoint) => checkpoint.id === selectedId) ?? null;
  const isStub = selected ? Boolean(draft.scaffolding?.[selected.id]) : false;

  const patch = (change: Partial<Checkpoint>) => {
    if (!selected) return;
    mutate((current) => updateCheckpoint(current, selected.id, change));
  };

  const handleAdd = () => {
    let createdId = "";
    mutate((current) => {
      const next = addCheckpoint(current);
      createdId = next.checkpoints[next.checkpoints.length - 1].id;
      return next;
    });
    if (createdId) { setSelectedId(createdId); setEditing(true); }
  };

  const touchingTransitions = selected ? draft.transitions.filter((transition) => transition.from === selected.id || transition.to === selected.id).length : 0;

  const handleDelete = () => {
    if (!selected) return;
    if (confirmDeleteId !== selected.id) {
      setConfirmDeleteId(selected.id);
      return;
    }
    const removedId = selected.id;
    setConfirmDeleteId(null);
    mutate((current) => removeCheckpoint(current, removedId));
    setSelectedId(checkpoints.find((checkpoint) => checkpoint.id !== removedId)?.id ?? null);
  };

  const setStart = (checked: boolean) => {
    if (!selected) return;
    mutate((current) => (checked ? setStartCheckpoint(current, selected.id) : clearStartCheckpoint(current, selected.id)));
  };

  return (
    <div className="so-editor-drilldown" data-editing={editing || compact}>
      <div className="flex flex-col gap-3 sm:flex-row">
        {!compact && <div className="so-editor-list"><CheckpointList checkpoints={checkpoints} selectedId={selectedId} onAdd={handleAdd}
          onSelect={(id) => { setConfirmDeleteId(null); setSelectedId(id); setEditing(true); }} /></div>}
        <div className="so-editor-detail flex-1 min-w-0">
          {!compact && <Button className="so-editor-back" onClick={() => setEditing(false)}>Back to checkpoints</Button>}
          {!selected ? (
            <div className="st-subpanel p-4 text-sm st-muted">Select or add a checkpoint.</div>
          ) : (
            <div className="st-subpanel flex flex-col gap-3 p-3" data-so-focus>
              <div className="so-cp-head">
                <div className="so-cp-head-title">
                  <span className="font-semibold">{selected.name || selected.id}</span>
                  <span className="text-xs st-muted">id {selected.id} · {selected.start ? "start · " : ""}{selected.type}</span>
                  {isStub ? <span className="st-pill px-2 py-0.5">stub</span> : null}
                </div>
                <SectionIndex labelled={selected.name || selected.id} />
              </div>
              <CheckpointBasics selected={selected} roster={draft.roster} patch={patch} onStart={setStart} />
              <CheckpointBehaviour selected={selected} draft={draft} backgroundNames={backgroundNames} patch={patch} />
              <CheckpointDeleteRow confirming={confirmDeleteId === selected.id} touchingTransitions={touchingTransitions} onDelete={handleDelete} />
            </div>
          )}
        </div>
      </div>
      <ArcBridgesPanel />
    </div>
  );
};

export default CheckpointEditor;
