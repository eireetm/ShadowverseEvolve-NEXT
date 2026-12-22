import { useEffect, useState } from "react";
import { updateSettings, useSettings } from "../../app/settings";
import { engine, reportError } from "../../app/store";
import type { GameUpdate } from "../../engine/protocol";
import { hostApi, type HostInfo } from "../../host/api";
import { useT } from "../../i18n";
import { requestOnlineUndo } from "../../net/state";
import { REVEAL_PAUSE_MS } from "../animation/plan";
import { readReplayFile } from "../replay-files";

/**
 * Tools for testing by hand: manual debugging, undo, rewind, replays (a bug report), hidden cards, bot pace. Online, both
 * programs play one game: only what changes nothing in it is here (the look of the table), and "undo my last answer" in a
 * room that allows it (the other program agrees: net/online.ts). The seed and the bug report file wait for the game's end
 * online: with them, another program could show the hidden cards (the deck orders follow from the seed). A player online
 * also chooses here how their program answers their quick windows (a fake pause, or passing them all), first; and any
 * player at the screen whether to block the quick chat (game/quick-chat.ts: online, for both players; a spectator, for
 * themself).
 */
export function DebugPanel({ update }: { update: GameUpdate }) {
  const t = useT();
  const [host, setHost] = useState<HostInfo | null>(null);
  const [rewindTo, setRewindTo] = useState(update.inputCount);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    hostApi.info().then(setHost, () => setHost(null));
  }, []);
  useEffect(() => {
    setRewindTo(update.inputCount);
  }, [update.inputCount]);
  const lastHuman = update.humanInputs[update.humanInputs.length - 1];
  const settings = update.settings;
  const online = update.online !== null;
  // Online, the seed and the bug report file only once the game is over.
  const secret = online && !update.result;
  const { animations, diceRollsOff, confirmEndMain, skipWardEntry, manualSlots, manualDebug, fakeQuick, skipQuick, blockQuickChat } = useSettings();
  // A player at the screen (not a spectator, nor a replay or a game of bots being watched), or a spectator online.
  const player = update.controllers[update.perspective] === "human" && !update.watch;
  const spectator = update.online?.spectating === true;
  const setManual = (on: boolean) => {
    updateSettings({ manualDebug: on });
    engine.send({ kind: "settings", settings: { manualDebug: on } });
  };
  /** How this player's program answers their quick windows (kept for the next games too). */
  const setQuick = (change: { fakeQuick?: boolean; skipQuick?: boolean }) => {
    updateSettings(change);
    engine.send({ kind: "settings", settings: change });
  };
  const saveReplay = async () => {
    const replay = await engine.exportReplay();
    if (replay) await hostApi.saveExport(`sve-replay-${replay.options.seed}-${replay.inputs.length}.json`, replay);
  };
  const loadReplay = async (file: File | undefined) => {
    if (!file) return;
    try {
      engine.send({ kind: "loadReplay", replay: await readReplayFile(file) });
    } catch (err) {
      reportError(t("setup.badReplay", { error: err instanceof Error ? err.message : String(err) }));
    }
  };
  return (
    <div className="sve-debug">
      {player || spectator ? (
        <div className="sve-debug-quick" data-testid="debug-quick">
          {online && player ? (
            <>
              <label className="sve-check">
                <input type="checkbox" checked={fakeQuick} onChange={(e) => setQuick({ fakeQuick: e.target.checked })} data-testid="debug-fake-quick" />
                {t("debug.fakeQuick")}
              </label>
              <p className="sve-hint">{t("debug.fakeQuickHelp")}</p>
              <label className="sve-check">
                <input type="checkbox" checked={skipQuick} onChange={(e) => setQuick({ skipQuick: e.target.checked })} data-testid="debug-skip-quick" />
                {t("debug.skipQuick")}
              </label>
              <p className="sve-hint">{t("debug.skipQuickHelp")}</p>
            </>
          ) : null}
          <label className="sve-check">
            <input type="checkbox" checked={blockQuickChat} onChange={(e) => updateSettings({ blockQuickChat: e.target.checked })} data-testid="debug-block-quick-chat" />
            {t("debug.blockQuickChat")}
          </label>
          <p className="sve-hint">{t(spectator ? "debug.blockQuickChatWatching" : "debug.blockQuickChatHelp")}</p>
        </div>
      ) : null}
      <dl className="sve-debug-facts">
        {!secret ? (
          <>
            <dt>{t("debug.seed")}</dt>
            <dd data-testid="debug-seed">{update.seed}</dd>
          </>
        ) : null}
        <dt>{t("debug.inputs")}</dt>
        <dd>{update.inputCount}</dd>
      </dl>
      {!online ? (
        <>
          <label className="sve-check sve-debug-manual" title={t("debug.manualHelp")}>
            <input type="checkbox" checked={manualDebug} onChange={(e) => setManual(e.target.checked)} data-testid="debug-manual" />
            {t("debug.manual")}
          </label>
          {manualDebug ? <p className="sve-hint">{t("debug.manualHelp")}</p> : null}
          <div className="sve-debug-row">
            <button type="button" disabled={lastHuman === undefined} onClick={() => engine.send({ kind: "rewind", inputs: lastHuman! })} data-testid="debug-undo">
              {t("debug.undo")}
            </button>
          </div>
          <div className="sve-debug-row">
            <span>{t("debug.rewindTo")}</span>
            <input type="number" min={0} max={update.inputCount} value={rewindTo} onChange={(e) => setRewindTo(Number(e.target.value))} />
            <button type="button" onClick={() => engine.send({ kind: "rewind", inputs: Math.max(0, Math.min(rewindTo, update.inputCount)) })}>
              {t("debug.rewind")}
            </button>
          </div>
        </>
      ) : update.online?.allowUndo && !update.online.spectating ? (
        <div className="sve-debug-row">
          <button type="button" disabled={update.online.undo === null} onClick={requestOnlineUndo} data-testid="debug-undo">
            {t("debug.undo")}
          </button>
        </div>
      ) : null}
      <div className="sve-debug-row">
        {!secret ? (
          <button type="button" onClick={() => void saveReplay()} data-testid="debug-export">
            {t("debug.export")}
          </button>
        ) : null}
        {!online ? (
          <label className="sve-file-button">
            {t("debug.import")}
            <input type="file" accept=".json,application/json" hidden onChange={(e) => void loadReplay(e.target.files?.[0])} />
          </label>
        ) : null}
      </div>
      {!secret ? <p className="sve-hint">{t("debug.replayNote")}</p> : null}
      {/* Online, only a spectator whose room's host allows it sees the hidden cards (the players never do). */}
      {!online || update.online?.revealAllowed ? (
        <label className="sve-check">
          <input type="checkbox" checked={settings.revealAll} onChange={(e) => engine.send({ kind: "settings", settings: { revealAll: e.target.checked } })} data-testid="debug-reveal-all" />
          {t("debug.revealAll")}
        </label>
      ) : null}
      {!online ? (
        <>
          <label className="sve-check">
            <input type="checkbox" checked={settings.paused} onChange={(e) => engine.send({ kind: "settings", settings: { paused: e.target.checked } })} />
            {t("debug.pauseBots")}
          </label>
        </>
      ) : null}
      <label className="sve-check">
        <input type="checkbox" checked={animations} onChange={(e) => updateSettings({ animations: e.target.checked })} />
        {t("debug.animations")}
      </label>
      <label className="sve-check">
        <input type="checkbox" checked={diceRollsOff} onChange={(e) => updateSettings({ diceRollsOff: e.target.checked })} data-testid="debug-dice-off" />
        {t("debug.diceRollsOff")}
      </label>
      <label className="sve-check">
        <input type="checkbox" checked={confirmEndMain} onChange={(e) => updateSettings({ confirmEndMain: e.target.checked })} data-testid="debug-confirm-end-main" />
        {t("debug.confirmEndMain")}
      </label>
      <label className="sve-check">
        <input type="checkbox" checked={skipWardEntry} onChange={(e) => updateSettings({ skipWardEntry: e.target.checked })} data-testid="debug-skip-ward-entry" />
        {t("debug.skipWardEntry")}
      </label>
      <label className="sve-check" title={t("debug.manualSlotsHelp")}>
        <input type="checkbox" checked={manualSlots} onChange={(e) => updateSettings({ manualSlots: e.target.checked })} data-testid="debug-manual-slots" />
        {t("debug.manualSlots")}
      </label>
      {!online ? (
        <>
          <div className="sve-debug-row">
            <button type="button" disabled={!settings.paused} onClick={() => engine.send({ kind: "step" })}>
              {t("debug.step")}
            </button>
          </div>
          <label className="sve-range">
            {t("debug.botDelay", { ms: settings.botDelayMs })}
            <input
              type="range"
              min={0}
              max={3000}
              step={100}
              value={settings.botDelayMs}
              onChange={(e) => {
                const botDelayMs = Number(e.target.value);
                updateSettings({ botDelayMs });
                engine.send({ kind: "settings", settings: { botDelayMs, attackPauseMs: Math.min(botDelayMs, 500), revealPauseMs: botDelayMs > 0 ? REVEAL_PAUSE_MS : 0 } });
              }}
            />
          </label>
        </>
      ) : null}
      <details>
        <summary>{t("debug.decision")}</summary>
        <pre className="sve-json">{JSON.stringify(update.decision?.decision ?? null, null, 2)}</pre>
      </details>
      <div className="sve-debug-row">
        <button
          type="button"
          onClick={() => {
            void hostApi.copyText(JSON.stringify(update.view, null, 2)).then(() => setCopied(true));
          }}
        >
          {t("debug.copyView")}
        </button>
        {copied ? <span className="sve-note">{t("debug.copied")}</span> : null}
      </div>
      {host ? <p className="sve-hint">{host.assetsFound ? t("debug.host", { dir: host.assetsDir }) : t("debug.hostMissing", { dir: host.assetsDir })}</p> : null}
    </div>
  );
}
