import { HttpClient } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { of, Observable, ReplaySubject, share } from 'rxjs';
import { tap } from 'rxjs/operators';
import { API_URL } from '../../../core/api/api.config';
import {
  AccountDeactivationRequest,
  UpdateUserRequest,
  User,
} from '../models/user.model';
import {
  ProfileActivity,
  ProfileAppearance,
  PublicProfileGroup,
  UserProfile,
  UserProfileStory,
} from '../models/user-profile.model';
import { Book } from '../../books/models/book.model';
import { Review } from '../../reviews/models/review.model';
import { PageResponse } from '../../stories/models/page-response';
import type { BadgeId } from '../components/profile-badge/profile-badge';

@Service()
export class UserService {
  private readonly http = inject(HttpClient);

  getProfileBadge(id: string): Observable<{ badge: BadgeId | null }> {
    return this.http.get<{ badge: BadgeId | null }>(`${API_URL}/users/profiles/${encodeURIComponent(id)}/badge`);
  }

  updateProfileBadge(id: string, badge: BadgeId | null): Observable<{ badge: BadgeId | null }> {
    return this.http.put<{ badge: BadgeId | null }>(`${API_URL}/users/profiles/${encodeURIComponent(id)}/badge`, { badge });
  }

  readonly currentUser = signal<User | null>(null);
  private readonly appearances = signal(new Map<string, ProfileAppearance>());
  private readonly appearanceRequests = new Map<string, Observable<ProfileAppearance>>();
  private appearanceSession = 0;

  getProfileActivity(id: string): Observable<ProfileActivity> {
    return this.http.get<ProfileActivity>(
      `${API_URL}/users/profiles/${encodeURIComponent(id)}/activity`,
    );
  }

  getCachedProfileAppearance(id: string): ProfileAppearance | undefined {
    return this.appearances().get(id);
  }

  getProfileAppearance(id: string, refresh = false): Observable<ProfileAppearance> {
    if (refresh) {
      this.appearanceRequests.delete(id);
      this.appearances.update((entries) => {
        const next = new Map(entries);
        next.delete(id);
        return next;
      });
    }
    const cached = this.appearanceRequests.get(id);
    if (cached) return cached;

    const request: Observable<ProfileAppearance> = this.http
      .get<ProfileAppearance>(`${API_URL}/users/profiles/${encodeURIComponent(id)}/appearance`)
      .pipe(
        tap((appearance) => {
          if (this.appearanceRequests.get(id) === request) this.cacheAppearance(id, appearance);
        }),
        share({
          connector: () => new ReplaySubject<ProfileAppearance>(1),
          resetOnError: false,
          resetOnComplete: false,
          resetOnRefCountZero: false,
        }),
      );
    this.appearanceRequests.set(id, request);
    return request;
  }

  private cacheAppearance(id: string, appearance: ProfileAppearance): void {
    this.appearanceRequests.set(id, of(appearance));
    this.appearances.update((entries) => new Map(entries).set(id, appearance));
  }

  private updateOwnAppearance(changes: {
    coverIndex?: number;
    avatarIndex?: number;
  }): Observable<ProfileAppearance> {
    const id = localStorage.getItem('userId');
    const session = this.appearanceSession;
    return this.http
      .put<ProfileAppearance>(`${API_URL}/users/profiles/me/appearance`, changes)
      .pipe(
        tap((appearance) => {
          if (id && session === this.appearanceSession && localStorage.getItem('userId') === id) {
            this.cacheAppearance(id, appearance);
          }
        }),
      );
  }

  private clearAppearanceCache(): void {
    this.appearanceSession++;
    this.appearanceRequests.clear();
    this.appearances.set(new Map());
  }

  updateProfileAppearance(coverIndex: number): Observable<ProfileAppearance> {
    return this.updateOwnAppearance({ coverIndex });
  }

  updateProfileAvatar(avatarIndex: number): Observable<ProfileAppearance> {
    return this.updateOwnAppearance({ avatarIndex });
  }

  getFavoriteStories(id: string, page = 0): Observable<PageResponse<UserProfileStory>> {
    return this.http.get<PageResponse<UserProfileStory>>(
      `${API_URL}/users/profiles/${encodeURIComponent(id)}/favorites`,
      {
        params: { page, size: 12 },
      },
    );
  }

  getProfileReviews(id: string): Observable<Review[]> {
    return this.http.get<Review[]>(
      `${API_URL}/users/profiles/${encodeURIComponent(id)}/reviews`,
    );
  }

  isFavoriteStory(storyId: string): Observable<{ favorite: boolean }> {
    return this.http.get<{ favorite: boolean }>(
      `${API_URL}/users/profiles/me/favorites/${encodeURIComponent(storyId)}`,
    );
  }

  addFavoriteStory(storyId: string): Observable<void> {
    return this.http.put<void>(
      `${API_URL}/users/profiles/me/favorites/${encodeURIComponent(storyId)}`,
      {},
    );
  }

  removeFavoriteStory(storyId: string): Observable<void> {
    return this.http.delete<void>(
      `${API_URL}/users/profiles/me/favorites/${encodeURIComponent(storyId)}`,
    );
  }

  getFavoriteBooks(id: string, page = 0): Observable<PageResponse<Book>> {
    return this.http.get<PageResponse<Book>>(
      `${API_URL}/users/profiles/${encodeURIComponent(id)}/favorite-books`,
      { params: { page, size: 12 } },
    );
  }

  isFavoriteBook(bookId: string): Observable<{ favorite: boolean }> {
    return this.http.get<{ favorite: boolean }>(
      `${API_URL}/users/profiles/me/favorite-books/${encodeURIComponent(bookId)}`,
    );
  }

  addFavoriteBook(bookId: string): Observable<void> {
    return this.http.put<void>(
      `${API_URL}/users/profiles/me/favorite-books/${encodeURIComponent(bookId)}`,
      {},
    );
  }

  removeFavoriteBook(bookId: string): Observable<void> {
    return this.http.delete<void>(
      `${API_URL}/users/profiles/me/favorite-books/${encodeURIComponent(bookId)}`,
    );
  }

  searchProfiles(username = '', page = 0): Observable<PageResponse<UserProfile>> {
    return this.http.get<PageResponse<UserProfile>>(`${API_URL}/users/profiles`, {
      params: { username, page, size: 12 },
    });
  }

  getProfile(id: string): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${API_URL}/users/profiles/${encodeURIComponent(id)}`);
  }

  getProfileStories(id: string, page = 0): Observable<PageResponse<UserProfileStory>> {
    return this.http.get<PageResponse<UserProfileStory>>(
      `${API_URL}/users/profiles/${encodeURIComponent(id)}/stories`,
      { params: { page, size: 12 } },
    );
  }

  getProfileGroups(id: string): Observable<PublicProfileGroup[]> {
    return this.http.get<PublicProfileGroup[]>(
      `${API_URL}/users/profiles/${encodeURIComponent(id)}/groups`,
    );
  }

  getByIdExternal(idExternal: string): Observable<User> {
    return this.http.get<User>(`${API_URL}/users/${encodeURIComponent(idExternal)}`);
  }

  updateUser(id: string, request: UpdateUserRequest): Observable<User> {
    return this.http.put<User>(
      `${API_URL}/users/${encodeURIComponent(id)}`,
      request,
    );
  }

  deactivateOwnAccount(request: AccountDeactivationRequest): Observable<void> {
    return this.http.delete<void>(`${API_URL}/users/me`, {
      body: request,
    });
  }

  setCurrentUser(user: User): void {
    if (this.currentUser() && this.currentUser()?.idExternal !== user.idExternal) {
      this.clearAppearanceCache();
    }
    this.currentUser.set(user);
  }

  clearCurrentUser(): void {
    this.currentUser.set(null);
    this.clearAppearanceCache();
  }

  logout(): void {
    localStorage.removeItem('token');
    localStorage.removeItem('userId');
    this.clearCurrentUser();
  }

  loadCurrentUser(): Observable<User | null> {
    const userId = localStorage.getItem('userId');
    const token = localStorage.getItem('token');

    if (!userId || !token) {
      this.clearCurrentUser();
      return of(null);
    }

    const currentUser = this.currentUser();

    if (currentUser?.idExternal === userId) {
      return of(currentUser);
    }

    return this.getByIdExternal(userId).pipe(tap((user) => this.setCurrentUser(user)));
  }
}
