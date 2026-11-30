import { CommonModule } from '@angular/common';

import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  HostListener,
  inject,
  OnInit,
  signal,
  ViewChild,
  viewChild,
} from '@angular/core';

import {
  ActivatedRoute,
  Router,
  RouterModule,
} from '@angular/router';

import { finalize, Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { apiError } from '../../../../core/api/api.config';



import { ChapterResponse } from '../../models/chapter-response';
import { ChapterService } from '../../services/chapter.service';
import { StoryDetailResponse } from '../../models/story-detail-response';
import { StoryService } from '../../services/story.services';

import { UserService } from '../../../profile/services/user.service';

import { ReadingStatusRequest } from '../../models/reading-status-request';
import { ReadingStatusResponse } from '../../models/reading-status-response';
import { ReadingStatusService } from '../../services/reading-status.service';
import {
  isFreeStoryLimitError,
  isPremiumStoryAccessError,
  isPremiumStoryPlanError,
} from '../../services/reading-status-errors';
import { PremiumUpgradeDialog } from '../../../subscriptions/components/premium-upgrade-dialog/premium-upgrade-dialog';

@Component({
  selector: 'app-chapter-reader',
  standalone: true,
  imports: [CommonModule, RouterModule, PremiumUpgradeDialog],
  templateUrl: './chapter-reader.html',
  styleUrl: './chapter-reader.css'
})
export class ChapterReader implements OnInit {

  @ViewChild('pageWindow')
  private pageWindow?: ElementRef<HTMLDivElement>;

  readonly premiumDialog = viewChild.required(PremiumUpgradeDialog);

  readonly currentPage = signal(0);
  readonly totalPages = signal(1);
  readonly pageTurn = signal<'next' | 'previous' | null>(null);

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly writing = this.route.snapshot.data['writing'] === true;
  readonly section = this.writing ? '/writer' : '/stories';
  private readonly destroyRef = inject(DestroyRef);
  private chapterRequest?: Subscription;
  private storyRequest?: Subscription;

  private readonly chapterService = inject(ChapterService);

  private readonly storyService = inject(StoryService);  

  private readonly readingStatusService = inject(ReadingStatusService);

  private readonly userService = inject(UserService);

  readonly storyId =  signal<string | null>(null);

  readonly chapterId = signal<string | null>(null);

  readonly chapter = signal<ChapterResponse | null>(null);

  readonly isLoading = signal(false);

  readonly errorMessage = signal<string | null>(null);

  readonly bookmarked = signal(false);

  readonly story = signal<StoryDetailResponse | null>(null);

  readonly readingStatus =
  signal<ReadingStatusResponse | null>(null);

  readonly isSavingProgress = signal(false);

  readonly progressMessage = signal<string | null>(null);

  readonly progressError = signal<string | null>(null);

  readonly premiumDialogHeading = signal('¡Tu próxima lectura te espera!');
  readonly premiumDialogDescription = signal(
    'Con el plan Gratis podés guardar el progreso de hasta 3 historias activas. Si querés registrar el avance de esta historia también, cambiá a Premium.',
  );
  readonly premiumDialogSecondaryLabel = signal(
    'Seguir leyendo sin guardar el progreso',
  );
  private premiumDialogContext: 'story' | 'limit' = 'limit';

  readonly previousChapter = computed(() => {

  const currentStory = this.story();
  const currentChapter = this.chapter();

  if (!currentStory || !currentChapter) {
    return null;
  }

  const currentIndex =
    currentStory.chapters.findIndex(
      chapter =>
        chapter.idExternal ===
        currentChapter.idExternal
    );

  if (currentIndex <= 0) {
    return null;
  }

  return currentStory.chapters[
    currentIndex - 1
  ];
});

readonly nextChapter = computed(() => {

  const currentStory = this.story();
  const currentChapter = this.chapter();

  if (!currentStory || !currentChapter) {
    return null;
  }

  const currentIndex =
    currentStory.chapters.findIndex(
      chapter =>
        chapter.idExternal ===
        currentChapter.idExternal
    );

  if (
    currentIndex === -1 ||
    currentIndex >=
      currentStory.chapters.length - 1
  ) {
    return null;
  }

  return currentStory.chapters[
    currentIndex + 1
  ];
});

readonly isLastPublishedChapter = computed(() => {
  const currentStory = this.story();
  const currentChapter = this.chapter();

  if (!currentStory || !currentChapter || !currentChapter.published) {
    return false;
  }

  const publishedChapters = currentStory.chapters
    .filter((chapter) => chapter.published)
    .sort((a, b) => a.chapterNumber - b.chapterNumber);

  const lastPublishedChapter =
    publishedChapters[publishedChapters.length - 1];

  return lastPublishedChapter?.idExternal === currentChapter.idExternal;
});

ngOnInit(): void {

this.userService.loadCurrentUser().subscribe({
  error: () => {
    this.progressError.set(
      'No pudimos identificar tu progreso de lectura.'
    );
  }
});
  this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
    this.chapterRequest?.unsubscribe();
    this.storyRequest?.unsubscribe();
    this.story.set(null);
    this.chapter.set(null);
    this.errorMessage.set(null);
    this.isLoading.set(false);

    const storyId =
      params.get('id');

    const chapterId =
      params.get('chapterId');

    this.storyId.set(storyId);
    this.chapterId.set(chapterId);

    if (!storyId || !chapterId) {

      this.errorMessage.set(
        'No pudimos identificar el capítulo.'
      );

      return;
    }

    this.loadStory(storyId);
    this.loadChapter(chapterId);

  });
}

  retry(): void {
    const storyId = this.storyId();
    const chapterId = this.chapterId();
    if (storyId && chapterId) { this.loadStory(storyId); this.loadChapter(chapterId); }
  }

  private loadChapter(chapterId: string): void {
    const storyId = this.storyId();
    this.chapterRequest?.unsubscribe();
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.chapter.set(null);
    this.chapterRequest = this.chapterService.getById(chapterId)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: chapter => {
          this.isLoading.set(false);
          if (chapter.storyId !== storyId) {
            this.errorMessage.set('El capítulo no pertenece a esta historia.');
            return;
          }
          if (!this.writing && !chapter.published) {
            this.errorMessage.set('Este capítulo todavía no está publicado.');
            return;
          }
          this.chapter.set(chapter);
          this.currentPage.set(0);
          this.totalPages.set(1);

          requestAnimationFrame(() => this.recalculatePages());

          if (!this.writing) this.registerReadingProgress(chapter);
        },
        error: error => {
          this.isLoading.set(false);

          if (!this.writing && isPremiumStoryAccessError(error)) {
            this.errorMessage.set(
              'Esta historia y sus capítulos están disponibles con Premium.',
            );
            this.openPremiumDialog('story');
            return;
          }

          this.errorMessage.set(apiError(error));
        }
      });
  }

  private openPremiumDialog(context: 'story' | 'limit'): void {
    this.premiumDialogContext = context;

    if (context === 'story') {
      this.premiumDialogHeading.set('Esta historia es Premium');
      this.premiumDialogDescription.set(
        'El plan Gratis permite leer historias gratuitas. Para acceder a esta historia y sus capítulos, cambiá a Premium.',
      );
      this.premiumDialogSecondaryLabel.set('Volver a historias gratuitas');
    } else {
      this.premiumDialogHeading.set('¡Tu próxima lectura te espera!');
      this.premiumDialogDescription.set(
        'Con el plan Gratis podés guardar el progreso de hasta 3 historias activas. Si querés registrar el avance de esta historia también, cambiá a Premium.',
      );
      this.premiumDialogSecondaryLabel.set(
        'Seguir leyendo sin guardar el progreso',
      );
    }

    this.premiumDialog().open();
  }

  onPremiumDialogDismissed(): void {
    if (this.premiumDialogContext === 'story') {
      void this.router.navigate(['/stories']);
    }
  }

  private recalculatePages(): void {
    const viewport = this.pageWindow?.nativeElement;
    if (!viewport) return;

    const pageWidth = viewport.clientWidth;
    if (pageWidth <= 0) return;

    viewport.style.setProperty('--reader-page-width', `${pageWidth}px`);

    requestAnimationFrame(() => {
      const currentViewport = this.pageWindow?.nativeElement;
      if (!currentViewport || currentViewport.clientWidth <= 0) return;

      const width = currentViewport.clientWidth;
      const pages = Math.max(
        1,
        Math.ceil(currentViewport.scrollWidth / width),
      );

      this.totalPages.set(pages);
      this.currentPage.update((page) => Math.min(page, pages - 1));

      currentViewport.scrollTo({
        left: this.currentPage() * width,
        behavior: 'auto',
      });
    });
  }

  turnPage(direction: -1 | 1): void {
    const nextPage = this.currentPage() + direction;

    if (nextPage < 0 || nextPage >= this.totalPages()) {
      return;
    }

    const viewport = this.pageWindow?.nativeElement;

    if (!viewport) {
      return;
    }

    this.currentPage.set(nextPage);
    this.pageTurn.set(direction > 0 ? 'next' : 'previous');

    viewport.scrollTo({
      left: nextPage * viewport.clientWidth,
      behavior: 'smooth',
    });

    window.setTimeout(() => this.pageTurn.set(null), 450);
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    requestAnimationFrame(() => this.recalculatePages());
  }

  private loadStory(storyId: string): void {
    this.storyRequest?.unsubscribe();
    this.storyRequest = this.storyService.getById(storyId)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: story => { this.story.set(this.writing ? story : {
          ...story,
          chapters: story.chapters.filter(chapter => chapter.published),
          chaptersCount: story.chapters.filter(chapter => chapter.published).length,
        }); },
        error: error => { this.errorMessage.set(apiError(error)); }
      });
  }

  toggleBookmark(): void {
    this.bookmarked.update(
      current => !current
    );
  }

private registerReadingProgress(
  chapter: ChapterResponse
): void {

  const currentStoryId =
    this.storyId();

  const currentUser =
    this.userService.currentUser();

  if (!currentStoryId || !currentUser) {
    return;
  }

  const userId =
    currentUser.idExternal;

  if (!userId) {
    this.progressError.set(
      'No pudimos identificar al usuario actual.'
    );

    return;
  }

  this.isSavingProgress.set(true);
  this.progressError.set(null);
  this.progressMessage.set(null);

  this.readingStatusService
    .getByUser(userId)
    .subscribe({

      next: statuses => {

        const existingStatus =
          statuses.find(
            status =>
              status.storyId === currentStoryId
          );

        this.saveReadingProgress(
          chapter,
          existingStatus ?? null
        );
      },

      error: () => {
        this.isSavingProgress.set(false);

        this.progressError.set(
          'El capítulo cargó, pero no pudimos consultar tu progreso.'
        );
      }

    });
}

private saveReadingProgress(
  chapter: ChapterResponse,
  existingStatus: ReadingStatusResponse | null
): void {

  const currentStoryId =
    this.storyId();

  if (!currentStoryId) {
    this.isSavingProgress.set(false);
    return;
  }

  if (existingStatus?.status === 'FINISHED') {
    this.readingStatus.set(existingStatus);
    this.isSavingProgress.set(false);

    this.progressMessage.set(
      'Esta historia ya figura como finalizada.'
    );

    return;
  }

  const previousProgress =
    existingStatus?.progressType === 'CHAPTER'
      ? existingStatus.progressValue ?? 0
      : 0;

  const progressValue =
    Math.max(
      previousProgress,
      chapter.chapterNumber
    );

  const request: ReadingStatusRequest = {
    bookId: null,
    storyId: currentStoryId,
    status: existingStatus?.status === 'RE_READING' ? 'RE_READING' : 'IN_PROGRESS',
    startedAt:
      existingStatus?.startedAt
        ?? this.currentLocalDateTime(),
    finishedAt: null,
    progressType: 'CHAPTER',
    progressValue
  };

  const operation$ =
    existingStatus
      ? this.readingStatusService.update(
          existingStatus.idExternal,
          request
        )
      : this.readingStatusService.create(
          request
        );

  operation$
    .pipe(
      finalize(() => {
        this.isSavingProgress.set(false);
      })
    )
    .subscribe({

      next: savedStatus => {
        this.readingStatus.set(savedStatus);

        this.progressMessage.set(
          `Progreso guardado en el capítulo ${progressValue}.`
        );
      },

      error: error => {
        if (isFreeStoryLimitError(error)) {
          this.progressError.set(null);
          this.openPremiumDialog('limit');
          return;
        }

        if (isPremiumStoryPlanError(error)) {
          this.progressError.set(null);
          this.openPremiumDialog('story');
          return;
        }

        this.progressError.set(
          isPremiumStoryPlanError(error)
            ? 'Tu plan actual no permite guardar el progreso de historias Premium.'
            : 'El capítulo cargó, pero no pudimos guardar tu progreso.'
        );
      }

    });
}

    private currentLocalDateTime(): string {

  const now = new Date();

  const offsetInMilliseconds =
    now.getTimezoneOffset() * 60_000;

  return new Date(
    now.getTime() - offsetInMilliseconds
  )
    .toISOString()
    .slice(0, 19);
}


}
