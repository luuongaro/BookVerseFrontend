import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, forkJoin, map, of, switchMap } from 'rxjs';
import { API_URL } from '../../../../core/api/api.config';
import { UserService } from '../../../profile/services/user.service';
import { PageResponse } from '../../../stories/models/page-response';

type Category = 'WANT_TO_READ' | 'IN_PROGRESS' | 'FINISHED';
interface Entry { id: string; type: 'BOOK' | 'STORY'; title: string; author: string | null; status: string; }
@Component({
  selector: 'app-reader-library', imports: [RouterLink],
  templateUrl: './reader-library.html', styleUrl: './reader-library.css',
})
export class ReaderLibrary {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UserService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly id = signal('');
  readonly username = signal('');
  readonly category = signal<Category>('FINISHED');
  readonly page = signal<PageResponse<Entry> | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly kinds = ['BOOK', 'STORY'] as const;
  entriesFor(kind: 'BOOK' | 'STORY'): Entry[] { return this.page()?.content.filter(entry => entry.type === kind) ?? []; }
  readonly tabs: { id: Category; label: string }[] = [
    { id: 'WANT_TO_READ', label: 'Quiero leer' },
    { id: 'IN_PROGRESS', label: 'En curso' },
    { id: 'FINISHED', label: 'Finalizadas' },
  ];
  selectCategory(value: string): void {
    if (!this.tabs.some(tab => tab.id === value)) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { estado: value } });
  }
  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(
      map(([params, query]) => {
        const rawCategory = query.get('estado');
        const category: Category = rawCategory === 'WANT_TO_READ' || rawCategory === 'IN_PROGRESS' ? rawCategory : 'FINISHED';
        const rawPage = Number(query.get('pagina'));
        return { id: params.get('id') ?? '', category, page: Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 0 };
      }),
      switchMap(({ id, category, page }) => {
        this.id.set(id); this.category.set(category); this.loading.set(true); this.error.set(false); this.page.set(null);
        return forkJoin({
          profile: this.users.getProfile(id).pipe(catchError(() => of(null))),
          library: this.http.get<PageResponse<Entry>>(`${API_URL}/users/profiles/${encodeURIComponent(id)}/library`, { params: { category, page } }),
        }).pipe(catchError(() => of(null)));
      }), takeUntilDestroyed(this.destroyRef),
    ).subscribe(result => {
      this.loading.set(false);
      if (!result) { this.error.set(true); return; }
      this.username.set(result.profile?.username ?? ''); this.page.set(result.library);
    });
  }
}
