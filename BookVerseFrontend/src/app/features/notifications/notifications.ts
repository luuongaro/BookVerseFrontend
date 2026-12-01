import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { DatePipe } from '@angular/common';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { API_URL } from '../../core/api/api.config';
import { ReadingGroupsService } from '../groups/services/reading-groups.service';
import { UserService } from '../profile/services/user.service';
import { NotificationIndicatorService } from './notification-indicator.service';
import { UserAvatar } from '../../shared/components/user-avatar/user-avatar';

interface MembershipRequest {
  idExternal: string; groupId: string; targetUserId: string; createdById: string;
  type: 'JOIN_REQUEST' | 'INVITATION'; createdAt: string;
}
interface Notice extends MembershipRequest { groupName: string; userName: string; }
interface ChapterNotice { id: string; storyId: string; chapterId: string; storyTitle: string; chapterTitle: string; createdAt: string; read: boolean; }
interface FriendRequest { id: string; userId: string; username: string; createdAt: string; }
interface OverdueGoalNotice {
  groupId: string;
  groupName: string;
  goalId: string;
  targetDate: string;
}
type NotificationCategory = 'all' | 'friends' | 'stories' | 'groups';
type FeedItem =
  | { kind: 'friend'; id: string; createdAt: string; source: FriendRequest }
  | { kind: 'story'; id: string; createdAt: string; source: ChapterNotice }
  | { kind: 'group'; id: string; createdAt: string; source: Notice }
  | {
      kind: 'overdue-goal';
      id: string;
      createdAt: string;
      source: OverdueGoalNotice;
    };

@Component({
  selector: 'app-notifications', imports: [DatePipe, UserAvatar],
  templateUrl: './notifications.html', styleUrl: './notifications.css',
})
export class Notifications implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly groups = inject(ReadingGroupsService);
  private readonly users = inject(UserService);
  private readonly indicator = inject(NotificationIndicatorService);
  readonly chapterNotices = signal<ChapterNotice[]>([]);
  readonly chapterLoading = signal(true);
  readonly chapterError = signal('');
  readonly chapterBusy = signal('');
  readonly notices = signal<Notice[]>([]);
  readonly overdueGoalNotices = signal<OverdueGoalNotice[]>([]);
  readonly overdueGoalError = signal('');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal('');
  readonly friendRequests = signal<FriendRequest[]>([]);
  readonly friendsLoading = signal(true);
  readonly friendsError = signal('');
  readonly friendBusy = signal('');
  readonly selectedCategory = signal<NotificationCategory>('all');

  readonly feed = computed<FeedItem[]>(() => [
    ...this.friendRequests().map(source => ({
      kind: 'friend' as const,
      id: source.id,
      createdAt: source.createdAt,
      source,
    })),
    ...this.chapterNotices().map(source => ({
      kind: 'story' as const,
      id: source.id,
      createdAt: source.createdAt,
      source,
    })),
    ...this.notices().map(source => ({
      kind: 'group' as const,
      id: source.idExternal,
      createdAt: source.createdAt,
      source,
    })),
    ...this.overdueGoalNotices().map(source => ({
      kind: 'overdue-goal' as const,
      id: source.goalId,
      createdAt: `${source.targetDate}T12:00:00`,
      source,
    })),
  ].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)));

  readonly visibleFeed = computed(() => {
    const category = this.selectedCategory();

    if (category === 'all') return this.feed();

    return this.feed().filter(item => {
      if (category === 'friends') return item.kind === 'friend';
      if (category === 'stories') return item.kind === 'story';
      return item.kind === 'group' || item.kind === 'overdue-goal';
    });
  });

  readonly todayFeed = computed(() =>
    this.visibleFeed().filter(item => this.isToday(item.createdAt)),
  );

  readonly previousFeed = computed(() =>
    this.visibleFeed().filter(item => !this.isToday(item.createdAt)),
  );

  setCategory(category: NotificationCategory): void {
    this.selectedCategory.set(category);
  }

  categoryCount(category: NotificationCategory): number {
    const unreadStories = this.chapterNotices().filter(notice => !notice.read).length;

    if (category === 'friends') return this.friendRequests().length;
    if (category === 'stories') return unreadStories;
    if (category === 'groups') {
      return this.notices().length + this.overdueGoalNotices().length;
    }

    return this.friendRequests().length
      + unreadStories
      + this.notices().length
      + this.overdueGoalNotices().length;
  }

  private isToday(value: string): boolean {
    const date = new Date(value);
    const today = new Date();

    return date.toDateString() === today.toDateString();
  }

  ngOnInit(): void {
    this.load();
    this.loadFriends();
    this.loadChapters();
    this.loadOverdueGoalNotices();
  }

  loadChapters(): void {
    this.chapterLoading.set(true); this.chapterError.set('');
    this.http.get<ChapterNotice[]>(`${API_URL}/chapter-notifications`).subscribe({
      next: notices => { this.chapterNotices.set(notices); this.indicator.setChapters(notices.filter(n => !n.read).length); this.chapterLoading.set(false); },
      error: () => { this.chapterError.set('No pudimos cargar las novedades de historias.'); this.chapterLoading.set(false); },
    });
  }

  loadOverdueGoalNotices(): void {
    this.overdueGoalError.set('');

    this.http
      .get<OverdueGoalNotice[]>(`${API_URL}/notifications/overdue-goals`)
      .subscribe({
        next: notices => {
          this.overdueGoalNotices.set(notices);
          this.indicator.setOverdueGoals(notices.length);
        },
        error: () => {
          this.overdueGoalError.set(
            'No pudimos cargar los avisos de metas vencidas.',
          );
        },
      });
  }

  openChapter(notice: ChapterNotice): void {
    if (this.chapterBusy()) return;
    const navigate = () => this.router.navigate(['/stories', notice.storyId, 'chapters', notice.chapterId]);
    if (notice.read) { void navigate(); return; }
    this.chapterBusy.set(notice.id); this.chapterError.set('');
    this.http.post(`${API_URL}/chapter-notifications/${notice.id}/read`, {}).subscribe({
      next: () => {
        this.chapterNotices.update(items => items.map(item => item.id === notice.id ? {...item, read: true} : item));
        this.indicator.setChapters(this.chapterNotices().filter(item => !item.read).length);
        this.chapterBusy.set(''); void navigate();
      },
      error: () => { this.chapterBusy.set(''); this.chapterError.set('No pudimos abrir la novedad. Intentá de nuevo.'); },
    });
  }

  openReadingGroup(groupId: string): void {
    void this.router.navigate(['/groups', groupId]);
  }

  loadFriends(): void {
    this.friendsLoading.set(true); this.friendsError.set('');
    this.http.get<FriendRequest[]>(`${API_URL}/friendships/requests`).subscribe({
      next: requests => { this.friendRequests.set(requests); this.indicator.setFriends(requests.length); this.friendsLoading.set(false); },
      error: () => { this.friendsError.set('No pudimos cargar las solicitudes de amistad.'); this.friendsLoading.set(false); },
    });
  }

  respondFriend(request: FriendRequest, action: 'accept' | 'reject'): void {
    if (this.friendBusy()) return;
    this.friendBusy.set(request.id); this.friendsError.set('');
    this.http.post(`${API_URL}/friendships/${request.id}/${action}`, {}).subscribe({
      next: () => { this.friendRequests.update(items => items.filter(item => item.id !== request.id)); this.indicator.setFriends(this.friendRequests().length); this.friendBusy.set(''); },
      error: () => { this.friendsError.set('No pudimos responder la solicitud de amistad.'); this.friendBusy.set(''); },
    });
  }

  load(): void {
    const userId = localStorage.getItem('userId');
    if (!userId) { this.error.set('No encontramos tu sesión.'); this.loading.set(false); return; }
    this.loading.set(true); this.error.set('');
    const invitations = this.http.get<MembershipRequest[]>(`${API_URL}/membership-invitations/me`);
    const requests = this.groups.getCreatedByUser(userId).pipe(switchMap(groups =>
      groups.length ? forkJoin(groups.map(group => this.http.get<MembershipRequest[]>(`${API_URL}/reading-groups/${group.idExternal}/membership-requests/pending`))) : of([] as MembershipRequest[][])
    ), map(result => result.flat()));
    forkJoin([invitations, requests]).pipe(
      switchMap(([invitations, requests]) => {
        const all = [...invitations, ...requests];
        return all.length ? forkJoin(all.map(item => forkJoin({
          group: this.groups.getById(item.groupId).pipe(catchError(() => of(null))),
          user: this.users.getProfile(item.type === 'INVITATION' ? item.createdById : item.targetUserId).pipe(catchError(() => of(null))),
        }).pipe(map(({group, user}) => ({...item, groupName: group?.name ?? 'Grupo de lectura', userName: user?.username ?? 'Una persona'}))))) : of([] as Notice[]);
      }),
    ).subscribe({
      next: notices => { this.notices.set(notices.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))); this.indicator.setGroups(notices.length); this.loading.set(false); },
      error: () => { this.error.set('No pudimos cargar las notificaciones. Intentá de nuevo.'); this.loading.set(false); },
    });
  }

  respond(notice: Notice, action: 'accept' | 'reject'): void {
    if (this.busy()) return;
    this.busy.set(notice.idExternal); this.error.set('');
    this.http.post(`${API_URL}/membership-requests/${notice.idExternal}/${action}`, {}).subscribe({
      next: () => { this.notices.update(items => items.filter(item => item.idExternal !== notice.idExternal)); this.indicator.setGroups(this.notices().length); this.busy.set(''); },
      error: () => { this.error.set('No pudimos responder la solicitud. Intentá de nuevo.'); this.busy.set(''); },
    });
  }
}
