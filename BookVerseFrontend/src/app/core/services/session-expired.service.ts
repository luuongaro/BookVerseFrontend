import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class SessionExpiredService {
  readonly visible = signal(false);
  readonly returnUrl = signal('/dashboard');

  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  scheduleExpiry(
    expirationTimestamp: number,
    getCurrentUrl: () => string,
  ): void {
    this.cancelScheduledExpiry();

    const delay = Math.max(0, expirationTimestamp - Date.now());

    this.expiryTimer = setTimeout(() => {
      this.expiryTimer = null;
      this.show(getCurrentUrl());
    }, delay);
  }

  cancelScheduledExpiry(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  show(returnUrl: string): void {
    this.cancelScheduledExpiry();

    if (this.visible()) return;

    this.returnUrl.set(returnUrl || '/dashboard');
    this.visible.set(true);
  }

  clear(): void {
    this.cancelScheduledExpiry();
    this.visible.set(false);
  }
}
