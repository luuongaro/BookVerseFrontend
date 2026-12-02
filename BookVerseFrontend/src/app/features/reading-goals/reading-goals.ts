import { Component, inject, OnInit, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe } from '@angular/common';
import { API_URL } from '../../core/api/api.config';

interface Goal { year: number; targetBooks: number; completedBooks: number; remainingBooks: number; percentage: number; expectedByToday: number; differenceFromExpected: number; }
interface StoryGoal { eligible: boolean; year: number; target: number | null; completed: number; remaining: number; percentage: number; }
interface Recap { year: number; month: number; completedBooks: number; books: {content: {idExternal: string; title: string; authors: string[] | null}[]; number: number; totalPages: number; first: boolean; last: boolean}; }
interface Streak { currentStreak: number; longestStreak: number; totalActiveDays: number; lastActivityDate: string | null; }
type ChallengeType = 'BOOK_CATEGORY' | 'STORY_GENRE' | 'BOOKVERSE_STORIES';
interface Challenge { idExternal: string; title: string; description: string | null; challengeType: ChallengeType; theme: string | null; target: number; completed: number; remaining: number; percentage: number; startDate: string; endDate: string; completedChallenge: boolean; }

@Component({ selector: 'app-reading-goals', imports: [ReactiveFormsModule, DatePipe, DecimalPipe], templateUrl: './reading-goals.html', styleUrls: ['./reading-goals.css'] })
export class ReadingGoals implements OnInit {
  private http = inject(HttpClient);
  private fb = inject(FormBuilder);
  private loadRevision = 0;
  readonly year = new Date().getFullYear();
  readonly today = new Date();
  readonly todayIso = [this.today.getFullYear(), String(this.today.getMonth() + 1).padStart(2, '0'), String(this.today.getDate()).padStart(2, '0')].join('-');
  readonly themes = signal<string[]>([]);
  readonly themesError = signal('');
  readonly tab = signal<'goal' | 'recap' | 'streak' | 'challenges'>('goal');
  readonly goal = signal<Goal | null>(null);
  readonly storyGoal = signal<StoryGoal | null>(null);
  readonly storyGoalError = signal('');
  readonly storyGoalSaving = signal(false);
  readonly storyGoalEditing = signal(false);
  storyGoalForm = this.fb.nonNullable.group({ target: [5, [Validators.required, Validators.min(1), Validators.pattern(/^[0-9]+$/)]] });
  readonly recap = signal<Recap | null>(null);
  readonly streak = signal<Streak | null>(null);
  readonly challenges = signal<Challenge[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly loadFailed = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);
  readonly creatingChallenge = signal(false);
  readonly recapPage = signal(0);
  readonly selectedMonth = signal(this.today.getMonth() + 1);
  readonly selectedYear = signal(this.year);
  readonly months = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  goalForm = this.fb.nonNullable.group({ targetBooks: [12, [Validators.required, Validators.min(1), Validators.pattern(/^[0-9]+$/)]] });
  challengeForm = this.fb.nonNullable.group({ title: ['', [Validators.required, Validators.maxLength(100)]], description: ['', Validators.maxLength(500)], challengeType: ['BOOKVERSE_STORIES' as ChallengeType], theme: ['', Validators.maxLength(80)], target: [5, [Validators.required, Validators.min(1), Validators.pattern(/^[0-9]+$/)]], startDate: [this.todayIso, Validators.required], endDate: [this.todayIso, Validators.required] });
  ngOnInit(): void { this.loadGoal(); this.loadStoryGoal(); }
  selectTab(tab: 'goal' | 'recap' | 'streak' | 'challenges'): void { this.tab.set(tab); this.error.set(''); if (tab === 'goal') { this.loadGoal(); this.loadStoryGoal(); } if (tab === 'recap') this.loadRecap(); if (tab === 'streak') this.loadStreak(); if (tab === 'challenges') this.loadChallenges(); }
  loadGoal(): void { const revision = ++this.loadRevision; this.loading.set(true); this.loadFailed.set(false); this.error.set(''); this.http.get<Goal[]>(`${API_URL}/reading-goals`).subscribe({next: goals => { if (revision !== this.loadRevision) return; const goal = goals.find(item => item.year === this.year) ?? null; this.goal.set(goal); if (goal) this.goalForm.patchValue({targetBooks: goal.targetBooks}); this.loading.set(false); }, error: () => { if (revision !== this.loadRevision) return; this.loadFailed.set(true); this.error.set('No pudimos cargar tu meta de lectura.'); this.loading.set(false); }}); }
  loadStoryGoal(): void {
    this.storyGoalError.set('');
    this.http.get<StoryGoal>(`${API_URL}/story-goals/${this.year}`).subscribe({next: value => {
      this.storyGoal.set(value);
      if (value.target !== null) this.storyGoalForm.patchValue({target: value.target});
    }, error: () => { this.storyGoal.set(null); this.storyGoalError.set('No pudimos cargar tu meta de historias.'); }});
  }
  saveStoryGoal(): void {
    if (this.storyGoalForm.invalid || this.storyGoalSaving()) { this.storyGoalForm.markAllAsTouched(); return; }
    this.storyGoalSaving.set(true); this.storyGoalError.set('');
    this.http.put<StoryGoal>(`${API_URL}/story-goals/${this.year}`, this.storyGoalForm.getRawValue()).subscribe({next: value => {
      this.storyGoal.set(value); this.storyGoalEditing.set(false); this.storyGoalSaving.set(false);
    }, error: () => { this.storyGoalError.set('No pudimos guardar tu meta de historias.'); this.storyGoalSaving.set(false); }});
  }
  saveGoal(): void { if (this.goalForm.invalid || this.saving()) { this.goalForm.markAllAsTouched(); return; } this.saving.set(true); this.error.set(''); const body = {year: this.year, targetBooks: this.goalForm.getRawValue().targetBooks}; const request = this.goal() ? this.http.put<Goal>(`${API_URL}/reading-goals/${this.year}`, body) : this.http.post<Goal>(`${API_URL}/reading-goals`, body); request.subscribe({next: goal => {this.goal.set(goal); this.editing.set(false); this.saving.set(false);}, error: () => {this.error.set('No pudimos guardar tu meta. Intentá de nuevo.'); this.saving.set(false);}}); }
  loadRecap(): void { const revision = ++this.loadRevision; this.loading.set(true); this.loadFailed.set(false); this.error.set(''); this.http.get<Recap>(`${API_URL}/reading-goals/recap/${this.selectedYear()}/${this.selectedMonth()}`, {params: {page: this.recapPage(), size: 12}}).subscribe({next: recap => {if (revision !== this.loadRevision) return; this.recap.set(recap); this.loading.set(false);}, error: () => {if (revision !== this.loadRevision) return; this.recap.set(null); this.loadFailed.set(true); this.error.set('No pudimos cargar tu resumen mensual.'); this.loading.set(false);}}); }
  changeMonth(event: Event): void { this.selectedMonth.set(Number((event.target as HTMLSelectElement).value)); this.recapPage.set(0); this.loadRecap(); }
  changeYear(event: Event): void { const value = Number((event.target as HTMLInputElement).value); if (Number.isInteger(value) && value >= 2026 && value <= 2100) {this.selectedYear.set(value); this.recapPage.set(0); this.loadRecap();} }
  changeRecapPage(page: number): void { if (page < 0 || page >= (this.recap()?.books.totalPages ?? 0)) return; this.recapPage.set(page); this.loadRecap(); }
  loadStreak(): void { const revision = ++this.loadRevision; this.loading.set(true); this.loadFailed.set(false); this.error.set(''); this.http.get<Streak>(`${API_URL}/reading-goals/streak`).subscribe({next: streak => {if (revision !== this.loadRevision) return; this.streak.set(streak); this.loading.set(false);}, error: () => {if (revision !== this.loadRevision) return; this.loadFailed.set(true); this.error.set('No pudimos cargar tu racha.'); this.loading.set(false);}}); }
  loadChallenges(): void { const revision = ++this.loadRevision; this.loading.set(true); this.loadFailed.set(false); this.error.set(''); this.http.get<Challenge[]>(`${API_URL}/reading-challenges`).subscribe({next: list => {if (revision !== this.loadRevision) return; this.challenges.set(list); this.loading.set(false);}, error: () => {if (revision !== this.loadRevision) return; this.loadFailed.set(true); this.error.set('No pudimos cargar tus desafíos.'); this.loading.set(false);}}); }
  loadThemes(): void { const type = this.challengeForm.controls.challengeType.value; this.themes.set([]); this.themesError.set(''); if (type === 'BOOKVERSE_STORIES') return; this.http.get<string[]>(`${API_URL}/reading-challenges/themes`, {params: {type}}).subscribe({next: values => { if (this.challengeForm.controls.challengeType.value === type) this.themes.set(values); }, error: () => { if (this.challengeForm.controls.challengeType.value === type) this.themesError.set('No pudimos cargar sugerencias; podés escribir una temática.'); }}); }
  saveChallenge(): void { const v = this.challengeForm.getRawValue(); if (this.saving()) return; if (this.challengeForm.invalid || !v.title.trim() || (v.challengeType !== 'BOOKVERSE_STORIES' && !v.theme.trim()) || v.startDate < this.todayIso || v.endDate < v.startDate) {this.challengeForm.markAllAsTouched(); this.error.set('Revisá el título, la temática, la cantidad y las fechas del desafío.'); return;} this.saving.set(true); this.error.set(''); this.http.post<Challenge>(`${API_URL}/reading-challenges`, {...v, title: v.title.trim(), description: v.description.trim() || null, theme: v.challengeType === 'BOOKVERSE_STORIES' ? null : v.theme.trim()}).subscribe({next: item => {this.challenges.update(items => [item, ...items]); this.creatingChallenge.set(false); this.saving.set(false);}, error: () => {this.error.set('No pudimos crear el desafío. Intentá de nuevo.'); this.saving.set(false);}}); }
  deleteChallenge(item: Challenge): void { if (this.saving() || !window.confirm(`¿Querés eliminar el desafío «${item.title}»?`)) return; this.saving.set(true); this.http.delete(`${API_URL}/reading-challenges/${item.idExternal}`).subscribe({next: () => {this.challenges.update(items => items.filter(i => i.idExternal !== item.idExternal)); this.saving.set(false);}, error: () => {this.error.set('No pudimos eliminar el desafío.'); this.saving.set(false);}}); }
}
