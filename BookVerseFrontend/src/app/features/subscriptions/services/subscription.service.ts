import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { Observable } from 'rxjs';

import { API_URL } from '../../../core/api/api.config';

interface PremiumCheckoutResponse {
  checkoutUrl: string | null;
  status: 'PENDING' | 'ACTIVE' | 'PAUSED' | 'CANCELLED';
}

export interface SubscriptionResponse {
  idExternal: string;
  type: 'FREE' | 'PREMIUM';
  maxStoriesPublished: number;
  maxActiveStoriesReading: number;
  advancedStatsEnabled: boolean;
}

export interface SubscriptionSyncResponse {
  plan: 'FREE' | 'PREMIUM';
  status: 'ACTIVE' | 'PENDING' | 'PAUSED' | 'CANCELLED';
}

@Service()
export class SubscriptionService {
  private readonly http = inject(HttpClient);

  getMySubscription(): Observable<SubscriptionResponse> {
    return this.http.get<SubscriptionResponse>(`${API_URL}/subscriptions/me`);
  }

  upgradeToPremium(): Observable<PremiumCheckoutResponse> {
    return this.http.post<PremiumCheckoutResponse>(
      `${API_URL}/subscriptions/upgrade-to-premium`,
      null,
    );
  }

  downgradeToFree(): Observable<SubscriptionResponse> {
    return this.http.post<SubscriptionResponse>(
      `${API_URL}/subscriptions/downgrade-to-free`,
      null,
    );
  }

  synchronizePremiumSubscription(): Observable<SubscriptionSyncResponse> {
    return this.http.post<SubscriptionSyncResponse>(
      `${API_URL}/subscriptions/premium/synchronize`,
      null,
    );
  }
}
