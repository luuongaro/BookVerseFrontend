import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { API_URL } from '../../core/api/api.config';
import { ReadingGroupsService } from '../groups/services/reading-groups.service';

@Injectable({ providedIn: 'root' })
export class NotificationIndicatorService {
  private readonly http = inject(HttpClient);
  private readonly groups = inject(ReadingGroupsService);
  private readonly friendCount = signal(0);
  private readonly groupCount = signal(0);
  private readonly chapterCount = signal(0);
  private readonly overdueGoalCount = signal(0);
  private friendRevision = 0;
  private groupRevision = 0;
  private chapterRevision = 0;
  private overdueGoalRevision = 0;
  readonly hasPending = computed(() =>
    this.friendCount() > 0 ||
    this.groupCount() > 0 ||
    this.chapterCount() > 0 ||
    this.overdueGoalCount() > 0,
  );

  setFriends(count: number): void { this.friendRevision++; this.friendCount.set(count); }
  setGroups(count: number): void { this.groupRevision++; this.groupCount.set(count); }
  setChapters(count: number): void { this.chapterRevision++; this.chapterCount.set(count); }
  setOverdueGoals(count: number): void {
    this.overdueGoalRevision++;
    this.overdueGoalCount.set(count);
  }
  reset(): void { this.setFriends(0); this.setGroups(0); this.setChapters(0); this.setOverdueGoals(0); }

  refresh(userId: string) {
    const friendRevision = this.friendRevision;
    const groupRevision = this.groupRevision;
    const chapterRevision = this.chapterRevision;
    const overdueGoalRevision = this.overdueGoalRevision;
    return this.http.get<{
      friends: boolean;
      groups: boolean;
      chapters: boolean;
      overdueGoals: boolean;
    }>(`${API_URL}/notifications/pending`).pipe(
      tap(pending => {
        if (this.friendRevision === friendRevision) this.setFriends(Number(pending.friends));
        if (this.groupRevision === groupRevision) this.setGroups(Number(pending.groups));
        if (this.chapterRevision === chapterRevision) this.setChapters(Number(pending.chapters));
        if (this.overdueGoalRevision === overdueGoalRevision) {
          this.setOverdueGoals(pending.overdueGoals ? 1 : 0);
        }
      }),
      catchError(error => error instanceof HttpErrorResponse && error.status === 404
        ? this.refreshLegacy(
          userId,
          friendRevision,
          groupRevision,
          chapterRevision,
          overdueGoalRevision,
        )
        : of(null)),
    );
  }

  private refreshLegacy(
    userId: string,
    friendRevision: number,
    groupRevision: number,
    chapterRevision: number,
    overdueGoalRevision: number,
  ) {
    const chapters = this.http.get<{read: boolean}[]>(`${API_URL}/chapter-notifications`).pipe(
      map(items => items.filter(item => !item.read).length), catchError(() => of(null)),
    );
    const friends = this.http.get<unknown[]>(`${API_URL}/friendships/requests`).pipe(
      map(items => items.length), catchError(() => of(null)),
    );
    const invitations = this.http.get<unknown[]>(`${API_URL}/membership-invitations/me`).pipe(
      map(items => items.length), catchError(() => of(null)),
    );
    const requests = this.groups.getCreatedByUser(userId).pipe(
      switchMap(groups => groups.length ? forkJoin(groups.map(group =>
        this.http.get<unknown[]>(`${API_URL}/reading-groups/${group.idExternal}/membership-requests/pending`),
      )).pipe(map(items => items.reduce((total, group) => total + group.length, 0))) : of(0)),
      catchError(() => of(null)),
    );
    const overdueGoals = this.http
      .get<unknown[]>(`${API_URL}/notifications/overdue-goals`)
      .pipe(
        map(items => items.length),
        catchError(() => of(null)),
      );
    return forkJoin({ friends, invitations, requests, chapters, overdueGoals }).pipe(tap(counts => {
      if (counts.chapters !== null && this.chapterRevision === chapterRevision) this.setChapters(counts.chapters);
      if (counts.friends !== null && this.friendRevision === friendRevision) this.setFriends(counts.friends);
      if (counts.invitations !== null && counts.requests !== null && this.groupRevision === groupRevision) this.setGroups(counts.invitations + counts.requests);
      if (counts.overdueGoals !== null && this.overdueGoalRevision === overdueGoalRevision) {
        this.setOverdueGoals(counts.overdueGoals);
      }
    }));
  }
}
