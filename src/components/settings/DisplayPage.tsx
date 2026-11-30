import { useState } from "react";
import type { RuntimeManager } from "@runtime/index";
import { devicePreferences } from "@runtime/featureSettingsHost";
import type { RuntimeSnapshot } from "@runtime/types";
import { Section } from "@components/ui/Section";
import { CheckRow } from "./Field";
import { InlineControls } from "./InlineControls";
import { PresenceControls } from "./PresenceControls";
import { DeviceChip, useDeviceSetting, type DeviceStore } from "./DeviceSetting";
import { StatusText } from "@components/ui/StatusText";
import { getGlobalSettings, setGlobalSettings } from "@runtime/settingsStore";
import { BackdropControls } from "./BackdropControls";
import { CHAT_ELEMENTS, defaultChatElements, type ChatElement } from "@runtime/displayToggles";

const IN_CHAT_IDS: Record<ChatElement, string> = {
  dividers: "so-in-chat-dividers", because: "so-in-chat-because", chips: "so-in-chat-chips", questAccept: "so-in-chat-quest-accept",
  discovery: "so-in-chat-discovery", gateMeter: "so-in-chat-gate-meter",
};

export interface DisplayPageProps {
  snapshot: RuntimeSnapshot;
  manager: RuntimeManager;
  deviceStore?: DeviceStore;
}

export const DisplayPage = ({ snapshot, manager, deviceStore: injected }: DisplayPageProps) => {
  const [deviceStore] = useState(() => injected ?? devicePreferences());
  const notify = () => manager.notify();
  const hud = useDeviceSetting<boolean>("display.hudEnabled", snapshot.ui.hudEnabled, (on) => manager.setUiSettings({ hudEnabled: on }), notify, deviceStore);
  const yourMove = useDeviceSetting<boolean>("display.yourMove", snapshot.ui.yourMove !== false, (on) => manager.setUiSettings({ yourMove: on }), notify, deviceStore);
  const thoughts = useDeviceSetting<boolean>("display.compactThoughts", snapshot.ui.compactThoughts !== false, (on) => manager.setUiSettings({ compactThoughts: on }), notify, deviceStore);
  const error = hud.error ?? yourMove.error ?? thoughts.error;
  const [regenerate, setRegenerate] = useState(() => getGlobalSettings().display.regenerateOwnRows);
  const [strayScript, setStrayScript] = useState(() => getGlobalSettings().display.strayScriptRepair);
  return <div className="so-settings-page" id="so-display-header">
    <header className="so-page-head"><h2>Display</h2>
      <p className="so-section-desc">What shows in the chat. Affects every chat; a row marked This device uses its own value in this browser only.</p></header>
    <Section title="Under the replies" level={3}>
      <InlineControls snapshot={snapshot} manager={manager} deviceStore={deviceStore} />
      <CheckRow id="so-announce-transitions" setting="display.announceTransitions" checked={snapshot.ui.announceTransitions}
        onChange={(on) => manager.setUiSettings({ announceTransitions: on })} />
      <CheckRow id="so-regenerate-own-rows" setting="display.regenerateOwnRows" checked={regenerate}
        onChange={(on) => { setGlobalSettings({ display: { regenerateOwnRows: on } }); setRegenerate(getGlobalSettings().display.regenerateOwnRows); notify(); }} />
    </Section>
    <Section title="Between and around the replies" level={3}>
      {CHAT_ELEMENTS.map((element) => {
        const inChat = snapshot.ui.inChat ?? defaultChatElements();
        return <CheckRow key={element} id={IN_CHAT_IDS[element]} setting={`display.inChat.${element}`} checked={inChat[element]}
          onChange={(on) => manager.setUiSettings({ inChat: { ...inChat, [element]: on } })} />;
      })}
    </Section>
    <Section title="In the replies" level={3}>
      <CheckRow id="so-compact-thoughts" setting="display.compactThoughts" checked={snapshot.ui.compactThoughts !== false} scope={thoughts.overridden ? "device" : undefined}
        extra={<DeviceChip setting={thoughts} label="Thinking pill" />} onChange={thoughts.write} />
      <CheckRow id="so-stray-script-repair" setting="display.strayScriptRepair" checked={strayScript}
        onChange={(on) => { setGlobalSettings({ display: { strayScriptRepair: on } }); setStrayScript(getGlobalSettings().display.strayScriptRepair); notify(); }} />
    </Section>
    <Section title="Behind the chat" level={3}>
      <BackdropControls deviceStore={deviceStore} notify={notify} />
    </Section>
    <Section title="Above the chat input" level={3}>
      <CheckRow id="so-hud-enabled" setting="display.hudEnabled" checked={snapshot.ui.hudEnabled} scope={hud.overridden ? "device" : undefined}
        extra={<DeviceChip setting={hud} label="Story status" />} onChange={hud.write} />
      <CheckRow id="so-your-move-enabled" setting="display.yourMove" checked={snapshot.ui.yourMove !== false} scope={yourMove.overridden ? "device" : undefined}
        extra={<DeviceChip setting={yourMove} label="Your move" />} onChange={yourMove.write} />
    </Section>
    <Section title="When a story starts" level={3}>
      <CheckRow id="so-briefing-enabled" setting="display.briefing" checked={snapshot.ui.briefing !== false} onChange={(on) => manager.setUiSettings({ briefing: on })} />
      <CheckRow id="so-briefing-draft" setting="display.briefingDraft" checked={snapshot.ui.briefingDraft !== false} onChange={(on) => manager.setUiSettings({ briefingDraft: on })} />
      <CheckRow id="so-player-setup-enabled" setting="display.playerSetup" checked={snapshot.ui.playerSetup !== false} onChange={(on) => manager.setUiSettings({ playerSetup: on })} />
    </Section>
    <Section title="Panels and badges" level={3}>
      <PresenceControls snapshot={snapshot} onChange={(presence) => manager.setUiSettings({ presence })} />
    </Section>
    {error && <StatusText tone="warn" role="alert">{error}</StatusText>}
  </div>;
};

export default DisplayPage;
