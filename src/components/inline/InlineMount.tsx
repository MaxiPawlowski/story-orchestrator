import { useSyncExternalStore } from "react";
import { Lazy } from "@components/Lazy";
import { inlinePresence } from "@runtime/presence";
import type { RuntimeSnapshot } from "@runtime/types";
import InChatLayer, { type InChatActions, type InChatHostPort } from "../inchat/InChatLayer";
import type { InlineActions } from "./InlineDetail";
import InlineLayer, { type InlineHostPort } from "./InlineLayer";

export interface InlineMountProps {
  subscribe: (listener: () => void) => () => void;
  read: () => RuntimeSnapshot;
  hosts: InlineHostPort & InChatHostPort;
  actions: InlineActions;
  inChatActions: InChatActions;
}

export function InlineMount({ subscribe, read, hosts, actions, inChatActions }: InlineMountProps) {
  const snapshot = useSyncExternalStore(subscribe, read);
  if (!snapshot.ready) return null;
  const presence = inlinePresence(snapshot.inline.level, snapshot.ui.authorView, snapshot.presence, snapshot.rolls);
  return (
    <Lazy quiet>
      <InlineLayer view={snapshot.inline} hosts={hosts} actions={actions} presence={presence} />
      {snapshot.inChat && <InChatLayer view={snapshot.inChat} hosts={hosts} actions={inChatActions} />}
    </Lazy>
  );
}

export default InlineMount;
