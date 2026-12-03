import { LibrarySaveControl } from '../../../library/components/library-save-control/library-save-control';
import { BookCover } from '../../../../shared/components/book-cover/book-cover';
import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import { Component, inject, signal, OnInit } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ReactiveFormsModule } from '@angular/forms';
import { apiError } from '../../../../core/api/api.config';
import { BooksService } from '../../services/books.service';
import { Book } from '../../models/book.model';
import { UserService } from '../../../profile/services/user.service';
@Component({
  selector: 'app-book-detail',
  imports: [RouterLink, ReactiveFormsModule, BookCover, LibrarySaveControl],
  templateUrl: './book-detail.html',
  styleUrl: './book-detail.css',
})
export class BookDetail implements OnInit {
  private readonly service = inject(BooksService);
  private readonly users = inject(UserService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  book = signal<Book | null>(null);
  favorite = signal<boolean | null>(null);
  favoriteSaving = signal(false);
  favoriteError = signal('');
  loading = signal(true);
  error = signal('');
  private request?: Subscription;
  private favoriteRequest?: Subscription;
  formatLanguage(language: string | null): string {
    const code = language?.trim();

    if (!code) {
      return 'Sin información';
    }

    const normalizedCode = code.replace('_', '-');
    const displayName = new Intl.DisplayNames(['es'], {
      type: 'language',
    }).of(normalizedCode);

    if (!displayName || displayName.toLowerCase() === normalizedCode.toLowerCase()) {
      return code.toUpperCase();
    }

    return (
      displayName.charAt(0).toLocaleUpperCase('es') +
      displayName.slice(1)
    );
  }
  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
  }
  load(): void {
    this.request?.unsubscribe();
    this.favoriteRequest?.unsubscribe();
    this.favorite.set(null);
    this.favoriteSaving.set(false);
    this.favoriteError.set('');
    this.loading.set(true);
    this.error.set('');
    this.request = this.service
      .getById(this.route.snapshot.paramMap.get('id')!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (book) => {
          this.book.set(book);
          this.loadFavorite(book.idExternal);
          this.loading.set(false);
        },
        error: (error) => {
          this.error.set(apiError(error));
          this.loading.set(false);
        },
      });
  }

  loadFavorite(bookId: string): void {
    this.favoriteRequest?.unsubscribe();
    this.favoriteError.set('');

    this.favoriteRequest = this.users
      .isFavoriteBook(bookId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => this.favorite.set(result.favorite),
        error: () => {
          this.favorite.set(null);
          this.favoriteError.set('No pudimos cargar el estado de favoritas.');
        },
      });
  }

  toggleFavorite(): void {
    const book = this.book();
    const favorite = this.favorite();

    if (!book || favorite === null || this.favoriteSaving()) return;

    this.favoriteSaving.set(true);
    this.favoriteError.set('');

    const request = favorite
      ? this.users.removeFavoriteBook(book.idExternal)
      : this.users.addFavoriteBook(book.idExternal);

    this.favoriteRequest = request
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.favorite.set(!favorite);
          this.favoriteSaving.set(false);
        },
        error: () => {
          this.favoriteSaving.set(false);
          this.favoriteError.set('No pudimos actualizar tus favoritas. Intentá de nuevo.');
        },
      });
  }
}
