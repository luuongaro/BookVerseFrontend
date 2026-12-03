import { Component, DestroyRef, Input, OnChanges, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, Observable, Subscription, expand, forkJoin, map, toArray } from 'rxjs';
import { Book } from '../../../books/models/book.model';
import { PageResponse } from '../../../stories/models/page-response';
import { UserProfileStory } from '../../models/user-profile.model';
import { UserService } from '../../services/user.service';

interface FavoriteCarouselItem {
  idExternal: string;
  type: 'STORY' | 'BOOK';
  title: string;
  author: string;
  accessLabel: string;
  coverUrl: string | null;
  route: string[];
}

@Component({
  selector: 'app-favorite-stories',
  imports: [RouterLink],
  templateUrl: './favorite-stories.html',
  styleUrl: './favorite-stories.css',
})
export class FavoriteStories implements OnChanges {
  private readonly users = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;

  @Input({ required: true }) userId = '';
  @Input() editable = false;

  readonly stories = signal<UserProfileStory[]>([]);
  readonly favorites = signal<FavoriteCarouselItem[]>([]);
  readonly currentIndex = signal(0);
  readonly currentFavorite = computed(
    () => this.favorites()[this.currentIndex()] ?? null,
  );
  readonly loading = signal(true);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly removing = signal<string | null>(null);
  readonly page = signal(0);
  readonly totalPages = signal(0);

  ngOnChanges(): void {
    this.stories.set([]);
    this.favorites.set([]);
    this.currentIndex.set(0);
    this.actionError.set('');
    this.load(0);
  }

  load(page = 0): void {
    if (!this.userId) return;

    this.request?.unsubscribe();
    this.page.set(Math.max(0, page));
    this.loading.set(true);
    this.error.set('');

    const userId = this.userId;

    this.request = forkJoin({
      stories: this.loadAllPages((currentPage) =>
        this.users.getFavoriteStories(userId, currentPage),
      ),
      books: this.loadAllPages((currentPage) =>
        this.users.getFavoriteBooks(userId, currentPage),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ stories, books }) => {
          this.stories.set(stories);

          const storyItems: FavoriteCarouselItem[] = stories.map((story) => ({
            idExternal: story.idExternal,
            type: 'STORY',
            title: story.title,
            author: story.authorUsername || 'Autor desconocido',
            accessLabel: story.accessType === 'PREMIUM' ? 'Premium' : 'Gratuita',
            coverUrl: null,
            route: ['/stories', story.idExternal],
          }));

          const bookItems: FavoriteCarouselItem[] = books.map((book: Book) => ({
            idExternal: book.idExternal,
            type: 'BOOK',
            title: book.title,
            author: book.authors?.join(', ') || 'Autor desconocido',
            accessLabel: 'Libro',
            coverUrl: book.thumbnailUrl,
            route: ['/books', book.idExternal],
          }));

          this.favorites.set([...storyItems, ...bookItems]);
          this.currentIndex.set(0);
          this.page.set(0);
          this.totalPages.set(1);
          this.loading.set(false);
        },
        error: () => {
          this.error.set('No pudimos cargar tus favoritos.');
          this.loading.set(false);
        },
      });
  }

  next(): void {
    const total = this.favorites().length;
    if (total < 2) return;
    this.currentIndex.update((index) => (index + 1) % total);
  }

  previous(): void {
    const total = this.favorites().length;
    if (total < 2) return;
    this.currentIndex.update((index) => (index - 1 + total) % total);
  }

  removeFavorite(item: FavoriteCarouselItem): void {
    if (!this.editable || this.removing()) return;

    this.removing.set(item.idExternal);
    this.actionError.set('');

    const request =
      item.type === 'STORY'
        ? this.users.removeFavoriteStory(item.idExternal)
        : this.users.removeFavoriteBook(item.idExternal);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.removing.set(null);
        this.load(0);
      },
      error: () => {
        this.removing.set(null);
        this.actionError.set('No pudimos quitar la obra de favoritos.');
      },
    });
  }

  // Se conserva mientras la plantilla actual todavía llama a remove(story).
  remove(story: UserProfileStory): void {
    const item = this.favorites().find(
      (favorite) =>
        favorite.type === 'STORY' && favorite.idExternal === story.idExternal,
    );

    if (item) this.removeFavorite(item);
  }

  private loadAllPages<T>(
    fetchPage: (page: number) => Observable<PageResponse<T>>,
  ): Observable<T[]> {
    return fetchPage(0).pipe(
      expand((result) =>
        result.last ? EMPTY : fetchPage(result.number + 1),
      ),
      map((result) => result.content),
      toArray(),
      map((pages) => pages.flat()),
    );
  }
}
