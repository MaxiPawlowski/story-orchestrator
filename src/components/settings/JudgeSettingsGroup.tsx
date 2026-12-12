import { useState } from "react";
import {
  AUTHOR_JUDGE_USES, BUILT_JUDGE_USES, JUDGE_PROVIDER_IDS, JUDGE_PROVIDERS, JUDGE_USE_DEPENDENCIES,
  judgeProviderControlId, providerLeavesMachine, providerServesRoute, ridesWardenRoute, WARDEN_RIDERS, type JudgeMeterView, type JudgeProviderId,
  type JudgeProviderRoutes, type JudgeReadinessKey, type JudgeReadinessRow,
  type JudgeSettings, type JudgeUseKey, type JudgeUses,
} from "@judge/index";
import { JUDGE_USE_COPY } from "@judge/useCopy";
import { judgeProvidersInUse, offeredJudgeUses } from "@judge/useRows";
import { judgeReadiness, judgeReadinessConcerns } from "@judge/readinessRows";
import type { JudgeSelfTestReport } from "@judge/selfTest";
import type { JudgeStatus } from "@services/STAPI";
import type { WriteResult } from "@utils/writeResult";
import { guideUrl } from "@features/guideLinks";
import { settingHelp } from "@features/settingsCopy";
import { log } from "@utils/log";
import { CheckRow, FieldLabel } from "./Field";
import { Section } from "@components/ui/Section";
import { Button } from "@components/ui/Button";
import { StatusText } from "@components/ui/StatusText";
import { Callout } from "@components/ui/Callout";

export interface JudgeSettingsPatch {
  enabled?: boolean;
  uses?: Partial<JudgeUses>;
  expansion?: Partial<JudgeSettings["expansion"]>;
  provider?: Partial<JudgeProviderRoutes>;
  noticesSeen?: JudgeProviderId[];
  driftSample?: boolean;
}

export interface JudgeSettingsGroupProps {
  settings: JudgeSettings;
  status: JudgeStatus | null | "checking" | "unchecked";
  selfTest: { running: boolean; report: JudgeSelfTestReport | null };
  builtUses?: readonly JudgeUseKey[];
  authorView?: boolean;
  /** This chat's judge spend and the model that last answered. */
  meter?: JudgeMeterView | null;
  wardenEnabled?: boolean;
  fixtureRevisions?: Partial<Record<JudgeReadinessKey, string>>;
  onChange(patch: JudgeSettingsPatch): void;
  onSaveKey(value: string): Promise<WriteResult>;
  onRefresh(): void;
  onRunSelfTest(): void;
}

const LOCAL_PROBLEM_COPY: Record<string, string> = {
  "no-url": "no local judge server is set on the SillyTavern server (see the Judge page of the guide)",
  "bad-url": "the local judge address on the SillyTavern server is not a web address",
  "not-loopback": "the local judge address names another machine, and only this machine is allowed",
  unreachable: "the local judge server does not answer; start it from the tray",
};

const labelOf = (key: JudgeReadinessKey): string => (key === "warden" ? "Continuity warden" : JUDGE_USE_COPY[key].label);

const concernText = (row: JudgeReadinessRow): string => {
  if (row.verdict === "blocked" && row.blockedBy) return `on, but "${JUDGE_USE_COPY[row.blockedBy].label}" is off, so it does nothing`;
  if (row.uncalibratedOn && row.calibrationProblem === "failed") return `routed to ${JUDGE_PROVIDERS[row.uncalibratedOn].label}, measured there and refused`;
  if (row.uncalibratedOn) return `routed to ${JUDGE_PROVIDERS[row.uncalibratedOn].label}, not calibrated there`;
  if (row.splitFrom?.length) return `shares a call with ${row.splitFrom.map(labelOf).join(", ")} on another provider: none of them runs`;
  if (row.modelMismatch) return `on, but not measured on ${row.modelMismatch.answered ?? row.modelMismatch.configured} (measured on ${row.modelMismatch.measuredOn})`;
  if (row.fixtureStale) return `on, but its rate was measured on an older fixture revision (${row.fixtureStale.measured ?? "unrecorded"}, now ${row.fixtureStale.current}): needs re-measure`;
  return "on, but nothing has measured it";
};

const meterText = (meter: JudgeMeterView): string =>
  `This chat: ${meter.calls} ${meter.calls === 1 ? "call" : "calls"} (${meter.cachedCalls} from cache) · ${meter.inputTokens.toLocaleString("en-US")} input / ` +
    `${meter.outputTokens.toLocaleString("en-US")} output tokens${meter.cost > 0 ? ` · cost ${meter.cost}` : ""}`;

const kebab = (key: string) => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

const RIDES_WARDEN_TEXT = "Uses the warden's route: it shares the warden's call.";

interface ProviderSelectProps { id: string; route: string; label: string; value: JudgeProviderId; disabled: boolean; onPick(value: JudgeProviderId): void }

const ProviderSelect = ({ id, route, label, value, disabled, onPick }: ProviderSelectProps) => (
  <select id={id} aria-label={`${label}: provider`} className="text_pole w-auto text-xs" value={value} disabled={disabled} onChange={(event) => onPick(event.target.value as JudgeProviderId)}>
    {JUDGE_PROVIDER_IDS.filter((provider) => providerServesRoute(provider, route)).map((provider) => <option key={provider} value={provider}>{JUDGE_PROVIDERS[provider].label}</option>)}
  </select>
);

const statusText =(status: JudgeSettingsGroupProps["status"]): string => {
  if (status === "unchecked") return "Off. Turn it on, or press Recheck, to look for the server plugin.";
  if (status === "checking") return "Checking the judge plugin…";
  if (status === null) return "Server plugin not found. Install it with npm run plugin:install, set enableServerPlugins: true in SillyTavern's config.yaml, then restart SillyTavern.";
  if (!status.configured) return "Plugin found, but no TypeSafe key is set. Paste it below.";
  return `Ready · key from ${status.keySource === "st-secrets" ? "SillyTavern secrets" : status.keySource ?? "the server"} · ${status.model ?? "model unknown"}`;
};

interface JudgeUseRowsProps {
  settings: JudgeSettings;
  builtUses: readonly JudgeUseKey[];
  authorView: boolean;
  wardenEnabled: boolean;
  onChange(patch: JudgeSettingsPatch): void;
}

const JudgeUseRows = ({ settings, builtUses, authorView, wardenEnabled, onChange }: JudgeUseRowsProps) => (
  <div className="flex flex-col gap-1 pl-4">
    {offeredJudgeUses(builtUses, authorView).map((use) => {
      const copy = JUDGE_USE_COPY[use];
      const dependency = JUDGE_USE_DEPENDENCIES[use];
      const blocked = dependency && !settings.uses[dependency] ? `Needs "${JUDGE_USE_COPY[dependency].label}" first.` : null;
      return (
        <div key={use} className="flex flex-wrap items-center gap-2">
          <CheckRow
            id={`so-judge-use-${kebab(use)}`}
            checked={settings.uses[use]}
            disabled={!settings.enabled || Boolean(blocked)}
            onChange={(on) => onChange({ uses: { [use]: on } })}
            label={copy.label}
            help={`${copy.description} Sends: ${copy.sends}.`}
          />
          {blocked && <span className="text-xs opacity-70">{blocked}</span>}
          {ridesWardenRoute(use)
            ? <span id={judgeProviderControlId(use)} data-so="judge-rides-warden" className="text-xs opacity-70">{RIDES_WARDEN_TEXT}</span>
            : <ProviderSelect
              id={judgeProviderControlId(use)}
              route={use}
              label={copy.label}
              value={settings.provider[use]}
              disabled={!settings.enabled}
              onPick={(provider) => onChange({ provider: { [use]: provider } })}
            />}
        </div>
      );
    })}
    {(wardenEnabled || WARDEN_RIDERS.some((use) => builtUses.includes(use) && settings.uses[use])) && (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>Warden call (continuity, attention, voice)</span>
        <ProviderSelect
          id={judgeProviderControlId("warden")}
          route="warden"
          label="Warden call"
          value={settings.provider.warden}
          disabled={!settings.enabled}
          onPick={(provider) => onChange({ provider: { warden: provider } })}
        />
      </div>
    )}
  </div>
);

interface JudgeProviderNoticesProps {
  settings: JudgeSettings;
  status: JudgeSettingsGroupProps["status"];
  providers: JudgeProviderId[];
  onChange(patch: JudgeSettingsPatch): void;
}

const JudgeProviderNotices = ({ settings, status, providers, onChange }: JudgeProviderNoticesProps) => (
  <>
    {providers.map((provider) => {
      const info = JUDGE_PROVIDERS[provider];
      const providerStatus = typeof status === "object" && status !== null ? status.providers?.[provider] : undefined;
      if (!providerLeavesMachine(provider, providerStatus)) {
        const where = providerStatus?.host ? ` (${providerStatus.host})` : "";
        const model = providerStatus?.model ? ` · model ${providerStatus.model}` : "";
        const folder = providerStatus?.modelsDir ? ` · models in ${providerStatus.modelsDir}` : "";
        const notReady = providerStatus?.problem ? LOCAL_PROBLEM_COPY[providerStatus.problem] ?? providerStatus.problem : null;
        const problem = notReady ? <>{" "}<StatusText as="span" tone="warn">Not ready: {notReady}.</StatusText></> : null;
        return (
          <div key={provider} id={`so-judge-local-${provider}`} className="text-xs">
            <span className="opacity-70">{info.label} runs on this machine{where}: nothing it is asked leaves it.{model}{folder}</span>{problem}
          </div>
        );
      }
      if (provider === "systemone-local" || provider === "rerank-local") {
        const problem = providerStatus?.problem ?? "unreachable";
        return <StatusText as="div" tone="warn" key={provider} id={`so-judge-local-${provider}`}>{info.label} is not ready: {LOCAL_PROBLEM_COPY[problem] ?? problem}.</StatusText>;
      }
      if (settings.noticesSeen.includes(provider)) return null;
      return (
        <Callout key={provider} id={`so-judge-privacy-${provider}`} tone="warn" size="sm"
          actions={<>
            {info.policyUrl && <a className="underline" href={info.policyUrl} target="_blank" rel="noreferrer">Privacy policy</a>}
            <Button id={`so-judge-privacy-ack-${provider}`} type="button" size="sm" onClick={() => onChange({ noticesSeen: [...settings.noticesSeen, provider] })}>Got it</Button>
          </>}>
          <p>{info.notice}{providerStatus?.host && !info.remote ? ` (${providerStatus.host})` : ""}</p>
        </Callout>
      );
    })}
  </>
);

export function JudgeSettingsGroup({
  settings,
  status,
  selfTest,
  builtUses = BUILT_JUDGE_USES,
  authorView = false,
  meter = null,
  wardenEnabled = false,
  fixtureRevisions,
  onChange,
  onSaveKey,
  onRefresh,
  onRunSelfTest,
}: JudgeSettingsGroupProps) {
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState<"idle" | "saved" | "failed">("idle");
  const ready = typeof status === "object" && status !== null && status.configured;
  const readiness = judgeReadiness(settings, JUDGE_USE_DEPENDENCIES, meter?.lastAnsweredModel ?? null, { warden: wardenEnabled, fixtureRevisions })
    .filter((row) => authorView || row.key === "warden" || !AUTHOR_JUDGE_USES.includes(row.key));
  const concerns = judgeReadinessConcerns(readiness);
  const enabledMeasured = readiness.filter((row) => row.verdict === "measured");
  const inUse = judgeProvidersInUse(settings, wardenEnabled);

  const [keyError, setKeyError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const saveKey = async () => {
    setSaving(true);
    try {
      const result = await onSaveKey(key);
      setSaved(result.ok ? "saved" : "failed");
      setKeyError(result.ok ? null : result.reason);
    } catch (error) {
      log.warn("judge key not saved", error);
      setSaved("failed");
      setKeyError(null);
    } finally {
      setKey("");
      setSaving(false);
      onRefresh();
    }
  };

  return (
    <div id="so-judge" className="flex flex-col gap-2 border-t border-solid border-[var(--so-line)] pt-2">
      <div className="font-medium text-sm">Judge <span className="opacity-70 font-normal">— install-wide, optional</span></div>
      <div id="so-judge-status" className="text-xs opacity-80">{statusText(status)}</div>
      <div className="flex flex-col gap-1 text-sm">
        <FieldLabel htmlFor="so-judge-key" label="TypeSafe API key"
          help="Stored in SillyTavern's own secrets on the server. It is never shown again, never saved in extension settings, and never sent to the page." />
        <div className="flex gap-2">
          <input
            id="so-judge-key"
            className="text_pole flex-1"
            type="password"
            autoComplete="off"
            value={key}
            placeholder={ready ? "Saved — paste a new key to replace it" : "Paste your key"}
            onChange={(event) => { setKey(event.target.value); setSaved("idle"); }}
          />
          <Button id="so-judge-key-save" type="button" disabled={!key.trim() || saving} onClick={() => void saveKey()}>{saving ? "Saving…" : "Save key"}</Button>
        </div>
        {saved === "saved" && <span className="text-xs opacity-70">Saved to SillyTavern secrets.</span>}
        {saved === "failed" && <StatusText as="span" tone="warn" id="so-judge-key-error">Could not save the key: {keyError ?? "SillyTavern refused it."}</StatusText>}
      </div>
      <CheckRow id="so-judge-enabled" setting="judge.enabled" checked={settings.enabled} onChange={(on) => onChange({ enabled: on })} />
      <div className="text-xs opacity-70">When a use is on, the text it lists is sent to the provider it is routed to. Nothing is sent while this is off.</div>
      {authorView && <CheckRow id="so-judge-drift-sample" setting="judge.driftSample" checked={settings.driftSample} disabled={!settings.enabled} onChange={(on) => onChange({ driftSample: on })} />}
      <Section id="so-judge-uses" data-so="judge-uses" level={3} title={`What the judge is used for (${String(builtUses.filter((use) => settings.uses[use]).length)} on)`}>
        <div className="text-xs opacity-70">{settingHelp("judge.uses")}</div>
        <JudgeUseRows settings={settings} builtUses={builtUses} authorView={authorView} wardenEnabled={wardenEnabled} onChange={onChange} />
      </Section>
      <JudgeProviderNotices settings={settings} status={status} providers={inUse} onChange={onChange} />
      {authorView && <Section id="so-judge-expansion-advanced" level={3} title="Outlines for the road ahead"><div className="flex flex-wrap items-center gap-2 text-sm">
        <FieldLabel htmlFor="so-judge-expansion-variants" setting="judge.expansion.variants" />
        <select
          id="so-judge-expansion-variants"
          className="text_pole w-16"
          value={settings.expansion.variants}
          disabled={!settings.enabled}
          onChange={(event) => onChange({ expansion: { variants: Number(event.target.value) as 1 | 2 | 3 } })}
        >
          {[1, 2, 3].map((count) => <option key={count} value={count}>{count}</option>)}
        </select>
        <FieldLabel htmlFor="so-judge-expansion-pick" setting="judge.expansion.pick" />
        <select
          id="so-judge-expansion-pick"
          className="text_pole w-36"
          value={settings.expansion.pick}
          disabled={!settings.enabled || settings.expansion.variants === 1}
          onChange={(event) => onChange({ expansion: { pick: event.target.value as "code" | "llm" } })}
        >
          <option value="code">the judge's score</option>
          <option value="llm">the story model</option>
        </select>
      </div></Section>}
      {/* v2.3 plan 09: "enabled" is not "working". What is on and doing nothing says so here rather
          than sitting in the same list as the measured uses. */}
      {concerns.length > 0 && (
        <div id="so-judge-readiness" className="flex flex-col gap-1 pl-4 text-xs">
          {concerns.map((row) => (
            <StatusText as="div" tone="warn" key={row.key}>
              {labelOf(row.key)}: {concernText(row)}
              <span className="opacity-80"> — {row.recommendation}</span>
            </StatusText>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button id="so-judge-self-test" type="button" disabled={!ready || selfTest.running} onClick={onRunSelfTest}>{selfTest.running ? "Testing…" : "Test the judge"}</Button>
        <Button id="so-judge-refresh" type="button" onClick={onRefresh}>Recheck</Button>
        <a
          id="so-judge-recommended-config"
          className="text-xs underline"
          href={guideUrl("setup/judge.md") ?? undefined}
          target="_blank"
          rel="noreferrer"
        >
          What each use is measured at
        </a>
      </div>
      {enabledMeasured.length > 0 && (
        <div id="so-judge-readiness-summary" className="text-xs opacity-80">
          On and
            measured: {enabledMeasured.map(
              (row) => `${labelOf(row.key)} ${row.calibration !== null ? Math.round(row.calibration * 100) + "%" : "—"}${row.latencyP50Ms !== null ? ` (p50 ${row.latencyP50Ms} ms)` : ""}`,
            ).join(" · ")} — measured on {[...new Set(enabledMeasured.map((row) => row.measuredOn))].join(", ")}
        </div>
      )}
      {authorView && meter && <div id="so-judge-meter" className="text-xs opacity-80">{meterText(meter)}</div>}
      {selfTest.report && (
        <div id="so-judge-self-test-result" className="text-xs">
          Speaker direction: {selfTest.report.right}/{selfTest.report.total} right
          {selfTest.report.p50LatencyMs !== null ? ` · p50 ${selfTest.report.p50LatencyMs} ms` : ""}
          {selfTest.report.model ? ` · ${selfTest.report.model}` : ""}
          {selfTest.report.rows.some((row) => row.fallback) ? ` · ${selfTest.report.rows.filter((row) => row.fallback).length} did not answer` : ""}
        </div>
      )}
    </div>
  );
}

export default JudgeSettingsGroup;
