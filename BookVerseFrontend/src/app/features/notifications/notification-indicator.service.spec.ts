import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { ReadingGroupsService } from '../groups/services/reading-groups.service';
import { NotificationIndicatorService } from './notification-indicator.service';

describe('Notification indicator', () => {
  let service: NotificationIndicatorService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: ReadingGroupsService, useValue: { getCreatedByUser: () => of([]) } },
    ] });
    service = TestBed.inject(NotificationIndicatorService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it.each(['friends', 'groups', 'chapters'] as const)('shows pending %s using only the summary request', kind => {
    service.refresh('user').subscribe();
    http.expectOne(req => req.url.endsWith('/notifications/pending')).flush({friends: false, groups: false, chapters: false, [kind]: true});
    expect(service.hasPending()).toBe(true);
    service.reset();
    expect(service.hasPending()).toBe(false);
  });
  it('does not overwrite newer state with an older response', () => {
    service.refresh('user').subscribe();
    service.setFriends(0);
    http.expectOne(req => req.url.endsWith('/notifications/pending')).flush({friends: true, groups: false, chapters: false});
    expect(service.hasPending()).toBe(false);
  });
  it('keeps known state when the server fails', () => {
    service.setGroups(1);
    service.refresh('user').subscribe();
    http.expectOne(req => req.url.endsWith('/notifications/pending')).flush('error', {status: 500, statusText: 'Server error'});
    expect(service.hasPending()).toBe(true);
  });
  it('uses the old endpoints if the backend has not been updated yet', () => {
    service.refresh('user').subscribe();
    http.expectOne(req => req.url.endsWith('/notifications/pending')).flush('', {status: 404, statusText: 'Not found'});
    http.expectOne(req => req.url.endsWith('/chapter-notifications')).flush([]);
    http.expectOne(req => req.url.endsWith('/friendships/requests')).flush([{id: 'friend'}]);
    http.expectOne(req => req.url.endsWith('/membership-invitations/me')).flush([]);
    expect(service.hasPending()).toBe(true);
  });
});
