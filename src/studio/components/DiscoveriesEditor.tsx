import type { Checkpoint } from "@engine/index";
import type { StoryCodex } from "@engine/codexSchema";
import { CHECKPOINT_DISCOVERIES_MAX } from "@engine/validate/discoveries";
import { IconButton } from "@components/ui/IconButton";
import { useDraftStore } from "../draft";
import { setDiscoveries } from "../mutations";

export interface DiscoveriesEditorProps {
  checkpoint: Checkpoint;
  codex: StoryCodex | undefined;
}

const factOptions = (codex: StoryCodex | undefined) => (["people", "places"] as const).flatMap((page) => (codex?.[page] ?? [])
  .flatMap((entry) => entry.facts.map((fact) => ({ ref: `${page}:${entry.id}.${fact.id}`, label: `${entry.name ?? entry.id}: ${fact.text}` }))));

const move = (list: readonly string[], index: number, step: -1 | 1): string[] => {
  const next = [...list];
  [next[index], next[index + step]] = [next[index + step], next[index]];
  return next;
};

export function DiscoveriesEditor({ checkpoint, codex }: DiscoveriesEditorProps) {
  const mutate = useDraftStore((state) => state.mutate);
  const list = checkpoint.discoveries ?? [];
  const options = factOptions(codex);
  const labelOf = (ref: string) => options.find((option) => option.ref === ref)?.label ?? `${ref} (not in the codex)`;
  const write = (next: string[]) => mutate((current) => setDiscoveries(current, checkpoint.id, next));
  if (!options.length) return <div data-so="discoveries-editor" className="text-xs st-muted">Add codex facts (Codex page) to hand them out here one at a time.</div>;
  const free = options.filter((option) => !list.includes(option.ref));
  return (
    <div data-so="discoveries-editor" className="flex flex-col gap-2">
      <ol className="flex flex-col gap-1">
        {list.map((ref, index) => (
          <li key={ref} data-so="discovery-row" data-ref={ref} className="flex items-center gap-2 text-xs">
            <span className="flex-1">{index + 1}. {labelOf(ref)}</span>
            <IconButton icon="fa-arrow-up" size="sm" label={`Move discovery ${index + 1} up`} disabled={index === 0} onClick={() => write(move(list, index, -1))} />
            <IconButton icon="fa-arrow-down" size="sm" label={`Move discovery ${index + 1} down`} disabled={index === list.length - 1} onClick={() => write(move(list, index, 1))} />
            <IconButton icon="fa-trash" size="sm" variant="danger" label={`Remove discovery ${index + 1}`} onClick={() => write(list.filter((entry) => entry !== ref))} />
          </li>
        ))}
      </ol>
      {list.length < CHECKPOINT_DISCOVERIES_MAX && free.length > 0 && (
        <label className="flex flex-col gap-1 text-xs">
          <span>Add a fact to find next</span>
          <select aria-label="Add a discovery" className="text_pole st-input" value="" onChange={(event) => { if (event.target.value) write([...list, event.target.value]); }}>
            <option value="">Pick a codex fact</option>
            {free.map((option) => <option key={option.ref} value={option.ref}>{option.label}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

export default DiscoveriesEditor;
