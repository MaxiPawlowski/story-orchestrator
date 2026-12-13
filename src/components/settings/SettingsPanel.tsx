import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { ChatPanel } from "@runtime/chatPanels";
import { wardenJudged } from "@runtime/surfaceShown";
import { Lazy } from "@components/Lazy";
import { lazyRetry } from "@utils/lazyRetry";
import { capabilityReport, hostFacts, judgeStatus, stImageSource, writeJudgeSecret, type CapabilityReport, type HostFacts } from "@services/STAPI";
import type { JudgeSelfTestReport } from "@judge/selfTest";
import { getGlobalSettings, setGlobalSettings, setJudgeSettings } from "@runtime/settingsStore";
import type { RuntimeManager } from "@runtime/index";
import type { RuntimeSnapshot } from "@runtime/types";
import { gettingStartedSteps, imagesStepDone, installFindings, viewerRepairStep, type OneClickFix } from "@runtime/repair";
import { guideUrl } from "@features/guideLinks";
import type { FeatureWhere } from "@features/registry";
import { requestGuide } from "@guide/request";
import { requestTour } from "@guide/tour/request";
import { GUIDE_COPY, HELP_COPY } from "@features/helpCopy";
import { workspaceNavigation, type WorkspacePage } from "@runtime/workspaceNavigation";
import { FEATURE_CONTROLS } from "@runtime/featureControls";
import type { StoryFeatureId } from "@engine/featurePolicy";
import type { ContinueRow } from "@runtime/playsIndex";
import type { MakeGroupOutcome } from "@runtime/makeGroup";
import { wiGating } from "@runtime/worldInfoScanHost";
import { keepGlobalStoryLore, releaseGlobalStoryLore } from "@runtime/storyLoreHost";
import { chapterSettings } from "@runtime/chapters";
import { Section } from "@components/ui/Section";
import { SettingRow } from "@components/ui/SettingRow";
import { Button } from "@components/ui/Button";
import type { WorkspaceNavigate } from "@components/workspace/WorkspaceShell";
import type { CapabilitiesGroupProps } from "./CapabilitiesGroup";
import EntryPoints from "./EntryPoints";
import type { JudgeSettingsGroupProps, JudgeSettingsPatch } from "./JudgeSettingsGroup";
import { CheckRow } from "./Field";
import type { SettingCopyKey } from "@features/settingsCopy";
import StoryLoreGlobal from "./StoryLoreGlobal";
import WorldInfoGatingGroup from "./WorldInfoGatingGroup";
import { log } from "@utils/log";

const ImagesPage = lazyRetry(() => import("./ImagesPage"));
const DisplayPage = lazyRetry(() => import("./DisplayPage"));
const JudgeSettingsGroup = lazyRetry(() => import("./JudgeSettingsGroup"));
const MemoryModelGroup = lazyRetry(() => import("./MemoryModelGroup").then((module) => ({ default: module.MemoryModelGroup })));
const ChapterBudgetField = lazyRetry(() => import("./ChapterRecordControls").then((module) => ({ default: module.ChapterBudgetField })));
const CapabilitiesGroup = lazyRetry(() => import("./CapabilitiesGroup"));
const GettingStarted = lazyRetry(() => import("./GettingStarted"));
const StoryImport = lazyRetry(() => import("./StoryGroup").then((module) => ({ default: module.StoryImport })));

export interface SettingsHost {
  memoryModelLimit: (profileId: string | null) => CapabilitiesGroupProps["memoryModel"];
  recheckMemoryModel: () => void;
  openWizard: () => void;
  openStudio: () => void;
  openWizardForRequirements: () => void;
  revealSetting: (id: string) => void;
  repairCast?: (action: OneClickFix) => Promise<string | null> | void;
  openGroup?: () => void;
  openStory: () => void;
  openAuthorView?: () => void;
  setAuthorView?: (on: boolean) => void;
  showFeature: (where: FeatureWhere) => void;
  makeGroup?: (storyId: string) => Promise<MakeGroupOutcome>;
  fixGroupWithWizard?: (storyId: string, missing: string[]) => void;
  openPlay?: (row: ContinueRow) => void;
  openPanel?: (panel: "help" | "guide" | ChatPanel) => void;
  openGuide?: (doc: string) => void;
}

export type SettingsPageId = Exclude<WorkspacePage, "play" | "features" | "review" | "author">;

export interface SettingsPanelProps {
  page: SettingsPageId;
  sub?: string;
  snapshot: RuntimeSnapshot;
  manager: RuntimeManager;
  host: SettingsHost;
  navigate: WorkspaceNavigate;
}

type PageProps = Omit<SettingsPanelProps, "page">;

const useJudgeControls = (manager: RuntimeManager) => {
  const [judge, setJudge] = useState(() => getGlobalSettings().judge);
  const [status, setStatus] = useState<JudgeSettingsGroupProps["status"]>("unchecked");
  const [selfTest, setSelfTest] = useState<{ running: boolean; report: JudgeSelfTestReport | null }>({ running: false, report: null });

  const recheck = useCallback(() => {
    setStatus("checking");
    manager.getJudge()?.invalidateStatus();
    void judgeStatus().then(setStatus);
  }, [manager]);

  const change = (patch: JudgeSettingsPatch) => {
    const next = setJudgeSettings(patch).judge;
    setJudge(next);
    manager.notify();
    if (patch.enabled) recheck();
  };

  const test = async () => {
    const runtime = manager.getJudge();
    if (!runtime) return;
    setSelfTest({ running: true, report: null });
    let report: JudgeSelfTestReport | null = null;
    try {
      const { runJudgeDirectorSelfTest } = await import("@judge/selfTest");
      report = await runJudgeDirectorSelfTest((request) => runtime.probe(request));
    } catch (error) {
      log.warn("judge self-test failed", error);
    } finally {
      setSelfTest({ running: false, report });
    }
  };

  useEffect(() => { if (getGlobalSettings().judge.enabled) recheck(); }, [recheck]);
  return { judge, status, selfTest, recheck, change, test };
};

const useHostProbe = () => {
  const [capabilities, setCapabilities] = useState<CapabilityReport[] | "checking">("checking");
  const [facts, setFacts] = useState<HostFacts | null>(null);
  const probe = useCallback((refresh: boolean) => {
    setCapabilities("checking");
    void Promise.all([capabilityReport(refresh ? { refresh: true } : {}), hostFacts()]).then(([reports, next]) => {
      setCapabilities(reports);
      setFacts(next);
    });
  }, []);
  useEffect(() => { probe(false); }, [probe]);
  return { capabilities, facts, probe };
};

const SETUP_PATH_DOC = "setup/setup-path.md";
const QUICK_START_DOC = "quick-start.md";

const openGuideFromWorkspace = (doc?: string) => {
  workspaceNavigation.close();
  if (requestGuide(doc)) return;
  const url = guideUrl(doc ?? "README.md");
  if (url) window.open(url, "_blank", "noopener");
};

export const FeatureLinkRow = ({ feature, snapshot, navigate, field = "enabled" }: {
  feature: StoryFeatureId; snapshot: RuntimeSnapshot; navigate: WorkspaceNavigate; field?: string;
}) => {
  const config = FEATURE_CONTROLS[feature];
  const on = snapshot.features?.[feature]?.enabled;
  const state = on === undefined ? "" : on ? "On. " : "Off. ";
  return <SettingRow data-so="feature-link-row" label={config.name} description={`${state}${config.description} Set in Features.`}
    control={<Button id={`so-feature-link-${feature}`} variant="ghost" size="sm" icon="fa-arrow-right"
      onClick={() => navigate({ context: "orchestrator", page: "features", feature }, `so-feature-${feature}-${field}`)}>Change</Button>} />;
};

const PageHead = ({ title, description }: { title: string; description: string }) => (
  <header className="so-page-head"><h2>{title}</h2><p className="so-section-desc">{description}</p></header>
);

const LibraryPage = ({ snapshot, manager, host }: PageProps) => {
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checklistDismissed, setChecklistDismissed] = useState(() => getGlobalSettings().help.checklistDismissed);
  const extraction = snapshot.extraction.settings;
  const [judgeConfigured, setJudgeConfigured] = useState(false);
  useEffect(() => {
    if (!getGlobalSettings().judge.enabled) return;
    void judgeStatus().then((status) => setJudgeConfigured(typeof status === "object" && status !== null && status.configured));
  }, []);
  const steps = gettingStartedSteps({
    memoryModel: extraction.enabled && Boolean(extraction.profileId),
    judgeReady: getGlobalSettings().judge.enabled && judgeConfigured,
    imagesReady: imagesStepDone(getGlobalSettings().image, stImageSource()),
  });
  const repairCheck = viewerRepairStep(snapshot)?.check;
  const installChecks = installFindings(snapshot).filter((check) => check.check !== repairCheck);
  return <EntryPoints
    snapshot={snapshot}
    busy={busy}
    importOpen={importOpen}
    onToggleImport={() => setImportOpen((open) => !open)}
    onNewStory={host.openWizard}
    onOpenStudio={host.openStudio}
    onOpenStory={host.openStory}
    onOpenAuthorView={host.openAuthorView}
    onRevealSetting={host.revealSetting}
    onFixWithWizard={host.openWizardForRequirements}
    onRepairCast={host.repairCast}
    onOpenGroup={host.openGroup}
    onOpenPlay={host.openPlay}
    onTrophies={manager.carry.shelf}
    onStartLiving={snapshot.stagecraft.settings.livingEnabled === false ? undefined : async (fields) => manager.importStory(JSON.stringify(await manager.livingStory(fields)))}
    importer={<Lazy fallback={null}><StoryImport snapshot={snapshot} manager={manager} busy={busy} setBusy={setBusy} /></Lazy>}
    gettingStarted={<Lazy fallback={null}><GettingStarted steps={steps} dismissed={checklistDismissed} onReveal={host.revealSetting} installChecks={installChecks}
      onHide={() => setChecklistDismissed(setGlobalSettings({ help: { checklistDismissed: true } }).help.checklistDismissed)} /></Lazy>}
  />;
};

const ModelsPage = ({ snapshot, manager, navigate }: PageProps) => (
  <div className="so-settings-page">
    <PageHead title="Models" description="Which Connection Manager profiles do the extension's work. Connection Manager owns the profiles; changes here affect every chat." />
    <Lazy fallback={null}><MemoryModelGroup snapshot={snapshot} manager={manager}
      onOpenReplyThinking={() => navigate({ context: "orchestrator", page: "features", feature: "thinking" }, "so-feature-thinking-effort")} /></Lazy>
    {snapshot.ui.authorView && <Section id="so-side-passes" title="Side passes" level={3}
      description="Background model calls around each reply: how long the reply waits for them and how often they run. Each switch keeps its feature on.">
      <GlobalCheck id="so-side-pass-lore-budget" setting="sidePass.loreBudget" manager={manager}
        read={(settings) => settings.sidePass.loreBudget} write={(on) => setGlobalSettings({ sidePass: { loreBudget: on } })} />
      <GlobalCheck id="so-side-pass-director-skip" setting="sidePass.directorSkip" manager={manager}
        read={(settings) => settings.sidePass.directorSkip} write={(on) => setGlobalSettings({ sidePass: { directorSkip: on } })} />
      <GlobalCheck id="so-side-pass-inner-wait" setting="sidePass.innerWait" manager={manager}
        read={(settings) => settings.sidePass.innerWait} write={(on) => setGlobalSettings({ sidePass: { innerWait: on } })} />
      <GlobalCheck id="so-side-pass-side-slot" setting="sidePass.sideSlot" manager={manager}
        read={(settings) => settings.sidePass.sideSlot} write={(on) => setGlobalSettings({ sidePass: { sideSlot: on } })} />
      <GlobalCheck id="so-side-pass-cadence" setting="sidePass.cadence" manager={manager}
        read={(settings) => settings.sidePass.cadence} write={(on) => setGlobalSettings({ sidePass: { cadence: on } })} />
      <GlobalCheck id="so-side-pass-judge-lanes" setting="sidePass.judgeLanes" manager={manager}
        read={(settings) => settings.sidePass.judgeLanes} write={(on) => setGlobalSettings({ sidePass: { judgeLanes: on } })} />
      <GlobalCheck id="so-side-pass-stall-backoff" setting="sidePass.stallBackoff" manager={manager}
        read={(settings) => settings.sidePass.stallBackoff} write={(on) => setGlobalSettings({ sidePass: { stallBackoff: on } })} />
    </Section>}
  </div>
);

const JudgePage = ({ snapshot, manager }: PageProps) => {
  const judge = useJudgeControls(manager);
  return <div className="so-settings-page">
    <PageHead title="Judge" description="An optional service that checks the extension's work. This page is the one place to switch its checks on or off." />
    <Lazy fallback={null}><JudgeSettingsGroup settings={judge.judge} status={judge.status} selfTest={judge.selfTest} authorView={snapshot.ui.authorView} meter={snapshot.judgeMeter}
      wardenEnabled={wardenJudged(snapshot.stagecraft.settings)} onChange={judge.change} onSaveKey={writeJudgeSecret} onRefresh={judge.recheck}
      onRunSelfTest={() => void judge.test()} /></Lazy>
  </div>;
};

const WorldPage = ({ snapshot, manager, navigate }: PageProps) => {
  const [releasing, setReleasing] = useState(false);
  return <div className="so-settings-page">
    <PageHead title="World & lore" description="How story lorebooks reach the chats that play them. Affects every chat." />
    <Section id="so-lorebooks-header" title="Story lorebooks" level={3}>
      <StoryLoreGlobal books={snapshot.globalStoryLore ?? []} busy={releasing}
        onRelease={() => { setReleasing(true); void releaseGlobalStoryLore().finally(() => { setReleasing(false); manager.notify(); }); }}
        onKeep={() => { keepGlobalStoryLore(); manager.notify(); }} />
      <WorldInfoGatingGroup status={snapshot.wiGating ?? null} authorView={snapshot.ui.authorView}
        onChoose={(mode) => void (mode === "scan" ? wiGating()?.requestScan() : wiGating()?.requestFile())} onRenormalize={() => void wiGating()?.renormalize()} />
      <GlobalCheck id="so-wi-editor-merge" setting="worldInfo.editorMerge" manager={manager}
        read={(settings) => settings.worldInfo.editorMerge} write={(on) => setGlobalSettings({ worldInfo: { editorMerge: on } })} />
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lore-pins" setting="worldInfo.lorePins" manager={manager}
        read={(settings) => settings.worldInfo.lorePins} write={(on) => setGlobalSettings({ worldInfo: { lorePins: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-seeded-chance" setting="worldInfo.seededChance" manager={manager}
        read={(settings) => settings.worldInfo.seededChance} write={(on) => setGlobalSettings({ worldInfo: { seededChance: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-budget-evidence" setting="worldInfo.budgetEvidence" manager={manager}
        read={(settings) => settings.worldInfo.budgetEvidence} write={(on) => setGlobalSettings({ worldInfo: { budgetEvidence: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lexical-fallback" setting="worldInfo.lexicalFallback" manager={manager}
        read={(settings) => settings.worldInfo.lexicalFallback} write={(on) => setGlobalSettings({ worldInfo: { lexicalFallback: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lexical-prefilter" setting="worldInfo.lexicalPrefilter" manager={manager}
        read={(settings) => settings.worldInfo.lexicalPrefilter} write={(on) => setGlobalSettings({ worldInfo: { lexicalPrefilter: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lexical-tiebreak" setting="worldInfo.lexicalTiebreak" manager={manager}
        read={(settings) => settings.worldInfo.lexicalTiebreak} write={(on) => setGlobalSettings({ worldInfo: { lexicalTiebreak: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-hold-round" setting="worldInfo.holdRound" manager={manager}
        read={(settings) => settings.worldInfo.holdRound} write={(on) => setGlobalSettings({ worldInfo: { holdRound: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-prefer-known" setting="worldInfo.preferKnown" manager={manager}
        read={(settings) => settings.worldInfo.preferKnown} write={(on) => setGlobalSettings({ worldInfo: { preferKnown: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lore-lifetime" setting="worldInfo.loreLifetime" manager={manager}
        read={(settings) => settings.worldInfo.loreLifetime} write={(on) => setGlobalSettings({ worldInfo: { loreLifetime: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lore-while" setting="worldInfo.loreWhile" manager={manager}
        read={(settings) => settings.worldInfo.loreWhile} write={(on) => setGlobalSettings({ worldInfo: { loreWhile: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lore-state" setting="worldInfo.loreState" manager={manager}
        read={(settings) => settings.worldInfo.loreState} write={(on) => setGlobalSettings({ worldInfo: { loreState: on } })} />}
      {snapshot.ui.authorView && <GlobalCheck id="so-wi-lore-aliases" setting="worldInfo.loreAliases" manager={manager}
        read={(settings) => settings.worldInfo.loreAliases} write={(on) => setGlobalSettings({ worldInfo: { loreAliases: on } })} />}
    </Section>
    <Section title="Lore features" level={3}>
      <FeatureLinkRow feature="memoryLore" snapshot={snapshot} navigate={navigate} />
      <FeatureLinkRow feature="lateLore" snapshot={snapshot} navigate={navigate} />
      <FeatureLinkRow feature="curator" snapshot={snapshot} navigate={navigate} />
    </Section>
  </div>;
};

const GlobalCheck = ({ id, setting, manager, read, write }: { id: string; setting: SettingCopyKey; manager: RuntimeManager;
  read: (settings: ReturnType<typeof getGlobalSettings>) => boolean; write: (on: boolean) => void }) => {
  const [on, setOn] = useState(() => read(getGlobalSettings()));
  return <CheckRow id={id} setting={setting} checked={on} onChange={(next) => { write(next); setOn(read(getGlobalSettings())); manager.notify(); }} />;
};

const AuthoringPage = ({ snapshot, manager, navigate }: PageProps) => (
  <div className="so-settings-page">
    <PageHead title="Authoring" description="The wizard, questions and the author's tools. Affects every chat unless a row says otherwise." />
    <CheckRow id="so-copilot-enabled" setting="copilot.enabled" checked={snapshot.copilot.enabled} onChange={(on) => manager.setCopilotSettings({ enabled: on })} />
    <CheckRow id="so-copilot-ask" setting="copilot.ask" checked={snapshot.copilot.ask} onChange={(on) => manager.setCopilotSettings({ ask: on })} />
    <CheckRow id="so-copilot-ask-starters" setting="copilot.askStarters" checked={snapshot.copilot.askStarters} onChange={(on) => manager.setCopilotSettings({ askStarters: on })} />
    <CheckRow id="so-copilot-try-line" setting="copilot.tryLine" checked={snapshot.copilot.tryLine} onChange={(on) => manager.setCopilotSettings({ tryLine: on })} />
    <CheckRow id="so-copilot-regex-lint" setting="copilot.regexLint" checked={snapshot.copilot.regexLint} onChange={(on) => manager.setCopilotSettings({ regexLint: on })} />
    <CheckRow id="so-copilot-situation-recipes" setting="copilot.situationRecipes" checked={snapshot.copilot.situationRecipes}
      onChange={(on) => manager.setCopilotSettings({ situationRecipes: on })} />
    <div id="so-chapter-budget-group">
      <Lazy fallback={null}><ChapterBudgetField stored={snapshot.memory.settings.chapters}
        onWrite={(next) => manager.setMemorySettings({ chapters: { ...chapterSettings(snapshot.memory.settings.chapters), ...next } })} /></Lazy>
    </div>
    <SettingRow data-so="author-view-link" label="Author view" scope="chat"
      description={`${snapshot.ui.authorView ? "On" : "Off"} in this chat. Shows what the story hides, so it is set per chat.`}
      control={<Button id="so-authoring-author-view" variant="ghost" size="sm" icon="fa-arrow-right"
        onClick={() => navigate({ context: "story", page: "features" }, "so-author-view-switch")}>Change</Button>} />
    {snapshot.ui.authorView && <Section id="so-prompt-trials" title="Prompt trials" level={3}
      description="Off until a blind rating of the replies passes. Each changes what the characters are given in every chat.">
      <GlobalCheck id="so-history-notes" setting="memory.historyNotes" manager={manager}
        read={(settings) => settings.memory.historyNotes === true} write={(on) => manager.setMemorySettings({ historyNotes: on })} />
      <GlobalCheck id="so-outward-narration" setting="memory.outwardNarration" manager={manager}
        read={(settings) => settings.memory.outwardNarration === true} write={(on) => manager.setMemorySettings({ outwardNarration: on })} />
      <GlobalCheck id="so-member-world-line" setting="memory.memberWorldLine" manager={manager}
        read={(settings) => settings.memory.memberWorldLine === true} write={(on) => manager.setMemorySettings({ memberWorldLine: on })} />
      <GlobalCheck id="so-place-scene-break" setting="memory.placeSceneBreak" manager={manager}
        read={(settings) => settings.memory.placeSceneBreak === true} write={(on) => manager.setMemorySettings({ placeSceneBreak: on })} />
      <GlobalCheck id="so-meanwhile-away" setting="memory.meanwhileAway" manager={manager}
        read={(settings) => settings.memory.meanwhileAway === true} write={(on) => manager.setMemorySettings({ meanwhileAway: on })} />
      <GlobalCheck id="so-place-expiry" setting="memory.placeExpiry" manager={manager}
        read={(settings) => settings.memory.placeExpiry === true} write={(on) => manager.setMemorySettings({ placeExpiry: on })} />
      <GlobalCheck id="so-told-retires" setting="memory.toldRetires" manager={manager}
        read={(settings) => settings.memory.toldRetires === true} write={(on) => manager.setMemorySettings({ toldRetires: on })} />
      <GlobalCheck id="so-authoring-removal-hold" setting="memory.removalHold" manager={manager}
        read={(settings) => settings.memory.removalHold === true} write={(on) => manager.setMemorySettings({ removalHold: on })} />
      <GlobalCheck id="so-authoring-summary-privacy" setting="memory.tellingCheck" manager={manager}
        read={(settings) => settings.memory.tellingCheck === true} write={(on) => manager.setMemorySettings({ tellingCheck: on })} />
      <GlobalCheck id="so-mention-ledger" setting="memory.mentionLedger" manager={manager}
        read={(settings) => settings.memory.mentionLedger === true} write={(on) => manager.setMemorySettings({ mentionLedger: on })} />
      <GlobalCheck id="so-strength-retention" setting="memory.strengthRetention" manager={manager}
        read={(settings) => settings.memory.strengthRetention === true} write={(on) => manager.setMemorySettings({ strengthRetention: on })} />
      <GlobalCheck id="so-sticky-recall" setting="memory.stickyRecall" manager={manager}
        read={(settings) => settings.memory.stickyRecall === true} write={(on) => manager.setMemorySettings({ stickyRecall: on })} />
      <GlobalCheck id="so-retrieval-query" setting="memory.retrievalQuery" manager={manager}
        read={(settings) => settings.memory.retrievalQuery === true} write={(on) => manager.setMemorySettings({ retrievalQuery: on })} />
      <GlobalCheck id="so-neighbour-read" setting="memory.neighbourRead" manager={manager}
        read={(settings) => settings.memory.neighbourRead === true} write={(on) => manager.setMemorySettings({ neighbourRead: on })} />
      <GlobalCheck id="so-read-keys" setting="memory.readKeys" manager={manager}
        read={(settings) => settings.memory.readKeys === true} write={(on) => manager.setMemorySettings({ readKeys: on })} />
      <GlobalCheck id="so-relation-rows" setting="memory.relationRows" manager={manager}
        read={(settings) => settings.memory.relationRows === true} write={(on) => manager.setMemorySettings({ relationRows: on })} />
      <GlobalCheck id="so-social-acts" setting="memory.socialActs" manager={manager}
        read={(settings) => settings.memory.socialActs === true} write={(on) => manager.setMemorySettings({ socialActs: on })} />
      <GlobalCheck id="so-durable-field" setting="memory.durableField" manager={manager}
        read={(settings) => settings.memory.durableField === true} write={(on) => manager.setMemorySettings({ durableField: on })} />
      <GlobalCheck id="so-focused-passes" setting="memory.focusedPasses" manager={manager}
        read={(settings) => settings.memory.focusedPasses === true} write={(on) => manager.setMemorySettings({ focusedPasses: on })} />
      <GlobalCheck id="so-permanent-facts" setting="memory.permanentFacts" manager={manager}
        read={(settings) => settings.memory.permanentFacts === true} write={(on) => manager.setMemorySettings({ permanentFacts: on })} />
      <GlobalCheck id="so-clean-contract" setting="memory.cleanContract" manager={manager}
        read={(settings) => settings.memory.cleanContract === true} write={(on) => manager.setMemorySettings({ cleanContract: on })} />
      <GlobalCheck id="so-constraint-recall" setting="memory.constraintRecall" manager={manager}
        read={(settings) => settings.memory.constraintRecall === true} write={(on) => manager.setMemorySettings({ constraintRecall: on })} />
      <GlobalCheck id="so-recap-outside-window" setting="memory.recapOutsideWindow" manager={manager}
        read={(settings) => settings.memory.recapOutsideWindow === true} write={(on) => manager.setMemorySettings({ recapOutsideWindow: on })} />
      <GlobalCheck id="so-authoring-path-arc" setting="pacing.pathArc" manager={manager}
        read={(settings) => settings.pacing.pathArc} write={(on) => setGlobalSettings({ pacing: { pathArc: on } })} />
      <GlobalCheck id="so-authoring-stuck-ladder" setting="pacing.stuckLadder" manager={manager}
        read={(settings) => settings.pacing.stuckLadder} write={(on) => setGlobalSettings({ pacing: { stuckLadder: on } })} />
      <GlobalCheck id="so-authoring-engagement" setting="pacing.engagement" manager={manager}
        read={(settings) => settings.pacing.engagement} write={(on) => setGlobalSettings({ pacing: { engagement: on } })} />
      <GlobalCheck id="so-authoring-hold-step-down" setting="pacing.holdStepDown" manager={manager}
        read={(settings) => settings.pacing.holdStepDown} write={(on) => setGlobalSettings({ pacing: { holdStepDown: on } })} />
      <GlobalCheck id="so-authoring-hold-threshold" setting="pacing.holdThreshold" manager={manager}
        read={(settings) => settings.pacing.holdThreshold} write={(on) => setGlobalSettings({ pacing: { holdThreshold: on } })} />
      <GlobalCheck id="so-authoring-decisive-act" setting="pacing.decisiveAct" manager={manager}
        read={(settings) => settings.pacing.decisiveAct} write={(on) => setGlobalSettings({ pacing: { decisiveAct: on } })} />
      <GlobalCheck id="so-authoring-discoveries" setting="pacing.discoveries" manager={manager}
        read={(settings) => settings.pacing.discoveries} write={(on) => setGlobalSettings({ pacing: { discoveries: on } })} />
      <GlobalCheck id="so-authoring-living-leads" setting="stagecraft.livingLeads" manager={manager}
        read={(settings) => settings.stagecraft.livingLeads !== false} write={(on) => setGlobalSettings({ stagecraft: { livingLeads: on } })} />
      <GlobalCheck id="so-authoring-living-candidates" setting="stagecraft.livingCandidates" manager={manager}
        read={(settings) => settings.stagecraft.livingCandidates !== false} write={(on) => setGlobalSettings({ stagecraft: { livingCandidates: on } })} />
      <GlobalCheck id="so-swipe-contrast" setting="talk.swipeContrast" manager={manager}
        read={(settings) => settings.talk.swipeContrast} write={(on) => setGlobalSettings({ talk: { swipeContrast: on } })} />
      <GlobalCheck id="so-chunk-trim" setting="talk.chunkTrim" manager={manager}
        read={(settings) => settings.talk.chunkTrim} write={(on) => setGlobalSettings({ talk: { chunkTrim: on } })} />
    </Section>}
  </div>
);

const DiagnosticsPage = ({ snapshot, host, manager }: PageProps) => {
  const hostProbe = useHostProbe();
  return <div className="so-settings-page" id="so-diagnostics">
    <PageHead title="Diagnostics" description="What this SillyTavern can do, and a copy of it for a bug report." />
    <Lazy fallback={null}><CapabilitiesGroup reports={hostProbe.capabilities} facts={hostProbe.facts}
      memoryModel={host.memoryModelLimit(snapshot.extraction.settings.profileId)} onRefresh={() => { host.recheckMemoryModel(); hostProbe.probe(true); }} /></Lazy>
    {snapshot.ui.authorView && <SettingRow label="Engine status" description={<span data-so="engine-status">{snapshot.status}</span>} />}
    {snapshot.ui.authorView && <GlobalCheck id="so-diagnostics-feedback" setting="diagnostics.feedback" manager={manager}
      read={(settings) => settings.diagnostics.feedback} write={(on) => setGlobalSettings({ diagnostics: { feedback: on } })} />}
  </div>;
};

const HelpPage = ({ host }: PageProps) => (
  <div className="so-settings-page">
    <PageHead title="Help" description="Learn the extension, or ask a question about it." />
    <div className="so-actions">
      <Button id="so-help-quick-start" data-so="help-quick-start" icon="fa-flag-checkered" onClick={() => openGuideFromWorkspace(QUICK_START_DOC)}>{HELP_COPY.quickStart}</Button>
      <Button id="so-help-tour" data-so="help-tour" icon="fa-route" onClick={() => requestTour()}>{HELP_COPY.tour}</Button>
      <Button id="so-help-tour-setup" data-so="help-tour-setup" icon="fa-list-check" onClick={() => openGuideFromWorkspace(SETUP_PATH_DOC)}>{HELP_COPY.setupPath}</Button>
      {host.openPanel && <Button id="so-help-open-panel" data-so="help-open-panel" icon="fa-circle-question" onClick={() => host.openPanel?.("help")}>{HELP_COPY.openPanel}</Button>}
      {host.openPanel && <Button id="so-help-open-guide" data-so="help-open-guide" icon="fa-book" onClick={() => host.openPanel?.("guide")}>{GUIDE_COPY.open}</Button>}
    </div>
  </div>
);

const PAGES: Record<SettingsPageId, (props: PageProps) => ReactNode> = {
  library: LibraryPage,
  models: ModelsPage,
  judge: JudgePage,
  images: (props) => <Lazy><ImagesPage {...props} /></Lazy>,
  world: WorldPage,
  display: (props) => <Lazy><DisplayPage {...props} /></Lazy>,
  authoring: AuthoringPage,
  diagnostics: DiagnosticsPage,
  help: HelpPage,
};

const SettingsPanel = ({ page, ...props }: SettingsPanelProps) => {
  const Page = PAGES[page];
  return <div id="so-workspace-settings" data-section={page}><Page {...props} /></div>;
};

export default SettingsPanel;
