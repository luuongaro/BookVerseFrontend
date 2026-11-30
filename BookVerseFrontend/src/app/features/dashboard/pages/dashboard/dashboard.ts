import { UserAvatar } from '../../../../shared/components/user-avatar/user-avatar';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectorRef, Component, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { BooksService } from '../../../books/services/books.service';
import { GroupGoal } from '../../../groups/models/group-goal.model';
import { GroupGoalsService } from '../../../groups/services/group-goals.service';
import { GroupProgress } from '../../../groups/models/group-progress.model';
import { GroupProgressService } from '../../../groups/services/group-progress.service';
import {
  GroupReadingCycle,
  ReadingGroup,
} from '../../../groups/models/reading-group.model';
import { GroupMembersService } from '../../../groups/services/group-members.service';
import { ReadingGroupsService } from '../../../groups/services/reading-groups.service';
import { UserService } from '../../../profile/services/user.service';
import { StoryService } from '../../../stories/services/story.services';
import { getCoverPaletteIndex } from '../../../../shared/utils/cover-palette';

interface DashboardGroupCard {
  group: ReadingGroup;
  memberCount: number;
  cycle: GroupReadingCycle | null;
  title: string | null;
  coverUrl: string | null;
  activeGoal: GroupGoal | null;
  progress: GroupProgress | null;
}

@Component({
  imports: [UserAvatar, DatePipe, DecimalPipe, RouterLink],
  selector: 'app-dashboard',
  styleUrl: './dashboard.css',
  templateUrl: './dashboard.html',
})
export class Dashboard implements OnInit {
  private readonly userService = inject(UserService);
  private readonly groupMembersService = inject(GroupMembersService);
  private readonly readingGroupsService = inject(ReadingGroupsService);
  private readonly booksService = inject(BooksService);
  private readonly groupGoalsService = inject(GroupGoalsService);
  private readonly groupProgressService = inject(GroupProgressService);
  private readonly storyService = inject(StoryService);
  private readonly changeDetector = inject(ChangeDetectorRef);

  groupCards: DashboardGroupCard[] = [];
  isLoadingGroups = true;
  groupsError = '';

  get groupCount(): number {
    return this.groupCards.length;
  }

  coverPaletteIndex(groupId: string): number {
    return getCoverPaletteIndex(groupId);
  }

  goalCompletionPercent(card: DashboardGroupCard): number {
    const progress = card.progress;

    if (!progress || progress.targetProgress <= 0) {
      return 0;
    }

    if (progress.achieved) {
      return 100;
    }

    return Math.min(
      100,
      Math.max(
        0,
        (progress.currentProgress / progress.targetProgress) * 100,
      ),
    );
  }

  ngOnInit(): void {
    this.loadUserGroups();
  }

  get userName(): string {
    return this.userService.currentUser()?.username ?? 'lector';
  }

  get fullName(): string {
    return this.userService.currentUser()?.username ?? 'Usuario';
  }

  logout(): void {
    this.userService.logout();
  }

  private loadUserGroups(): void {
    const userId =
      this.userService.currentUser()?.idExternal ??
      localStorage.getItem('userId');

    if (!userId) {
      this.isLoadingGroups = false;
      this.groupsError = 'No se encontró el usuario de la sesión.';
      return;
    }

    this.groupMembersService
      .getActiveByUser(userId)
      .pipe(
        switchMap((memberships) => {
          const groupIds = [
            ...new Set(memberships.map((membership) => membership.groupId)),
          ];

          if (groupIds.length === 0) {
            return of([] as ReadingGroup[]);
          }

          return forkJoin(
            groupIds.map((groupId) =>
              this.readingGroupsService
                .getById(groupId)
                .pipe(catchError(() => of(null))),
            ),
          ).pipe(
            map((groups) =>
              groups.filter(
                (group): group is ReadingGroup =>
                  group !== null && group.isActive,
              ),
            ),
          );
        }),
      )
      .subscribe({
        next: (groups) => {
          this.groupCards = groups.map((group) =>
            this.createInitialGroupCard(group),
          );
          this.isLoadingGroups = false;
          this.changeDetector.markForCheck();

          groups.forEach((group) => {
            this.loadDashboardGroupCard(group).subscribe({
              next: (card) => {
                this.groupCards = this.groupCards.map((currentCard) =>
                  currentCard.group.idExternal === group.idExternal
                    ? card
                    : currentCard,
                );
                this.changeDetector.markForCheck();
              },
              error: (error: unknown) => {
                console.error(
                  `Error al cargar la tarjeta del grupo ${group.idExternal}:`,
                  error,
                );
              },
            });
          });
        },
        error: (error: unknown) => {
          console.error('Error al cargar los grupos del usuario:', error);
          this.groupsError = 'No se pudieron cargar tus grupos de lectura.';
          this.isLoadingGroups = false;
          this.changeDetector.markForCheck();
        },
      });
  }

  private createInitialGroupCard(group: ReadingGroup): DashboardGroupCard {
    return {
      group,
      memberCount: 0,
      cycle: null,
      title: null,
      coverUrl: null,
      activeGoal: null,
      progress: null,
    };
  }

  private loadDashboardGroupCard(group: ReadingGroup) {
    return forkJoin({
      members: this.groupMembersService
        .getActiveByGroup(group.idExternal)
        .pipe(catchError(() => of([]))),
      cycles: this.readingGroupsService
        .getCycles(group.idExternal)
        .pipe(catchError(() => of([]))),
    }).pipe(
      switchMap(({ members, cycles }) => {
        const cycle =
          cycles.find((item) => item.status === 'ACTIVE') ??
          cycles.find((item) => item.status === 'PLANNED') ??
          null;

        if (!cycle) {
          return of({
            group,
            memberCount: members.length,
            cycle: null,
            title: null,
            coverUrl: null,
            activeGoal: null,
            progress: null,
          });
        }

        const bookRequest = cycle.bookId
          ? this.booksService
              .getById(cycle.bookId)
              .pipe(catchError(() => of(null)))
          : of(null);

        const storyRequest = cycle.storyId
          ? this.storyService
              .getById(cycle.storyId)
              .pipe(catchError(() => of(null)))
          : of(null);

        const goalRequest =
          cycle.status === 'ACTIVE'
            ? this.groupGoalsService
                .getActiveByCycle(group.idExternal, cycle.idExternal)
                .pipe(catchError(() => of(null)))
            : of(null);

        return forkJoin({
          book: bookRequest,
          story: storyRequest,
          goal: goalRequest,
        }).pipe(
          switchMap(({ book, story, goal }) => {
            const progressRequest =
              goal && cycle.status === 'ACTIVE'
                ? this.groupProgressService
                    .getByCycle(group.idExternal, cycle.idExternal)
                    .pipe(catchError(() => of(null)))
                : of(null);

            return progressRequest.pipe(
              map((progress) => ({
                group,
                memberCount: members.length,
                cycle,
                title: book?.title ?? story?.title ?? null,
                coverUrl: book?.thumbnailUrl ?? null,
                activeGoal: goal,
                progress,
              })),
            );
          }),
        );
      }),
    );
  }
}
