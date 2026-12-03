import { Centrifuge, type Subscription } from "centrifuge";
import {
  mintActivityRunTokens,
  type ActivityPowerUpType,
  type ActivityRun,
  type ActivityRunParticipant,
} from "@/lib/activities";

export type ActivityRunConnState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

export interface ActivityRunRealtimeCallbacks {
  onConnectionState?: (state: ActivityRunConnState) => void;
  onRunUpdated?: (run: ActivityRun) => void;
  onStepAdvanced?: (stepIndex: number, stepId: string) => void;
  onParticipantProgressed?: (participant: ActivityRunParticipant) => void;
  onPowerUpActivated?: (payload: {
    user_id: string;
    display_name: string;
    powerup: ActivityPowerUpType;
  }) => void;
  onResponseSubmitted?: () => void;
}

/**
 * Centrifugo realtime client for live Wayground-style Activity Runs
 * (`collab:activity_run.<runId>`), separated cleanly from whiteboard & media channels.
 */
export class ActivityRunClient {
  private readonly runId: string;
  private readonly callbacks: ActivityRunRealtimeCallbacks;
  private centrifuge: Centrifuge | null = null;
  private sub: Subscription | null = null;
  private disposed = false;

  constructor(runId: string, callbacks: ActivityRunRealtimeCallbacks) {
    this.runId = runId;
    this.callbacks = callbacks;
  }

  public async connect(): Promise<void> {
    this.callbacks.onConnectionState?.("connecting");
    try {
      const tokens = await mintActivityRunTokens(this.runId);
      if (this.disposed) return;

      const client = new Centrifuge(tokens.ws_url, {
        token: tokens.connection_token,
        getToken: async () => {
          const fresh = await mintActivityRunTokens(this.runId);
          return fresh.connection_token;
        },
      });

      client.on("connected", () => {
        if (!this.disposed) this.callbacks.onConnectionState?.("connected");
      });
      client.on("connecting", () => {
        if (!this.disposed) this.callbacks.onConnectionState?.("reconnecting");
      });
      client.on("disconnected", () => {
        if (!this.disposed) this.callbacks.onConnectionState?.("disconnected");
      });

      const sub = client.newSubscription(tokens.run_channel, {
        token: tokens.run_token,
        getToken: async () => {
          const fresh = await mintActivityRunTokens(this.runId);
          return fresh.run_token;
        },
      });

      sub.on("publication", (ctx) => {
        if (this.disposed) return;
        const msg = (ctx.data ?? {}) as {
          type?: string;
          payload?: Record<string, unknown>;
        };
        if (msg.type === "activity.run_updated" || msg.type === "activity.run_launched") {
          const run = msg.payload?.run as ActivityRun | undefined;
          if (run) this.callbacks.onRunUpdated?.(run);
        } else if (msg.type === "run.step_advanced") {
          const idx = Number(msg.payload?.current_step_index ?? 0);
          const sid = String(msg.payload?.step_id ?? "");
          this.callbacks.onStepAdvanced?.(idx, sid);
        } else if (msg.type === "run.participant_progressed") {
          const part = msg.payload?.participant as ActivityRunParticipant | undefined;
          if (part) this.callbacks.onParticipantProgressed?.(part);
        } else if (msg.type === "run.powerup_activated") {
          this.callbacks.onPowerUpActivated?.({
            user_id: String(msg.payload?.user_id ?? ""),
            display_name: String(msg.payload?.display_name ?? "Learner"),
            powerup: msg.payload?.powerup as ActivityPowerUpType,
          });
        } else if (msg.type === "activity.response_submitted") {
          this.callbacks.onResponseSubmitted?.();
        }
      });

      this.centrifuge = client;
      this.sub = sub;
      sub.subscribe();
      client.connect();
    } catch {
      if (!this.disposed) {
        this.callbacks.onConnectionState?.("disconnected");
      }
    }
  }

  public disconnect(): void {
    this.disposed = true;
    if (this.sub && this.centrifuge) {
      this.centrifuge.removeSubscription(this.sub);
    }
    if (this.centrifuge) {
      this.centrifuge.disconnect();
    }
    this.sub = null;
    this.centrifuge = null;
  }
}

