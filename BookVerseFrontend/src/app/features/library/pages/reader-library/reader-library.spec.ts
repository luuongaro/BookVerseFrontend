import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { UserService } from '../../../profile/services/user.service';
import { ReaderLibrary } from './reader-library';

describe('Biblioteca de otra persona', () => {
  it('carga el estado elegido y muestra solo enlaces de lectura', () => {
    const params = new BehaviorSubject(convertToParamMap({ id: 'reader' }));
    const query = new BehaviorSubject(convertToParamMap({ estado: 'IN_PROGRESS' }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      { provide: ActivatedRoute, useValue: { paramMap: params, queryParamMap: query } },
      { provide: UserService, useValue: { getProfile: () => of({ username: 'Yan' }) } },
    ] });
    const fixture = TestBed.createComponent(ReaderLibrary);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(req => req.url.endsWith('/users/profiles/reader/library') && req.params.get('category') === 'IN_PROGRESS')
      .flush({ content: [{ id: 'story', title: 'Una historia', type: 'STORY', author: 'Lu', status: 'RE_READING' }], totalElements: 1, totalPages: 1, number: 0, first: true, last: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('La biblioteca de @Yan');
    expect(fixture.nativeElement.textContent).toContain('Una historia');
    expect(fixture.nativeElement.querySelector('.book-spine').getAttribute('aria-label')).toBe('Una historia, por Lu');
    expect(fixture.nativeElement.querySelectorAll('button')).toHaveLength(0);
    const select = fixture.nativeElement.querySelector('#reader-library-filter') as HTMLSelectElement;
    expect(select.value).toBe('IN_PROGRESS');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    select.value = 'FINISHED';
    select.dispatchEvent(new Event('change'));
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { estado: 'FINISHED' } }));
    http.verify();
  });
});
