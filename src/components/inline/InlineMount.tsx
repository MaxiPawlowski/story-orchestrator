import { useSyncExternalStore } from "react";
import { Lazy } from "@components/Lazy";
import { inlinePresence } from "@runtime/presence";
import type { RuntimeSnapshot } from "@runtime/types";
import { lazyRetry } from "@utils/lazyRetry";
import { preloaded } from "@utils/preloaded";
import type { InChatActions, InChatHostPort } from "../inchat/InChatLayer";
import type { InlineActions } from "./InlineDetail";
import type { InlineHostPort } from "./InlineLayer";

const loadInlineLayer = () => import("./InlineLayer");
const loadInChatLayer = () => import("../inchat/InChatLayer");
const InlineLayer = lazyRetry(loadInlineLayer);
const InChatLayer = lazyRetry(loadInChatLayer);

export const inlineParts = preloaded(() => Promise.all([loadInlineLayer(), loadInChatLayer()]).then(([layer, inChat]) => ({ Layer: layer.default, InChat: inChat.default })));

export interface InlineMountProps {
  subscribe: (listener: () => void) => () => void;
  read: () => RuntimeSnapshot;
  hosts: InlineHostPort & InChatHostPort;
  actions: InlineActions;
  inChatActions: InChatActions;
}

export function InlineMount({ subscribe, read, hosts, actions, inChatActions }: InlineMountProps) {
  const snapshot = useSyncExternalStore(subscribe, read);
  const parts = useSyncExternalStore(inlineParts.subscribe, inlineParts.read);
  if (!snapshot.ready) return null;
  const Layer = parts?.Layer ?? InlineLayer;
  const InChat = parts?.InChat ?? InChatLayer;
  const presence = inlinePresence(snapshot.inline.level, snapshot.ui.authorView, snapshot.presence, snapshot.rolls);
  return (
    <Lazy quiet>
      <Layer view={snapshot.inline} hosts={hosts} actions={actions} presence={presence} />
      {snapshot.inChat && <InChat view={snapshot.inChat} hosts={hosts} actions={inChatActions} />}
    </Lazy>
  );
}

export default InlineMount;
