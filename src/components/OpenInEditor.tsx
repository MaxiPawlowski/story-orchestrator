import type { LoreEditorTarget, PreparedLoreEntry } from "@services/stHost/loreEditor";
import { workspaceNavigation } from "@runtime/workspaceNavigation";
import { log } from "@utils/log";
import type { WriteResult } from "@utils/writeResult";
import { ActionStatus, useActionStatus } from "./ActionStatus";
import { Button } from "@components/ui/Button";

export interface LoreOpener {
  prepare: (target: LoreEditorTarget) => Promise<WriteResult<PreparedLoreEntry>>;
  show: (prepared: PreparedLoreEntry) => Promise<WriteResult<PreparedLoreEntry>>;
}

const loadLoreEditor = async () => (await import("@services/STAPI")).loadLoreEditor();

const hostOpener: LoreOpener = {
  prepare: async (target) => (await loadLoreEditor()).prepareLoreEntry(target),
  show: async (prepared) => (await loadLoreEditor()).showLoreEntry(prepared),
};

export interface OpenInEditorProps {
  target: LoreEditorTarget;
  opener?: LoreOpener;
}

export function OpenInEditor({ target, opener = hostOpener }: OpenInEditorProps) {
  const status = useActionStatus();
  const named = target.comment ? `"${target.comment}" in ${target.lorebook}` : target.lorebook;
  const open = () => status.run(async () => {
    const prepared = await opener.prepare(target);
    if (!prepared.ok) return prepared.reason;
    workspaceNavigation.close();
    const shown = await opener.show({ book: prepared.book, uid: prepared.uid });
    if (!shown.ok) log.warn(`open in editor: ${shown.reason}`);
    return null;
  });
  return (
    <span data-so="open-in-editor-wrap">
      <Button variant="ghost" size="sm" data-so="open-in-editor" aria-label={`Open ${named} in the lorebook editor`} onClick={() => void open()}>
        Open in editor
      </Button>
      <ActionStatus text={status.text} />
    </span>
  );
}
