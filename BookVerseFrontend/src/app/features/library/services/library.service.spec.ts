import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { TokenService } from '../../../core/services/token.service';
import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LibraryService, LibrarySessionError } from './library.service';
import { LibraryResult, ReadingStatus } from '../models/library-book.model';
const userId = '11111111-1111-4111-8111-111111111111';
const status = {
  idExternal: 'reading-id',
  userId,
  bookId: 'saved-book',
  storyId: null,
  status: 'IN_PROGRESS',
  progressType: 'PERCENTAGE',
  progressValue: 40,
  startedAt: null,
  finishedAt: null,
  updatedAt: null,
} as ReadingStatus;
describe('Personal library API', () => {
  let service: LibraryService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: TokenService, useValue: { getToken: () => localStorage.getItem('token') } },
      ],
    });
    service = TestBed.inject(LibraryService);
    http = TestBed.inject(HttpTestingController);
    localStorage.setItem('userId', userId);
    localStorage.setItem('token', 'session-token');
  });
  afterEach(() => {
    http.verify();
    localStorage.clear();
  });
  it('loads shelf summaries with one authenticated request and preserves progress', () => {
    const shelf = { entries: [{ book: { idExternal: 'saved-book', title: 'Libro', authors: ['Autora'] }, reading: status }], stories: [], unavailableCount: 0, restrictedCount: 0 };
    let result: unknown;
    service.getMyShelf().subscribe(value => result = value);
    const req = http.expectOne('http://localhost:8080/api/reading-statuses/me/shelf');
    expect(req.request.headers.get('Authorization')).toBe('Bearer session-token');
    req.flush(shelf);
    expect(result).toEqual(shelf);
    http.expectNone(req => req.url.includes('/api/books/') || req.url.includes('/api/stories/'));
  });
  it('uses the existing library when the new backend route is not deployed yet', () => {
    let result: unknown;
    service.getMyShelf().subscribe(value => result = value);
    http.expectOne('http://localhost:8080/api/reading-statuses/me/shelf').flush({}, { status: 404, statusText: 'Not Found' });
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([]);
    expect(result).toEqual({ entries: [], stories: [], unavailableCount: 0, restrictedCount: 0 });
  });
  it('does not mask server errors from the shelf endpoint', () => {
    let failure: HttpErrorResponse | undefined;
    service.getMyShelf().subscribe({ error: error => failure = error });
    http.expectOne('http://localhost:8080/api/reading-statuses/me/shelf').flush({}, { status: 500, statusText: 'Error' });
    expect(failure?.status).toBe(500);
    http.expectNone(() => true);
  });
  it('requests only the current user statuses and does not use the global catalog', () => {
    let result: LibraryResult | undefined;
    service.getMyBooks().subscribe((value) => (result = value));
    const req = http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId);
    expect(req.request.headers.get('Authorization')).toBe('Bearer session-token');
    req.flush([
      status,
      { ...status, idExternal: 'story-status', bookId: null, storyId: 'story-id' },
      { ...status, userId: 'another-user', bookId: 'private-book' },
    ]);
    http
      .expectOne('http://localhost:8080/api/books/saved-book')
      .flush({ idExternal: 'saved-book', title: 'Saved book', authors: [] });
    http.expectNone('http://localhost:8080/api/books');
    http.expectNone('http://localhost:8080/api/books/private-book');
    expect(result?.entries.map((entry) => entry.book.idExternal)).toEqual(['saved-book']);
  });
  it('keeps an empty library empty instead of loading everyone’s books', () => {
    let result: LibraryResult | undefined;
    service.getMyBooks().subscribe((value) => (result = value));
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([]);
    expect(result).toEqual({ entries: [], unavailableCount: 0 });
    http.expectNone((req) => req.url.includes('/api/books'));
  });
  it('does not request any library without session identity', () => {
    localStorage.removeItem('userId');
    let error: unknown;
    service.getMyBooks().subscribe({ error: (value) => (error = value) });
    expect(error).toBeInstanceOf(LibrarySessionError);
    http.expectNone(() => true);
  });
  it('preserves existing status and progress when saving an already saved book', () => {
    let result: ReadingStatus | undefined;
    service.saveBook('saved-book').subscribe((value) => (result = value));
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([status]);
    http.expectNone((req) => req.method === 'POST' || req.method === 'PUT');
    expect(result?.status).toBe('IN_PROGRESS');
    expect(result?.progressValue).toBe(40);
  });
  it('saves with prefetched statuses without waiting for another library request', () => {
    let result: ReadingStatus | undefined;
    service.saveBookWithKnownStatuses('new-book', 'WANT_TO_READ', []).subscribe((value) => (result = value));
    http.expectNone((req) => req.url.includes('/api/reading-statuses/user/'));
    const request = http.expectOne('http://localhost:8080/api/reading-statuses');
    request.flush({ ...status, bookId: 'new-book', status: 'WANT_TO_READ' });
    expect(result?.bookId).toBe('new-book');
  });
  it.each(['WANT_TO_READ', 'IN_PROGRESS', 'FINISHED'] as const)(
    'saves books and stories with progress consistent with the chosen state %s',
    (selected) => {
      for (const kind of ['book', 'story'] as const) {
        const request =
          kind === 'book'
            ? service.saveBook('new-content', selected)
            : service.saveStory('new-content', selected);
        request.subscribe();
        http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([]);
        const post = http.expectOne('http://localhost:8080/api/reading-statuses');
        expect(post.request.body).toEqual({
          bookId: kind === 'book' ? 'new-content' : null,
          storyId: kind === 'story' ? 'new-content' : null,
          status: selected,
          startedAt: null,
          finishedAt: null,
          progressType: selected === 'FINISHED' ? 'PERCENTAGE' : null,
          progressValue: selected === 'FINISHED' ? 100 : null,
          progressTotal: null,
        });
        post.flush({ ...status, status: selected });
      }
    },
  );
  it('returns the existing book state even when a different initial state was selected', () => {
    service.saveBook('saved-book', 'FINISHED').subscribe((value) => expect(value).toEqual(status));
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([status]);
    http.expectNone((request) => request.method === 'POST' || request.method === 'PUT');
  });
  it('saves a new book for the authenticated user as WANT_TO_READ without inventing progress', () => {
    service.saveBook('new-book').subscribe();
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([]);
    const req = http.expectOne('http://localhost:8080/api/reading-statuses');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      bookId: 'new-book',
      storyId: null,
      status: 'WANT_TO_READ',
      startedAt: null,
      finishedAt: null,
      progressType: null,
      progressValue: null,
      progressTotal: null,
    });
    expect(req.request.headers.get('Authorization')).toBe('Bearer session-token');
    req.flush({ ...status, bookId: 'new-book', status: 'WANT_TO_READ' });
  });
  it('continues showing available saved books when one was removed from the catalog', () => {
    let result: LibraryResult | undefined;
    service.getMyBooks().subscribe((value) => (result = value));
    http
      .expectOne('http://localhost:8080/api/reading-statuses/user/' + userId)
      .flush([status, { ...status, bookId: 'gone-book' }]);
    http
      .expectOne('http://localhost:8080/api/books/saved-book')
      .flush({ idExternal: 'saved-book', title: 'Saved book' });
    http
      .expectOne('http://localhost:8080/api/books/gone-book')
      .flush({}, { status: 404, statusText: 'Not Found' });
    expect(result?.entries).toHaveLength(1);
    expect(result?.unavailableCount).toBe(1);
  });
  it('reports a permission error rather than treating it as an empty personal shelf', () => {
    let error: { status: number } | undefined;
    service.getMyBooks().subscribe({ error: (value) => (error = value) });
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([status]);
    http
      .expectOne('http://localhost:8080/api/books/saved-book')
      .flush({}, { status: 403, statusText: 'Forbidden' });
    expect(error?.status).toBe(403);
  });
  it('finishes the existing reading at 100 percent while preserving dates and association', () => {
    const reading = { ...status, startedAt: '2026-10-01T10:00:00', finishedAt: null };
    service
      .updateStatus(reading, 'FINISHED')
      .subscribe((result) => expect(result.status).toBe('FINISHED'));
    const request = http.expectOne('http://localhost:8080/api/reading-statuses/reading-id');
    expect(request.request.method).toBe('PUT');
    expect(request.request.headers.get('Authorization')).toBe('Bearer session-token');
    expect(request.request.body).toEqual({
      bookId: 'saved-book',
      storyId: null,
      status: 'FINISHED',
      startedAt: reading.startedAt,
      finishedAt: null,
      progressType: 'PERCENTAGE',
      progressValue: 100,
      progressTotal: null,
    });
    request.flush({ ...reading, status: 'FINISHED' });
  });
  it('does not update someone else’s reading record or update without a session', () => {
    service
      .updateStatus({ ...status, userId: 'another-user' }, 'FINISHED')
      .subscribe({ error: (error) => expect(error).toBeInstanceOf(LibrarySessionError) });
    localStorage.removeItem('userId');
    service
      .updateStatus(status, 'FINISHED')
      .subscribe({ error: (error) => expect(error).toBeInstanceOf(LibrarySessionError) });
    http.expectNone(() => true);
  });
  it('sends percentage progress with the current state and preserves reading dates', () => {
    const reading = {
      ...status,
      startedAt: '2026-10-01T10:00:00',
      finishedAt: '2026-10-25T10:00:00',
    };
    service.updateStatus(reading, 'RE_READING', 75).subscribe();
    const request = http.expectOne('http://localhost:8080/api/reading-statuses/reading-id');
    expect(request.request.body).toEqual({
      bookId: reading.bookId,
      storyId: null,
      status: 'RE_READING',
      progressType: 'PERCENTAGE',
      progressValue: 75,
      progressTotal: null,
      startedAt: reading.startedAt,
      finishedAt: reading.finishedAt,
    });
    request.flush({ ...reading, status: 'RE_READING', progressValue: 75 });
  });
  it.each([0, null])(
    'clears progress with %s using the null pair accepted by the backend',
    (value) => {
      service.updateStatus(status, 'IN_PROGRESS', value).subscribe();
      const request = http.expectOne('http://localhost:8080/api/reading-statuses/reading-id');
      expect(request.request.body.progressType).toBeNull();
      expect(request.request.body.progressValue).toBeNull();
      request.flush({ ...status, progressType: null, progressValue: null });
    },
  );
  it.each([-1, 101, 4.5, NaN, Infinity])(
    'does not send invalid percentage %s to the backend',
    (value) => {
      let error: unknown;
      service
        .updateStatus(status, 'IN_PROGRESS', value)
        .subscribe({ error: (err) => (error = err) });
      expect(error).toBeInstanceOf(RangeError);
      http.expectNone(() => true);
    },
  );
  it('preserves chapter progress when no new percentage was provided', () => {
    service
      .updateStatus(
        { ...status, progressType: 'CHAPTER', progressValue: 4, progressTotal: 12 },
        'IN_PROGRESS',
      )
      .subscribe();
    const request = http.expectOne('http://localhost:8080/api/reading-statuses/reading-id');
    expect(request.request.body.progressType).toBe('CHAPTER');
    expect(request.request.body.progressValue).toBe(4);
    expect(request.request.body.progressTotal).toBe(12);
    request.flush(status);
  });
  it.each(['WANT_TO_READ', 'FINISHED', 'ABANDONED'] as const)(
    'does not assign a new percentage to %s',
    (state) => {
      let error: unknown;
      service.updateStatus(status, state, 50).subscribe({ error: (err) => (error = err) });
      expect(error).toBeInstanceOf(RangeError);
      http.expectNone(() => true);
    },
  );
  it('clears progress when returning to want-to-read, and starts rereading without carrying completion', () => {
    for (const target of ['WANT_TO_READ', 'RE_READING', 'IN_PROGRESS'] as const) {
      service
        .updateStatus({ ...status, status: 'FINISHED', progressValue: 100 }, target)
        .subscribe();
      const request = http.expectOne('http://localhost:8080/api/reading-statuses/reading-id');
      expect(request.request.body.status).toBe(target);
      expect(request.request.body.progressType).toBeNull();
      expect(request.request.body.progressValue).toBeNull();
      expect(request.request.body.progressTotal).toBeNull();
      request.flush({ ...status, status: target, progressType: null, progressValue: null });
    }
  });
  it('does not send 100 percent while the reading is still in progress', () => {
    service.updateStatus(status, 'IN_PROGRESS', 100).subscribe({
      error: (error) => expect(error).toBeInstanceOf(RangeError),
    });
    http.expectNone(() => true);
  });
  it('clears a book chapter total when switching to percentage progress', () => {
    service
      .updateStatus(
        { ...status, progressType: 'CHAPTER', progressValue: 4, progressTotal: 12 },
        'IN_PROGRESS',
        50,
      )
      .subscribe();
    const request = http.expectOne('http://localhost:8080/api/reading-statuses/reading-id');
    expect(request.request.body.progressType).toBe('PERCENTAGE');
    expect(request.request.body.progressValue).toBe(50);
    expect(request.request.body.progressTotal).toBeNull();
    request.flush(status);
  });
  it('loads only personal saved books and stories and keeps them separate', () => {
    let result: LibraryResult | undefined;
    service.getMyLibrary().subscribe((value) => (result = value));
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([
      status,
      {
        ...status,
        idExternal: 'story-reading',
        bookId: null,
        storyId: 'story-id',
        progressType: 'CHAPTER',
        progressValue: 3,
      },
      { ...status, userId: 'other', bookId: null, storyId: 'private-story' },
    ]);
    http
      .expectOne('http://localhost:8080/api/books/saved-book')
      .flush({ idExternal: 'saved-book', title: 'Libro' });
    http
      .expectOne('http://localhost:8080/api/stories/story-id')
      .flush({ idExternal: 'story-id', title: 'Historia' });
    http.expectNone('http://localhost:8080/api/stories/private-story');
    http.expectNone('http://localhost:8080/api/stories');
    expect(result?.entries.map((entry) => entry.book.title)).toEqual(['Libro']);
    expect(result?.stories?.map((entry) => entry.story.title)).toEqual(['Historia']);
    expect(result?.stories?.[0].reading.progressValue).toBe(3);
  });
  it('keeps available books visible when a saved story is unavailable or restricted', () => {
    let result: LibraryResult | undefined;
    service.getMyLibrary().subscribe((value) => (result = value));
    http
      .expectOne('http://localhost:8080/api/reading-statuses/user/' + userId)
      .flush([
        status,
        { ...status, bookId: null, storyId: 'removed' },
        { ...status, bookId: null, storyId: 'premium' },
      ]);
    http
      .expectOne('http://localhost:8080/api/books/saved-book')
      .flush({ idExternal: 'saved-book', title: 'Libro' });
    http
      .expectOne('http://localhost:8080/api/stories/removed')
      .flush({}, { status: 404, statusText: 'Not Found' });
    http
      .expectOne('http://localhost:8080/api/stories/premium')
      .flush({}, { status: 403, statusText: 'Forbidden' });
    expect(result?.entries).toHaveLength(1);
    expect(result?.stories).toEqual([]);
    expect(result?.unavailableCount).toBe(1);
    expect(result?.restrictedCount).toBe(1);
  });
  it.each([401, 500])('does not hide a story request failure with status %s', (code) => {
    let error: HttpErrorResponse | undefined;
    service.getMyLibrary().subscribe({ error: (value) => (error = value) });
    http
      .expectOne('http://localhost:8080/api/reading-statuses/user/' + userId)
      .flush([{ ...status, bookId: null, storyId: 'story' }]);
    http
      .expectOne('http://localhost:8080/api/stories/story')
      .flush({}, { status: code, statusText: 'Error' });
    expect(error?.status).toBe(code);
  });
  it('saves a story without inventing progress and preserves an existing reading record', () => {
    service.saveStory('new-story').subscribe();
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([]);
    const request = http.expectOne('http://localhost:8080/api/reading-statuses');
    expect(request.request.body).toEqual({
      bookId: null,
      storyId: 'new-story',
      status: 'WANT_TO_READ',
      startedAt: null,
      finishedAt: null,
      progressType: null,
      progressValue: null,
      progressTotal: null,
    });
    request.flush({ ...status, bookId: null, storyId: 'new-story' });
    service.saveStory('new-story').subscribe((reading) => expect(reading.progressValue).toBe(4));
    http.expectOne('http://localhost:8080/api/reading-statuses/user/' + userId).flush([
      {
        ...status,
        bookId: null,
        storyId: 'new-story',
        progressType: 'CHAPTER',
        progressValue: 4,
      },
    ]);
    http.expectNone((request) => request.method === 'POST' || request.method === 'PUT');
  });
});
