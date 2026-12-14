import { Injectable, Logger } from '@nestjs/common';
import { optionalEnv } from '@gombill/platform';

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushResult {
  /** Token Expo trả DeviceNotRegistered → cần xóa thiết bị. */
  invalidTokens: string[];
  sent: number;
}

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

/**
 * Gửi push qua Expo Push API theo lô ≤ 100 (BE-01 mục 5.4). EXPO_PUSH_DISABLED=true để chỉ ghi log ở local.
 * Ghi chú: mới đọc "push ticket"; đọc "push receipt" (sau ~15 phút) là việc cần bổ sung ở tuần 4.
 */
@Injectable()
export class ExpoPushClient {
  private readonly logger = new Logger(ExpoPushClient.name);
  private readonly url = optionalEnv('EXPO_PUSH_URL', 'https://exp.host/--/api/v2/push/send')!;
  private readonly accessToken = optionalEnv('EXPO_ACCESS_TOKEN');
  private readonly disabled = optionalEnv('EXPO_PUSH_DISABLED') === 'true';

  async send(messages: ExpoMessage[]): Promise<PushResult> {
    if (messages.length === 0) return { invalidTokens: [], sent: 0 };
    if (this.disabled) {
      for (const m of messages) this.logger.log(`[push tắt] ${m.to}: ${m.title} — ${m.body}`);
      return { invalidTokens: [], sent: messages.length };
    }
    const invalidTokens: string[] = [];
    let sent = 0;
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100).map((m) => ({ ...m, sound: 'default', channelId: 'default', priority: 'high' }));
      try {
        const res = await fetch(this.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(batch),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          this.logger.error(`Expo push HTTP ${res.status}: ${await res.text()}`);
          continue;
        }
        const json = (await res.json()) as { data?: ExpoTicket[] };
        (json.data ?? []).forEach((ticket, idx) => {
          if (ticket.status === 'ok') sent++;
          else if (ticket.details?.error === 'DeviceNotRegistered') invalidTokens.push(batch[idx]!.to);
          else this.logger.warn(`Expo push lỗi: ${ticket.message ?? ticket.details?.error}`);
        });
      } catch (e) {
        this.logger.error(`Không gọi được Expo push: ${(e as Error).message}`);
      }
    }
    return { invalidTokens, sent };
  }
}
