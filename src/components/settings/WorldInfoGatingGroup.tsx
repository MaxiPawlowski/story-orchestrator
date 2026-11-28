import type { WiGatingStatus } from "@runtime/worldInfoMode";
import { settingCopy } from "@features/settingsCopy";
import { SettingRow } from "@components/ui/SettingRow";
import { Select } from "@components/ui/Field";
import { Button } from "@components/ui/Button";
import { StatusText } from "@components/ui/StatusText";
import { Callout } from "@components/ui/Callout";
import { OpenInEditor } from "@components/OpenInEditor";

export interface WorldInfoGatingGroupProps {
  status: WiGatingStatus | null;
  /** Entry names are checkpoint names, so they are spoilers: counts only unless the author view is on. */
  authorView: boolean;
  onChoose: (mode: "file" | "scan") => void;
  onRenormalize: () => void;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

type GatedEntry = { lorebook: string; comment: string };

const entryCount = (entries: GatedEntry[]) => plural(entries.length, "entry", "entries");

const NamedEntries = ({ entries }: { entries: GatedEntry[] }) => (
  <>
    {entries.map((entry, index) => (
      <span key={`${entry.lorebook}|${entry.comment}`} data-so="wi-entry">
        {index ? "; " : ""}{entry.lorebook}: {entry.comment} <OpenInEditor target={{ lorebook: entry.lorebook, comment: entry.comment }} />
      </span>
    ))}
  </>
);

const WiGatingAuthorDetail = ({ status, unavailable }: { status: WiGatingStatus | null; unavailable: { detail?: string } | null }) => {
  const named = (entries: GatedEntry[]) => <NamedEntries entries={entries} />;
  return (
    <div data-so="wi-author-detail" className="flex flex-col gap-1 text-xs opacity-80">
      {unavailable?.detail && <span data-so="wi-unavailable-detail">{unavailable.detail}</span>}
      {status?.drift.length ? <span data-so="wi-drift-entries">Switched on outside the story: {named(status.drift)}</span> : null}
      {status?.missingKey.length ? <span data-so="wi-missing-key-entries">Cannot be switched off per chat: {named(status.missingKey)}</span> : null}
    </div>
  );
};

// C. Install-wide. Choosing per chat opens the confirm that normalises the story lorebooks
// (nothing changes before it); choosing file writes asks nothing. Drift is the Repair row's target, and the
// re-normalise button is its one action.
export function WorldInfoGatingGroup({ status, authorView, onChoose, onRenormalize }: WorldInfoGatingGroupProps) {
  const mode = status?.mode ?? "scan";
  const busy = status?.busy ?? false;
  const unavailable = mode === "scan" && status?.capability && status.capability.state !== "present" ? status.capability : null;
  const fixable = [...(status?.drift ?? []), ...(status?.missingKey ?? [])];
  return (
    <div id="so-wi-gating" data-so="wi-gating" className="flex flex-col gap-1 text-sm">
      <SettingRow label={settingCopy("worldInfo.gatingMode").label} htmlFor="so-wi-gating-mode" description={mode === "scan"
        ? "Story lorebook entries rest off in their files; each chat sees its own story's entries switched on."
        : "Story Orchestrator switches story lorebook entries on and off in their files as a chat moves."}
        control={(describedBy) => <Select id="so-wi-gating-mode" size="md" value={mode} disabled={busy} aria-describedby={describedBy}
          onChange={(event) => onChoose(event.target.value === "scan" ? "scan" : "file")}>
          <option value="file">Change the lorebook files</option>
          <option value="scan">Per chat</option>
        </Select>} />
      {mode === "scan" && status && (
        <div data-so="wi-ledger" className="text-xs opacity-70">
          {status.active ? "Active" : busy ? "Preparing" : "Not active"} · {plural(status.ledger.entries, "entry rests", "entries rest")} off in {plural(status.ledger.books, "lorebook", "lorebooks")}
          {status.missing.length ? ` · ${plural(status.missing.length, "entry", "entries")} no longer in its lorebook` : ""}
          {status.unreadable.length ? ` · could not read ${status.unreadable.join(", ")}` : ""}
        </div>
      )}
      {unavailable && (
        <StatusText as="div" tone="warn" data-so="wi-unavailable">Per-chat gating is unavailable on this SillyTavern; lorebooks are gated by file writes.</StatusText>
      )}
      {mode === "scan" && fixable.length > 0 && (
        <Callout data-so="wi-drift" tone="warn" size="sm"
          actions={<Button id="so-wi-renormalize" type="button" disabled={busy} onClick={onRenormalize}>Switch {fixable.length === 1 ? "it" : "them"} off again</Button>}>
          {status?.drift.length ? <p>Switched on outside the story, so chats without it see {status.drift.length === 1 ? "it" : "them"}: {entryCount(status.drift)}</p> : null}
          {status?.missingKey.length ? <p>Cannot be switched off per chat: {entryCount(status.missingKey)}</p> : null}
        </Callout>
      )}
      {authorView && (unavailable || fixable.length > 0) && <WiGatingAuthorDetail status={status} unavailable={unavailable} />}
    </div>
  );
}

export default WorldInfoGatingGroup;
