import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { API_URL, apiError } from '../../../core/api/api.config';
import { BooksService } from '../../books/services/books.service';
import { StoryService } from '../../stories/services/story.services';
import { PersonalShelf } from '../models/personal-shelf.model';
import { isPremiumStoryPlanError } from '../../stories/services/reading-status-errors';
import {
  LibraryBook,
  LibraryStory,
  LibraryResult,
  ReadingStatus,
  ReadingState,
} from '../models/library-book.model';
type LibraryProgressUpdate =
  | {
      type: 'PERCENTAGE';
      value: number | null;
    }
  | {
      type: 'CHAPTER';
      value: number;
      total: number;
    };
export class LibrarySessionError extends Error {
  constructor() {
    super('Volvé a iniciar sesión para acceder a tu biblioteca.');
  }
}
export function libraryError(error: unknown): string {
  if (error instanceof LibrarySessionError) return error.message;
  if (isPremiumStoryPlanError(error)) {
    return 'Esta historia es Premium. Tu plan actual solo permite guardar historias gratuitas.';
  }
  if (
    error instanceof HttpErrorResponse &&
    error.status === 400 &&
    error.error?.message ===
      'You have reached the maximum number of active stories allowed by your current subscription'
  ) {
    return 'Alcanzaste el límite de historias en curso de tu plan.';
  }
  return apiError(error);
}
@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly http = inject(HttpClient);
  private readonly books = inject(BooksService);
  private readonly stories = inject(StoryService);
  getMyShelf(): Observable<PersonalShelf> {
    if (!localStorage.getItem('userId')) return throwError(() => new LibrarySessionError());
    return this.http.get<PersonalShelf>(`${API_URL}/reading-statuses/me/shelf`).pipe(
      catchError((error) => error instanceof HttpErrorResponse && error.status === 404
        ? this.getMyLibrary().pipe(map((library) => ({
            entries: library.entries,
            stories: library.stories ?? [],
            unavailableCount: library.unavailableCount,
            restrictedCount: library.restrictedCount ?? 0,
          })))
        : throwError(() => error)),
    );
  }
  getMyStatuses(): Observable<ReadingStatus[]> {
    const userId = localStorage.getItem('userId');
    if (!userId) return throwError(() => new LibrarySessionError());
    return this.http
      .get<ReadingStatus[]>(`${API_URL}/reading-statuses/user/${encodeURIComponent(userId)}`)
      .pipe(map((statuses) => statuses.filter((status) => status.userId === userId)));
  }
  getBookStatus(bookId: string): Observable<ReadingStatus | null> {
    return this.getMyStatuses().pipe(
      map((statuses) => statuses.find((status) => status.bookId === bookId) ?? null),
    );
  }
  getStoryStatus(storyId: string): Observable<ReadingStatus | null> {
    return this.getMyStatuses().pipe(
      map((statuses) => statuses.find((status) => status.storyId === storyId) ?? null),
    );
  }
  getMyBooks(): Observable<LibraryResult> {
    return this.getMyStatuses().pipe(
      switchMap((statuses) => {
        const saved = statuses.filter((status) => status.bookId !== null);
        if (saved.length === 0) return of({ entries: [], unavailableCount: 0 });
        return forkJoin(
          saved.map((reading) =>
            this.books.getById(reading.bookId!).pipe(
              map((book) => ({ book, reading }) as LibraryBook | null),
              catchError((error) =>
                error instanceof HttpErrorResponse && error.status === 404
                  ? of(null)
                  : throwError(() => error),
              ),
            ),
          ),
        ).pipe(
          map((results) => ({
            entries: results.filter((entry): entry is LibraryBook => entry !== null),
            unavailableCount: results.filter((entry) => entry === null).length,
          })),
        );
      }),
    );
  }
  getMyLibrary(): Observable<LibraryResult> {
    type Item = {
      book?: LibraryBook;
      story?: LibraryStory;
      unavailable?: boolean;
      restricted?: boolean;
    };
    return this.getMyStatuses().pipe(
      switchMap((statuses) => {
        const saved = statuses.filter((reading) => !!reading.bookId !== !!reading.storyId);
        if (!saved.length)
          return of({ entries: [], stories: [], unavailableCount: 0, restrictedCount: 0 });
        return forkJoin(
          saved.map((reading) => {
            const request: Observable<Item> = reading.bookId
              ? this.books
                  .getById(reading.bookId)
                  .pipe(map((book) => ({ book: { book, reading } })))
              : this.stories
                  .getById(reading.storyId!)
                  .pipe(map((story) => ({ story: { story, reading } })));
            return request.pipe(
              catchError((error) => {
                if (error instanceof HttpErrorResponse && error.status === 404)
                  return of({ unavailable: true } as Item);
                if (error instanceof HttpErrorResponse && error.status === 403 && reading.storyId)
                  return of({ restricted: true } as Item);
                return throwError(() => error);
              }),
            );
          }),
        ).pipe(
          map((items) => ({
            entries: items.flatMap((item) => (item.book ? [item.book] : [])),
            stories: items.flatMap((item) => (item.story ? [item.story] : [])),
            unavailableCount: items.filter((item) => item.unavailable).length,
            restrictedCount: items.filter((item) => item.restricted).length,
          })),
        );
      }),
    );
  }
  saveStory(storyId: string, status: ReadingState = 'WANT_TO_READ'): Observable<ReadingStatus> {
    return this.getMyStatuses().pipe(
      switchMap((statuses) => {
        const existing = statuses.find((reading) => reading.storyId === storyId);
        return existing
          ? of(existing)
          : this.http.post<ReadingStatus>(`${API_URL}/reading-statuses`, {
              bookId: null,
              storyId,
              status,
              startedAt: null,
              finishedAt: null,
              ...this.progressForStatus(status),
            });
      }),
    );
  }
  updateStatus(
    reading: ReadingStatus,
    status: ReadingState,
    progressUpdate?: number | null | LibraryProgressUpdate,
  ): Observable<ReadingStatus> {
    const userId = localStorage.getItem('userId');
    if (!userId || reading.userId !== userId) {
      return throwError(() => new LibrarySessionError());
    }

    const chapterUpdate =
      typeof progressUpdate === 'object' &&
      progressUpdate !== null &&
      progressUpdate.type === 'CHAPTER'
        ? progressUpdate
        : null;

    const percentageUpdate =
      progressUpdate === null
        ? null
        : typeof progressUpdate === 'number'
        ? progressUpdate
        : typeof progressUpdate === 'object' &&
            progressUpdate !== null &&
            progressUpdate.type === 'PERCENTAGE'
          ? progressUpdate.value
          : undefined;

    if (chapterUpdate) {
      if (!reading.bookId) {
        return throwError(
          () => new RangeError('El progreso por capítulos está disponible para libros.'),
        );
      }

      if (status !== 'IN_PROGRESS' && status !== 'RE_READING') {
        return throwError(
          () => new RangeError('El progreso por capítulos solo se puede cargar en Leyendo o Releyendo.'),
        );
      }

      if (
        !Number.isInteger(chapterUpdate.total) ||
        chapterUpdate.total < 1
      ) {
        return throwError(
          () => new RangeError('El total de capítulos debe ser un número entero mayor que 0.'),
        );
      }

      if (
        !Number.isInteger(chapterUpdate.value) ||
        chapterUpdate.value < 1 ||
        chapterUpdate.value > chapterUpdate.total
      ) {
        return throwError(
          () => new RangeError('El capítulo actual debe estar entre 1 y el total de capítulos.'),
        );
      }
    }

    if (
      percentageUpdate != null &&
      percentageUpdate > 0 &&
      status !== 'IN_PROGRESS' &&
      status !== 'RE_READING' &&
      !(status === 'FINISHED' && percentageUpdate === 100)
    )
      return throwError(
        () => new RangeError('El porcentaje solo se puede cargar en Leyendo o Releyendo.'),
      );

    if (
      percentageUpdate != null &&
      (!Number.isInteger(percentageUpdate) ||
        percentageUpdate < 0 ||
        percentageUpdate > 100)
    )
      return throwError(() => new RangeError('Ingresá un porcentaje entero entre 0 y 100.'));

    if (percentageUpdate === 100 && status !== 'FINISHED')
      return throwError(() => new RangeError('El 100% leído corresponde al estado Finalizado.'));

    const progress = this.progressForStatus(
      status,
      reading,
      progressUpdate,
    );
    return this.http.put<ReadingStatus>(
      `${API_URL}/reading-statuses/${encodeURIComponent(reading.idExternal)}`,
      {
        bookId: reading.bookId,
        storyId: reading.storyId,
        status,
        startedAt: reading.startedAt,
        finishedAt: reading.finishedAt,
        ...progress,
      },
    );
  }
  removeFromLibrary(reading: ReadingStatus): Observable<void> {
    const userId = localStorage.getItem('userId');
    if (!userId || reading.userId !== userId) {
      return throwError(() => new LibrarySessionError());
    }
    return this.http.delete<void>(
      `${API_URL}/reading-statuses/${encodeURIComponent(reading.idExternal)}`,
    );
  }
  saveBook(bookId: string, status: ReadingState = 'WANT_TO_READ'): Observable<ReadingStatus> {
    return this.getMyStatuses().pipe(
      switchMap((statuses) => this.saveBookWithKnownStatuses(bookId, status, statuses)),
    );
  }
  saveBookWithKnownStatuses(
    bookId: string,
    status: ReadingState,
    statuses: ReadingStatus[],
  ): Observable<ReadingStatus> {
    // Importing a Google volume into the shared catalog does not save it for a user.
    const existing = statuses.find((reading) => reading.bookId === bookId);
    return existing
      ? of(existing)
      : this.http.post<ReadingStatus>(`${API_URL}/reading-statuses`, {
          bookId,
          storyId: null,
          status,
          startedAt: null,
          finishedAt: null,
          ...this.progressForStatus(status),
        });
  }
  private progressForStatus(
    status: ReadingState,
    reading?: ReadingStatus,
    progressUpdate?: number | null | LibraryProgressUpdate,
  ) {
    const empty = { progressType: null, progressValue: null, progressTotal: null };
    if (status === 'WANT_TO_READ') return empty;
    if (status === 'FINISHED')
      return { progressType: 'PERCENTAGE', progressValue: 100, progressTotal: null };

    if (
      typeof progressUpdate === 'object' &&
      progressUpdate !== null &&
      progressUpdate.type === 'CHAPTER'
    ) {
      return {
        progressType: 'CHAPTER',
        progressValue: progressUpdate.value,
        progressTotal: progressUpdate.total,
      };
    }

    const percentage =
      progressUpdate === null
        ? null
        : typeof progressUpdate === 'number'
        ? progressUpdate
        : typeof progressUpdate === 'object' &&
            progressUpdate !== null &&
            progressUpdate.type === 'PERCENTAGE'
          ? progressUpdate.value
          : undefined;

    if (percentage !== undefined)
      return percentage === null || percentage === 0
        ? empty
        : { progressType: 'PERCENTAGE', progressValue: percentage, progressTotal: null };
    if (!reading || reading.status === 'FINISHED') return empty;
    return {
      progressType: reading.progressType,
      progressValue: reading.progressValue,
      progressTotal:
        reading.progressType === 'CHAPTER' && reading.bookId
          ? (reading.progressTotal ?? null)
          : null,
    };
  }
}
