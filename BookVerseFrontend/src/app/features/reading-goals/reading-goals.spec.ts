import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ReadingGoals } from './reading-goals';
import { API_URL } from '../../core/api/api.config';

describe('Reading goals', () => {
  let component: ReadingGoals;
  let http: HttpTestingController;
  const goal = {year: new Date().getFullYear(), targetBooks: 20, completedBooks: 7, remainingBooks: 13, percentage: 35, expectedByToday: 8, differenceFromExpected: -1};
  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    component = TestBed.createComponent(ReadingGoals).componentInstance;
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.match(`${API_URL}/story-goals/${component.year}`).forEach(req => req.flush({eligible: false, year: component.year, target: null, completed: 0, remaining: 0, percentage: 0})); http.verify(); });
  it('creates a goal using the current year and shows the server progress', () => {
    component.ngOnInit(); http.expectOne(`${API_URL}/reading-goals`).flush([]);
    component.goalForm.setValue({targetBooks: 20}); component.saveGoal();
    const request = http.expectOne(`${API_URL}/reading-goals`);
    expect(request.request.method).toBe('POST'); expect(request.request.body).toEqual({year: goal.year, targetBooks: 20});
    request.flush(goal); expect(component.goal()?.percentage).toBe(35); expect(component.goal()?.remainingBooks).toBe(13);
  });
  it('updates an existing goal and blocks invalid values', () => {
    component.ngOnInit(); http.expectOne(`${API_URL}/reading-goals`).flush([goal]);
    component.goalForm.setValue({targetBooks: 0}); component.saveGoal(); http.expectNone(`${API_URL}/reading-goals/${goal.year}`);
    component.goalForm.setValue({targetBooks: 25}); component.saveGoal();
    const req = http.expectOne(`${API_URL}/reading-goals/${goal.year}`); expect(req.request.method).toBe('PUT'); req.flush({...goal, targetBooks: 25});
    expect(component.goal()?.targetBooks).toBe(25);
  });
  it('loads monthly recap and streak values from the backend', () => {
    component.selectTab('recap'); http.expectOne(req => req.url === `${API_URL}/reading-goals/recap/${component.year}/${component.today.getMonth()+1}` && req.params.get('page') === '0').flush({year: component.year, month: component.today.getMonth()+1, completedBooks: 1, books: {content: [{idExternal: 'id', title: 'Un libro', authors: ['Autora']}], number: 0, totalPages: 1, first: true, last: true}});
    expect(component.recap()?.books.content[0].title).toBe('Un libro');
    component.selectTab('streak'); http.expectOne(`${API_URL}/reading-goals/streak`).flush({currentStreak: 6, longestStreak: 18, totalActiveDays: 20, lastActivityDate: null});
    expect(component.streak()?.longestStreak).toBe(18);
  });
  it('validates the theme and dates and creates a stories challenge', () => {
    component.challengeForm.patchValue({title: 'Historias', challengeType: 'STORY_GENRE', theme: '', startDate: component.todayIso, endDate: component.todayIso});
    component.saveChallenge(); http.expectNone(`${API_URL}/reading-challenges`); expect(component.error()).toBeTruthy();
    component.challengeForm.patchValue({challengeType: 'BOOKVERSE_STORIES', theme: 'ignored'}); component.saveChallenge();
    const req = http.expectOne(`${API_URL}/reading-challenges`); expect(req.request.body.theme).toBeNull();
    req.flush({idExternal: 'new', title: 'Historias', target: 5, completed: 1, remaining: 4, percentage: 20}); expect(component.challenges().length).toBe(1);
  });
  it('loads available book categories and ignores an outdated response', () => {
    component.challengeForm.patchValue({challengeType: 'BOOK_CATEGORY'});
    component.loadThemes();
    const first = http.expectOne(req => req.url === `${API_URL}/reading-challenges/themes` && req.params.get('type') === 'BOOK_CATEGORY');
    component.challengeForm.patchValue({challengeType: 'STORY_GENRE'});
    component.loadThemes();
    http.expectOne(req => req.url === `${API_URL}/reading-challenges/themes` && req.params.get('type') === 'STORY_GENRE').flush(['Fantasía']);
    first.flush(['Fantasy']);
    expect(component.themes()).toEqual(['Fantasía']);
  });
  it('does not create a challenge starting in the past', () => {
    component.challengeForm.patchValue({title: 'Desafío', startDate: '2000-01-01', endDate: component.todayIso});
    component.saveChallenge();
    http.expectNone(`${API_URL}/reading-challenges`);
    expect(component.error()).toBeTruthy();
  });
  it('shows an error without replacing a goal when saving fails', () => {
    component.goal.set(goal); component.goalForm.setValue({targetBooks: 10}); component.saveGoal();
    http.expectOne(`${API_URL}/reading-goals/${goal.year}`).flush('', {status: 500, statusText: 'Error'});
    expect(component.goal()).toEqual(goal); expect(component.error()).toContain('No pudimos');
  });
  it('does not mistake a failed goal request for an empty goal', () => {
    component.loadGoal();
    http.expectOne(`${API_URL}/reading-goals`).flush('', {status: 500, statusText: 'Error'});
    expect(component.loadFailed()).toBe(true);
    expect(component.error()).toContain('No pudimos');
  });
  it('ignores a previous month response when a newer one has been requested', () => {
    component.selectedMonth.set(1); component.loadRecap();
    const oldRequest = http.expectOne(req => req.url === `${API_URL}/reading-goals/recap/${component.year}/1`);
    component.selectedMonth.set(2); component.loadRecap();
    http.expectOne(req => req.url === `${API_URL}/reading-goals/recap/${component.year}/2`).flush({year: component.year, month: 2, completedBooks: 0, books: {content: [], number: 0, totalPages: 0, first: true, last: true}});
    oldRequest.flush({year: component.year, month: 1, completedBooks: 1, books: {content: [], number: 0, totalPages: 0, first: true, last: true}});
    expect(component.recap()?.month).toBe(2);
  });
  it('requests the next recap page and resets to the first page for a new month', () => {
    component.loadRecap();
    const url = `${API_URL}/reading-goals/recap/${component.year}/${component.selectedMonth()}`;
    http.expectOne(req => req.url === url && req.params.get('page') === '0')
      .flush({year: component.year, month: component.selectedMonth(), completedBooks: 13, books: {content: [], number: 0, totalPages: 2, first: true, last: false}});
    component.changeRecapPage(1);
    http.expectOne(req => req.url === url && req.params.get('page') === '1')
      .flush({year: component.year, month: component.selectedMonth(), completedBooks: 13, books: {content: [{idExternal: 'last', title: 'Último', authors: []}], number: 1, totalPages: 2, first: false, last: true}});
    expect(component.recap()?.books.content[0].title).toBe('Último');
    component.changeMonth({target: {value: '1'}} as unknown as Event);
    http.expectOne(req => req.url === `${API_URL}/reading-goals/recap/${component.year}/1` && req.params.get('page') === '0')
      .flush({year: component.year, month: 1, completedBooks: 0, books: {content: [], number: 0, totalPages: 0, first: true, last: true}});
  });

  it('preserves the selected recap month after loading', () => {
    const fixture = TestBed.createComponent(ReadingGoals);
    const instance = fixture.componentInstance;

    fixture.detectChanges();
    const requests = http.match(`${API_URL}/reading-goals`);
    expect(requests.length).toBeGreaterThan(0);
    requests.forEach(request => request.flush([]));

    instance.selectedMonth.set(1);
    instance.selectTab('recap');
    fixture.detectChanges();

    const response = (month: number) => ({
      year: instance.year,
      month,
      completedBooks: 0,
      books: {
        content: [],
        number: 0,
        totalPages: 0,
        first: true,
        last: true
      }
    });

    http.expectOne(req =>
      req.url === `${API_URL}/reading-goals/recap/${instance.year}/1`
    ).flush(response(1));

    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('1');

    select.value = '11';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('select')).toBe(select);
    expect(select.value).toBe('11');

    http.expectOne(req =>
      req.url === `${API_URL}/reading-goals/recap/${instance.year}/11`
    ).flush(response(11));

    fixture.detectChanges();

    expect(select.value).toBe('11');
    expect(instance.recap()?.month).toBe(11);
  });

  it('renders the server progress in the annual goal', () => {
    const fixture = TestBed.createComponent(ReadingGoals);
    fixture.detectChanges();
    const requests = http.match(`${API_URL}/reading-goals`);
    expect(requests.length).toBeGreaterThan(0);
    requests.forEach(request => request.flush([goal]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('35% completado');
    expect(fixture.nativeElement.textContent).toContain('13 por leer');
    expect(fixture.nativeElement.querySelector('progress').value).toBe(35);
  });
  it('distinguishes remaining books from the expected reading pace', () => {
    const fixture = TestBed.createComponent(ReadingGoals);
    fixture.detectChanges();
    http.match(`${API_URL}/reading-goals`).forEach(request => request.flush([{
      ...goal, targetBooks: 12, completedBooks: 2, remainingBooks: 10,
      percentage: 16.7, expectedByToday: 11, differenceFromExpected: -9
    }]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('10 por leer');
    expect(fixture.nativeElement.textContent).toContain('tu ritmo previsto es de 11 libros');
    expect(fixture.nativeElement.textContent).toContain('Llevás 9 menos');
  });

  it('offers a separate story goal only to readers with saved stories', () => {
    const fixture = TestBed.createComponent(ReadingGoals);
    fixture.detectChanges();
    http.match(`${API_URL}/reading-goals`).forEach(req => req.flush([]));
    http.match(`${API_URL}/story-goals/${fixture.componentInstance.year}`).forEach(req => req.flush({eligible: true, year: component.year, target: null, completed: 0, remaining: 0, percentage: 0}));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Una meta para tus historias');
    fixture.componentInstance.storyGoalForm.setValue({target: 12});
    fixture.componentInstance.saveStoryGoal();
    const req = http.expectOne(`${API_URL}/story-goals/${component.year}`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({target: 12});
    req.flush({eligible: true, year: component.year, target: 12, completed: 4, remaining: 8, percentage: 33.3});
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('8 por leer');
  });
  it('hides the story goal if the user has no stories in their library', () => {
    const fixture = TestBed.createComponent(ReadingGoals);
    fixture.detectChanges();
    http.match(`${API_URL}/reading-goals`).forEach(req => req.flush([]));
    http.match(`${API_URL}/story-goals/${component.year}`).forEach(req => req.flush({eligible: false, year: component.year, target: null, completed: 0, remaining: 0, percentage: 0}));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Una meta para tus historias');
  });

  it('shows both completions when the same book was read twice in one month', () => {
    const fixture = TestBed.createComponent(ReadingGoals);
    fixture.detectChanges();
    http.match(`${API_URL}/reading-goals`).forEach(req => req.flush([]));
    fixture.componentInstance.tab.set('recap');
    fixture.componentInstance.recap.set({year: component.year, month: 1, completedBooks: 2,
      books: {content: [{idExternal: 'book', title: 'Una novela', authors: []}, {idExternal: 'book', title: 'Una novela', authors: []}], number: 0, totalPages: 1, first: true, last: true}});
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.book-list li').length).toBe(2);
  });

});
