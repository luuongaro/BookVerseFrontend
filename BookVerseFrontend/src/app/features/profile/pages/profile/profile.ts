import { UserAvatar } from '../../../../shared/components/user-avatar/user-avatar';
import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  EMPTY,
  Observable,
  Subject,
  Subscription,
  catchError,
  combineLatest,
  expand,
  from,
  forkJoin,
  map,
  mergeMap,
  of,
  startWith,
  switchMap,
  tap,
  toArray,
} from 'rxjs';
import { GroupMember } from '../../../groups/models/group-member.model';
import { GroupMembersService } from '../../../groups/services/group-members.service';
import {
  DiscoveredGroup,
  ReadingGroupsService,
} from '../../../groups/services/reading-groups.service';
import { ReadingGroup } from '../../../groups/models/reading-group.model';
import { FavoriteStories } from '../../components/favorite-stories/favorite-stories';
import {
  AccountDeactivationRequest,
  AccountStoryAction,
} from '../../models/user.model';
import { UserProfile } from '../../models/user-profile.model';
import { PROFILE_COVERS } from '../../models/profile-covers';
import { PROFILE_AVATARS, profileAvatar } from '../../models/profile-avatars';
import { StoryResponse } from '../../../stories/models/story-response';
import { StoryService } from '../../../stories/services/story.services';
import { Review } from '../../../reviews/models/review.model';
import {
  ReviewWork,
  ReviewWorkService,
} from '../../../reviews/services/review-work.service';
import { UserService } from '../../services/user.service';
import { SendTip } from '../../../tips/components/send-tip/send-tip';
import { ProfileBadge } from '../../components/profile-badge/profile-badge';
import { FriendAction } from '../../components/friend-action/friend-action';
import {
  SubscriptionService,
  SubscriptionResponse,
} from '../../../subscriptions/services/subscription.service';

interface CreatorTransferOption {
  groupId: string;
  groupName: string;
  candidates: GroupMember[];
  selectedUsername: string;
  searchText: string;
  lookupFailed: boolean;
}

interface ProfileStoryCardItem {
  idExternal: string;
  title: string;
}

interface ProfileGroupCardItem {
  idExternal: string;
  name: string;
  memberCount: number | null;
}

interface ProfileReviewCardItem {
  review: Review;
  work: ReviewWork;
}

interface ProfileStoryPageResult {
  number: number;
  last: boolean;
  content: ProfileStoryCardItem[];
}

@Component({
  imports: [DatePipe, UserAvatar, RouterLink, FormsModule, FavoriteStories, SendTip, ProfileBadge, FriendAction],
  selector: 'app-profile',
  styleUrls: [
    './profile.css',
    './profile-settings.css',
    './profile-social.css',
  ],
  templateUrl: './profile.html',
})
export class Profile implements OnInit {
  readonly userService = inject(UserService);
  private readonly users = this.userService;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly groupsService = inject(ReadingGroupsService);
  private readonly membersService = inject(GroupMembersService);
  private readonly storyService = inject(StoryService);
  private readonly reviewWorkService = inject(ReviewWorkService);
  private readonly subscriptionService = inject(SubscriptionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private activityRequest?: Subscription;
  private appearanceRequest?: Subscription;
  private groupRequest?: Subscription;
  private subscriptionRequest?: Subscription;
  private profileStoriesRequest?: Subscription;
  private profileGroupsRequest?: Subscription;
  private profileReviewsRequest?: Subscription;
  private pendingProfileGroupOpen: ProfileGroupCardItem | null = null;
  private savedCoverIndex = 0;
  private savedAvatarIndex: number | null = null;
  readonly viewedUser = signal<UserProfile | null>(null);
  readonly isPublicView = signal(false);
  readonly isOwnProfile = computed(
    () => this.viewedUser()?.idExternal === localStorage.getItem('userId'),
  );
  readonly canEditProfile = computed(() => this.isOwnProfile() && !this.isPublicView());
  readonly loading = signal(true);
  readonly error = signal('');
  readonly activityError = signal('');
  readonly coverError = signal('');
  readonly savingCover = signal(false);
  readonly appearanceLoading = signal(true);
  readonly savingAvatar = signal(false);
  readonly avatarError = signal('');
  readonly editingUsername = signal(false);
  readonly savingUsername = signal(false);
  readonly usernameError = signal('');
  readonly settingsMenuOpen = signal(false);
  readonly settingsMode = signal<'username' | 'username-updated'>('username');
  readonly usernameMessage = signal('');
  usernameDraft = '';
  readonly readingCounts = signal({ wantToRead: '…', inProgress: '…', finished: '…' });
  readonly createdStoriesCount = signal('…');
  readonly activeGroupsCount = signal('…');
  readonly tipStoryId = signal<string | null>(null);
  readonly canSendTip = computed(() => !this.isOwnProfile() && !!this.tipStoryId());
  readonly groups = signal<ReadingGroup[]>([]);
  readonly showGroupPicker = signal(false);
  readonly groupsLoading = signal(false);
  readonly groupsError = signal('');
  readonly adding = signal(false);
  readonly groupMessage = signal('');
  readonly showDeactivationDialog = signal(false);
  readonly preparingDeactivation = signal(false);
  readonly deactivatingAccount = signal(false);
  readonly deactivationError = signal('');
  readonly storyAction = signal<AccountStoryAction>('KEEP');
  readonly activeGroupMemberships = signal<GroupMember[]>([]);
  readonly creatorTransferOptions = signal<CreatorTransferOption[]>([]);
  readonly ownStories = signal<StoryResponse[]>([]);
  readonly loadingOwnStories = signal(false);
  readonly ownStoriesError = signal('');
  readonly profileStories = signal<ProfileStoryCardItem[]>([]);
  readonly profileStoryIndex = signal(0);
  readonly profileStoriesLoading = signal(false);
  readonly profileStoriesError = signal('');
  readonly profileGroups = signal<ProfileGroupCardItem[]>([]);
  readonly profileGroupIndex = signal(0);
  readonly profileGroupsLoading = signal(false);
  readonly profileGroupsError = signal('');
  readonly profileReviews = signal<ProfileReviewCardItem[]>([]);
  readonly profileReviewIndex = signal(0);
  readonly profileReviewsLoading = signal(false);
  readonly profileReviewsError = signal('');
  readonly selectedProfileGroup = signal<DiscoveredGroup | null>(null);
  readonly profileGroupDialogLoading = signal(false);
  readonly profileGroupDialogError = signal('');
  readonly profileDiscoveryLoading = signal(false);
  readonly profileDiscoveryById = signal(
    new Map<string, DiscoveredGroup>(),
  );
  readonly requestingProfileGroupId = signal('');
  readonly profileGroupActionError = signal('');
  readonly openCreatorListGroupId = signal<string | null>(null);
  readonly currentSubscription = signal<SubscriptionResponse | null>(null);
  readonly subscriptionLoading = signal(false);
  readonly subscriptionError = signal('');
  readonly subscriptionMenuOpen = signal(false);
  readonly isOpeningPremiumCheckout = signal(false);
  readonly premiumCheckoutError = signal('');
  readonly showDowngradeConfirmation = signal(false);
  readonly isDowngrading = signal(false);
  readonly downgradeError = signal('');
  readonly synchronizingSubscription = signal(false);
  readonly subscriptionReturnMessage = signal('');
  readonly subscriptionReturnError = signal('');
  private subscriptionReturnHandled = false;
  private pendingDeactivationRequest: AccountDeactivationRequest | null = null;
  selectedGroupId = '';
  readonly covers = PROFILE_COVERS;
  readonly avatars = PROFILE_AVATARS;
  selectedCoverIndex = 0;
  selectedAvatarIndex: number | null = null;
  @ViewChild('coverPicker') coverPicker?: ElementRef<HTMLDialogElement>;
  @ViewChild('avatarPicker') avatarPicker?: ElementRef<HTMLDialogElement>;
  @ViewChild('subscriptionDialog')
  subscriptionDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('settingsDialog')
  settingsDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('deactivationDialog')
  deactivationDialog?: ElementRef<HTMLDialogElement>;
  @ViewChild('finalConfirmationDialog')
  finalConfirmationDialog?: ElementRef<HTMLDialogElement>;

  get profile() {
    const ownUser = this.canEditProfile() ? this.users.currentUser() : null;
    const username = this.viewedUser()?.username?.trim() || 'Usuario';
    return {
      name: username,
      username: `@${username}`,
      email: ownUser?.email ?? '',
      accountStatus: ownUser?.status === 'ACTIVE' ? 'ACTIVA' : 'INACTIVA',
    };
  }
  get roleLabel(): string {
    try {
      const token = localStorage.getItem('token');
      if (!token) return 'USUARIO';
      const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const claims: { roles?: string[] } = JSON.parse(
        atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')),
      );
      if (claims.roles?.includes('ROLE_ADMIN')) return 'ADMIN';
      if (claims.roles?.includes('ROLE_MODERATOR')) return 'MODERADOR';
    } catch {
      return 'USUARIO';
    }
    return 'USUARIO';
  }
  get currentCover() {
    return this.covers[this.selectedCoverIndex] ?? this.covers[0];
  }
  get currentAvatar() {
    return profileAvatar(this.selectedAvatarIndex);
  }
  ngOnInit(): void {
    this.loadProfileGroupDiscovery();

    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const isReturningFromCheckout =
          params.get('subscription_return') === 'true' ||
          sessionStorage.getItem('bookverse.pending-premium-return') === 'true';

        if (!isReturningFromCheckout || this.subscriptionReturnHandled) {
          return;
        }

        const providerStatus = (
          params.get('collection_status') ??
          params.get('preapproval_status') ??
          params.get('status') ??
          ''
        ).toLowerCase();

        const showReturnFeedback = ['approved', 'authorized'].includes(providerStatus);

        this.subscriptionReturnHandled = true;
        sessionStorage.removeItem('bookverse.pending-premium-return');
        this.synchronizeReturnedSubscription(showReturnFeedback);

        void this.router.navigate([], {
          relativeTo: this.route,
          queryParams: { subscription_return: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });

    combineLatest([this.route.paramMap, this.reload.pipe(startWith(undefined))])
      .pipe(
        switchMap(([params]) => {
          this.activityRequest?.unsubscribe();
          this.appearanceRequest?.unsubscribe();
          this.groupRequest?.unsubscribe();
          this.subscriptionRequest?.unsubscribe();
          this.profileStoriesRequest?.unsubscribe();
          this.profileGroupsRequest?.unsubscribe();
          this.profileReviewsRequest?.unsubscribe();
          this.viewedUser.set(null);
          this.isPublicView.set(params.has('id'));
          this.loading.set(true);
          this.error.set('');
          this.activityError.set('');
          this.coverError.set('');
          this.avatarError.set('');
          this.currentSubscription.set(null);
          this.subscriptionLoading.set(false);
          this.subscriptionError.set('');
          this.profileStories.set([]);
          this.profileStoryIndex.set(0);
          this.profileStoriesLoading.set(false);
          this.profileStoriesError.set('');
          this.profileGroups.set([]);
          this.profileGroupIndex.set(0);
          this.profileGroupsLoading.set(false);
          this.profileGroupsError.set('');
          this.profileReviews.set([]);
          this.profileReviewIndex.set(0);
          this.profileReviewsLoading.set(false);
          this.profileReviewsError.set('');
          this.selectedCoverIndex = this.savedCoverIndex = 0;
          this.selectedAvatarIndex = this.savedAvatarIndex = null;
          this.readingCounts.set({ wantToRead: '…', inProgress: '…', finished: '…' });
          this.createdStoriesCount.set('…');
          this.activeGroupsCount.set('…');
          this.tipStoryId.set(null);
          this.groups.set([]);
          this.groupsLoading.set(false);
          this.groupsError.set('');
          this.showGroupPicker.set(false);
          this.groupMessage.set('');
          this.selectedGroupId = '';
          const id = params.get('id') ?? localStorage.getItem('userId');
          if (!id) {
            this.loading.set(false);
            this.error.set('Volvé a iniciar sesión para ver tu perfil.');
            return EMPTY;
          }
          if (!this.isPublicView()) {
            this.users
              .loadCurrentUser()
              .pipe(takeUntilDestroyed(this.destroyRef))
              .subscribe({ error: () => undefined });
            this.loadMySubscription();
          }
          return this.users.getProfile(id).pipe(
            catchError((error: HttpErrorResponse) => {
              this.loading.set(false);
              this.error.set(
                error.status === 404 || error.status === 400
                  ? 'Este perfil no está disponible.'
                  : 'No pudimos cargar el perfil. Intentá de nuevo.',
              );
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((user) => {
        this.viewedUser.set(user);
        this.loading.set(false);
        this.loadActivity();
        this.loadAppearance();
        this.loadProfileHighlights(user.idExternal);
      });
  }

  private loadProfileHighlights(userId: string): void {
    this.loadProfileReviews(userId);

    this.profileStoriesLoading.set(true);
    this.profileStoryIndex.set(0);
    this.profileStoriesError.set('');

    const fetchStoryPage = (page: number): Observable<ProfileStoryPageResult> => {
      if (this.isOwnProfile()) {
        return this.storyService.getByAuthor(userId, page).pipe(
          map((result): ProfileStoryPageResult => ({
            number: result.number,
            last: result.last,
            content: result.content.map((story) => ({
              idExternal: story.idExternal,
              title: story.title,
            })),
          })),
        );
      }

      return this.users.getProfileStories(userId, page).pipe(
        map((result): ProfileStoryPageResult => ({
          number: result.number,
          last: result.last,
          content: result.content.map((story) => ({
            idExternal: story.idExternal,
            title: story.title,
          })),
        })),
      );
    };

    this.profileStoriesRequest = fetchStoryPage(0)
      .pipe(
        expand((result) =>
          result.last ? EMPTY : fetchStoryPage(result.number + 1),
        ),
        toArray(),
        map((pages) => pages.flatMap((page) => page.content)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (stories) => {
          this.profileStories.set(stories);
          this.profileStoriesLoading.set(false);
        },
        error: () => {
          this.profileStoriesError.set('No pudimos cargar las historias.');
          this.profileStoriesLoading.set(false);
        },
      });

    this.profileGroupsLoading.set(true);
    this.profileGroupIndex.set(0);
    this.profileGroupsError.set('');

    this.profileGroupsRequest = this.users
      .getProfileGroups(userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups) => {
          this.profileGroups.set(groups);
          this.profileGroupsLoading.set(false);
        },
        error: () => {
          this.profileGroupsError.set('No pudimos cargar los grupos.');
          this.profileGroupsLoading.set(false);
        },
      });
  }

  private loadProfileReviews(userId: string): void {
    this.profileReviewsLoading.set(true);
    this.profileReviewIndex.set(0);
    this.profileReviewsError.set('');

    this.profileReviewsRequest = this.users
      .getProfileReviews(userId)
      .pipe(
        switchMap((reviews) =>
          this.reviewWorkService.resolveAll(reviews).pipe(
            map((works) => {
              const workByKey = new Map(works.map((work) => [work.key, work]));

              return reviews.flatMap((review) => {
                const id = review.bookId ?? review.storyId;
                if (!id) return [];

                const kind = review.bookId ? 'book' : 'story';
                const work = workByKey.get(`${kind}:${id}`);

                return work ? [{ review, work }] : [];
              });
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (reviews) => {
          this.profileReviews.set(reviews);
          this.profileReviewsLoading.set(false);
        },
        error: () => {
          this.profileReviewsError.set('No pudimos cargar las reseñas.');
          this.profileReviewsLoading.set(false);
        },
      });
  }

  private loadProfileGroupDiscovery(): void {
    this.profileDiscoveryLoading.set(true);
    this.profileGroupDialogError.set('');

    this.groupsService
      .discover()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups) => {
          this.profileDiscoveryById.set(
            new Map(groups.map((group) => [group.idExternal, group])),
          );

          const selectedGroup = this.selectedProfileGroup();

          if (selectedGroup) {
            const refreshedGroup = this.profileDiscoveryById().get(
              selectedGroup.idExternal,
            );

            if (refreshedGroup?.membershipState === 'MEMBER') {
              this.closeProfileGroupDialog();
              void this.router.navigate(['/groups', refreshedGroup.idExternal]);
            } else if (refreshedGroup) {
              this.selectedProfileGroup.set(refreshedGroup);
            }
          }

          this.profileDiscoveryLoading.set(false);
          this.profileGroupDialogLoading.set(false);

          const pendingGroup = this.pendingProfileGroupOpen;
          this.pendingProfileGroupOpen = null;
          if (pendingGroup) this.openProfileGroup(pendingGroup);
        },
        error: () => {
          this.profileDiscoveryLoading.set(false);
          this.profileGroupDialogLoading.set(false);

          const pendingGroup = this.pendingProfileGroupOpen;
          this.pendingProfileGroupOpen = null;
          if (pendingGroup) {
            this.profileGroupDialogError.set(
              'No pudimos comprobar tu acceso a este grupo. Recargá el perfil e intentá de nuevo.',
            );
          }
        },
      });
  }

  openProfileGroup(group: ProfileGroupCardItem): void {
    if (this.profileGroupDialogLoading()) return;

    if (this.profileDiscoveryLoading()) {
      this.pendingProfileGroupOpen = group;
      this.profileGroupDialogLoading.set(true);
      this.profileGroupDialogError.set('');
      return;
    }

    const selected = this.profileDiscoveryById().get(group.idExternal);

    if (!selected) {
      this.profileGroupDialogError.set(
        'No pudimos comprobar tu acceso a este grupo. Recargá el perfil e intentá de nuevo.',
      );
      return;
    }

    this.profileGroupDialogError.set('');

    if (selected.membershipState === 'MEMBER') {
      void this.router.navigate(['/groups', selected.idExternal]);
      return;
    }

    this.selectedProfileGroup.set(selected);
  }

  requestProfileGroupAccess(): void {
    const group = this.selectedProfileGroup();

    if (
      !group ||
      group.membershipState !== 'NOT_MEMBER' ||
      this.requestingProfileGroupId()
    ) {
      return;
    }

    this.requestingProfileGroupId.set(group.idExternal);
    this.profileGroupActionError.set('');

    this.groupsService.requestMembership(group.idExternal).subscribe({
      next: () => {
        this.requestingProfileGroupId.set('');

        const updatedGroup: DiscoveredGroup = {
          ...group,
          membershipState: 'JOIN_REQUEST_PENDING',
        };

        this.profileDiscoveryById.update((current) => {
          const updated = new Map(current);
          updated.set(group.idExternal, updatedGroup);
          return updated;
        });

        this.selectedProfileGroup.set(updatedGroup);
      },
      error: (error) => {
        this.requestingProfileGroupId.set('');

        const responseMessage = (
          error.error as { message?: unknown } | null
        )?.message;

        const message =
          typeof responseMessage === 'string' ? responseMessage : '';

        const hasPendingProcess = message.includes('pending membership process');
        const wasRemoved = message.includes('removed user cannot rejoin');

        this.profileGroupActionError.set(
          error.status === 409 && hasPendingProcess
            ? 'Ya hay un proceso de acceso pendiente para este grupo.'
            : error.status === 409
              ? 'Ya pertenecés a este grupo.'
              : error.status === 403 && wasRemoved
                ? 'Te removieron de este grupo y no podés volver a solicitar acceso.'
                : error.status === 403
                  ? 'No tenés permiso para solicitar acceso a este grupo.'
                  : 'No pudimos enviar la solicitud. Intentá de nuevo.',
        );

        if (error.status === 409) {
          this.loadProfileGroupDiscovery();
        }
      },
    });
  }

  closeProfileGroupDialog(): void {
    this.pendingProfileGroupOpen = null;
    this.profileGroupDialogLoading.set(false);
    this.selectedProfileGroup.set(null);
    this.profileGroupDialogError.set('');
    this.profileGroupActionError.set('');
  }

  nextProfileStory(): void {
    const total = this.profileStories().length;
    if (total < 2) return;

    this.profileStoryIndex.update((index) => (index + 1) % total);
  }

  previousProfileStory(): void {
    const total = this.profileStories().length;
    if (total < 2) return;

    this.profileStoryIndex.update((index) => (index - 1 + total) % total);
  }

  nextProfileGroup(): void {
    const total = this.profileGroups().length;
    if (total < 2) return;

    this.profileGroupIndex.update((index) => (index + 1) % total);
  }

  previousProfileGroup(): void {
    const total = this.profileGroups().length;
    if (total < 2) return;

    this.profileGroupIndex.update((index) => (index - 1 + total) % total);
  }

  nextProfileReview(): void {
    const total = this.profileReviews().length;
    if (total < 2) return;

    this.profileReviewIndex.update((index) => (index + 1) % total);
  }

  previousProfileReview(): void {
    const total = this.profileReviews().length;
    if (total < 2) return;

    this.profileReviewIndex.update((index) => (index - 1 + total) % total);
  }

  private loadMySubscription(): void {
    this.subscriptionLoading.set(true);
    this.subscriptionError.set('');

    this.subscriptionRequest = this.subscriptionService
      .getMySubscription()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (subscription) => {
          this.currentSubscription.set(subscription);
          this.subscriptionLoading.set(false);
        },
        error: () => {
          this.currentSubscription.set(null);
          this.subscriptionError.set('No pudimos cargar tu plan.');
          this.subscriptionLoading.set(false);
        },
      });
  }

  synchronizeReturnedSubscription(showFeedback = true): void {
    this.synchronizingSubscription.set(true);
    this.subscriptionReturnMessage.set('');
    this.subscriptionReturnError.set('');

    this.subscriptionService
      .synchronizePremiumSubscription()
      .pipe(
        switchMap((result) =>
          this.subscriptionService
            .getMySubscription()
            .pipe(map((subscription) => ({ result, subscription }))),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ result, subscription }) => {
          this.currentSubscription.set(subscription);
          this.synchronizingSubscription.set(false);

          if (showFeedback) {
            if (result.status === 'ACTIVE' && subscription.type === 'PREMIUM') {
              this.subscriptionReturnMessage.set(
                'Tu plan Premium ya está activo.',
              );
            } else if (result.status === 'PENDING') {
              this.subscriptionReturnMessage.set(
                'Mercado Pago todavía está procesando la suscripción. El plan se actualizará cuando se confirme.',
              );
            } else {
              this.subscriptionReturnMessage.set(
                'La suscripción no se activó. Tu cuenta continúa con el plan Gratis.',
              );
            }
          } else {
            this.subscriptionReturnMessage.set('');
            this.subscriptionReturnError.set('');
          }
        },
        error: () => {
          this.synchronizingSubscription.set(false);
          this.subscriptionReturnError.set(
            showFeedback
              ? 'No pudimos sincronizar tu suscripción. Intentá nuevamente.'
              : '',
          );
        },
      });
  }

  retry(): void {
    this.reload.next();
  }

  toggleSubscriptionMenu(): void {
    if (this.subscriptionLoading()) return;

    this.subscriptionMenuOpen.update((open) => !open);
  }

  openSubscriptionManagement(): void {
    this.subscriptionMenuOpen.set(false);
    this.premiumCheckoutError.set('');
    this.downgradeError.set('');
    this.showDowngradeConfirmation.set(false);
    this.subscriptionDialog?.nativeElement.showModal();
  }

  closeSubscriptionManagement(): void {
    if (this.isDowngrading()) return;

    this.subscriptionDialog?.nativeElement.close();
    this.showDowngradeConfirmation.set(false);
    this.downgradeError.set('');
    this.premiumCheckoutError.set('');
  }

  openDowngradeConfirmation(): void {
    this.downgradeError.set('');
    this.showDowngradeConfirmation.set(true);
  }

  backToSubscriptionDetails(): void {
    if (this.isDowngrading()) return;

    this.downgradeError.set('');
    this.showDowngradeConfirmation.set(false);
  }

  confirmDowngradeToFree(): void {
    if (this.isDowngrading()) return;

    this.isDowngrading.set(true);
    this.downgradeError.set('');

    this.subscriptionService
      .downgradeToFree()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (subscription) => {
          this.currentSubscription.set(subscription);
          this.isDowngrading.set(false);
          this.showDowngradeConfirmation.set(false);
          this.closeSubscriptionManagement();
        },
        error: () => {
          this.isDowngrading.set(false);
          this.downgradeError.set(
            'No pudimos cancelar la suscripción. Intentá nuevamente.',
          );
        },
      });
  }

  upgradeToPremium(): void {
    if (this.isOpeningPremiumCheckout()) return;

    this.isOpeningPremiumCheckout.set(true);
    this.premiumCheckoutError.set('');

    this.subscriptionService.upgradeToPremium().subscribe({
      next: ({ checkoutUrl, status }) => {
        if (status === 'ACTIVE') {
          this.subscriptionService.getMySubscription().subscribe({
            next: (subscription) => {
              this.currentSubscription.set(subscription);
              this.isOpeningPremiumCheckout.set(false);
              this.closeSubscriptionManagement();
            },
            error: () => {
              this.isOpeningPremiumCheckout.set(false);
              this.premiumCheckoutError.set(
                'No pudimos actualizar tu plan. Intentá nuevamente.',
              );
            },
          });
          return;
        }

        if (!checkoutUrl) {
          this.isOpeningPremiumCheckout.set(false);
          this.premiumCheckoutError.set(
            'No recibimos el enlace de Mercado Pago. Intentá nuevamente.',
          );
          return;
        }

        sessionStorage.setItem('bookverse.pending-premium-return', 'true');
        window.location.assign(checkoutUrl);
      },
      error: () => {
        this.isOpeningPremiumCheckout.set(false);
        this.premiumCheckoutError.set(
          'No pudimos iniciar el cambio de plan. Intentá nuevamente.',
        );
      },
    });
  }

  openSettings(): void {
    if (!this.canEditProfile()) return;

    this.settingsMenuOpen.update((isOpen) => !isOpen);
  }

  filteredCreatorCandidates(transfer: CreatorTransferOption): GroupMember[] {
    const query = transfer.searchText.trim().toLocaleLowerCase();

    return transfer.candidates.filter((candidate) =>
      candidate.userName.toLocaleLowerCase().includes(query),
    );
  }

  selectedCreator(transfer: CreatorTransferOption): GroupMember | undefined {
    return (
      transfer.candidates.find(
        (candidate) => candidate.userName === transfer.selectedUsername,
      ) ?? transfer.candidates[0]
    );
  }

  openCreatorCandidates(groupId: string): void {
    this.openCreatorListGroupId.set(groupId);
  }

  closeCreatorCandidates(): void {
    this.openCreatorListGroupId.set(null);
  }

  selectCreator(transfer: CreatorTransferOption, username: string): void {
    transfer.selectedUsername = username;
    transfer.searchText = '';
    this.closeCreatorCandidates();
  }

  openDeactivationDialog(): void {
    const userId = localStorage.getItem('userId');

    if (!userId || !this.canEditProfile() || this.preparingDeactivation()) return;

    this.showDeactivationDialog.set(true);
    this.deactivationDialog?.nativeElement.showModal();
    this.preparingDeactivation.set(true);
    this.deactivationError.set('');
    this.storyAction.set('KEEP');
    this.activeGroupMemberships.set([]);
    this.creatorTransferOptions.set([]);
    this.ownStories.set([]);
    this.loadingOwnStories.set(true);
    this.ownStoriesError.set('');

    this.storyService
      .getByAuthor(userId)
      .pipe(
        expand((page) =>
          page.last
            ? EMPTY
            : this.storyService.getByAuthor(userId, page.number + 1),
        ),
        toArray(),
        map((pages) => pages.flatMap((page) => page.content)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (stories) => {
          this.ownStories.set(stories);
          this.loadingOwnStories.set(false);
        },
        error: () => {
          this.loadingOwnStories.set(false);
          this.ownStoriesError.set('No pudimos cargar tus historias.');
        },
      });

    this.membersService
      .getActiveByUser(userId)
      .pipe(
        switchMap((memberships) => {
          this.activeGroupMemberships.set(memberships);

          const createdGroups = memberships.filter(
            (membership) =>
              membership.memberType === 'CREATOR' &&
              membership.status === 'ACTIVE',
          );

          if (createdGroups.length === 0) {
            return of([] as CreatorTransferOption[]);
          }

          return forkJoin(
            createdGroups.map((membership) =>
              this.membersService.getActiveByGroup(membership.groupId).pipe(
                map((members) => {
                  const candidates = members
                    .filter(
                      (member) =>
                        member.userId !== userId &&
                        member.status === 'ACTIVE',
                    )
                    .sort(
                      (a, b) =>
                        Date.parse(a.joinedAt) - Date.parse(b.joinedAt),
                    );

                  return {
                    groupId: membership.groupId,
                    groupName: membership.groupName,
                    candidates,
                    selectedUsername: candidates[0]?.userName ?? '',
                    searchText: '',
                    lookupFailed: false,
                  };
                }),
                catchError(() =>
                  of({
                    groupId: membership.groupId,
                    groupName: membership.groupName,
                    candidates: [],
                    selectedUsername: '',
                    searchText: '',
                    lookupFailed: true,
                  }),
                ),
              ),
            ),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (options) => {
          this.creatorTransferOptions.set(options);
          this.preparingDeactivation.set(false);
        },
        error: () => {
          this.preparingDeactivation.set(false);
          this.deactivationError.set(
            'No pudimos cargar tus grupos. Intentá de nuevo.',
          );
        },
      });
  }

  closeDeactivationDialog(): void {
    if (this.deactivatingAccount()) return;

    this.deactivationDialog?.nativeElement.close();
    this.showDeactivationDialog.set(false);
  }

  returnToDeactivationReview(): void {
    if (this.deactivatingAccount()) return;

    this.deactivationError.set('');
    this.finalConfirmationDialog?.nativeElement.close();
    this.showDeactivationDialog.set(true);
    this.deactivationDialog?.nativeElement.showModal();
  }

  cancelFinalDeactivation(): void {
    if (this.deactivatingAccount()) return;

    this.pendingDeactivationRequest = null;
    this.deactivationError.set('');
    this.finalConfirmationDialog?.nativeElement.close();
  }

  continueToDeactivationConfirmation(): void {
    if (
      this.preparingDeactivation() ||
      this.loadingOwnStories() ||
      this.ownStoriesError() ||
      this.deactivationError()
    ) {
      return;
    }

    const creatorReplacements: Record<string, string> = {};

    for (const transfer of this.creatorTransferOptions()) {
      if (transfer.lookupFailed || transfer.candidates.length === 0) {
        continue;
      }

      const selected =
        transfer.candidates.find(
          (candidate) => candidate.userName === transfer.selectedUsername,
        ) ?? transfer.candidates[0];

      creatorReplacements[transfer.groupId] = selected.userName;
    }

    this.pendingDeactivationRequest = {
      storyAction: this.storyAction(),
      creatorReplacements,
    };

    this.deactivationDialog?.nativeElement.close();
    this.showDeactivationDialog.set(false);
    this.finalConfirmationDialog?.nativeElement.showModal();
  }

  deactivateAccount(): void {
    const request = this.pendingDeactivationRequest;

    if (!request || this.deactivatingAccount()) return;

    this.deactivatingAccount.set(true);
    this.deactivationError.set('');

    this.users
      .deactivateOwnAccount(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deactivatingAccount.set(false);
          this.pendingDeactivationRequest = null;
          this.finalConfirmationDialog?.nativeElement.close();
          this.users.logout();
          void this.router.navigateByUrl('/login');
        },
        error: (error: HttpErrorResponse) => {
          this.deactivatingAccount.set(false);

          this.deactivationError.set(
            error.status === 403
              ? 'Esta cuenta no puede desactivarse.'
              : error.status === 400
                ? 'No se pudo completar la baja. Revisá las decisiones de historias y grupos.'
                : 'No pudimos desactivar tu cuenta. Intentá de nuevo.',
          );
        },
      });
  }

  closeSettings(): void {
    if (this.savingUsername()) return;

    this.settingsDialog?.nativeElement.close();
  }

  startUsernameEdit(): void {
    if (!this.canEditProfile()) return;

    this.settingsMenuOpen.set(false);
    this.usernameDraft = this.viewedUser()?.username ?? '';
    this.usernameError.set('');
    this.usernameMessage.set('');
    this.settingsMode.set('username');
    this.editingUsername.set(true);
    this.settingsDialog?.nativeElement.showModal();
  }

  cancelUsernameChange(): void {
    if (this.savingUsername()) return;

    this.usernameError.set('');
    this.settingsDialog?.nativeElement.close();
  }

  returnToSettingsMenu(): void {
    this.cancelUsernameChange();
  }

  saveUsername(): void {
    const profile = this.viewedUser();
    const username = this.usernameDraft.trim();

    if (!profile || !this.canEditProfile() || this.savingUsername()) return;

    if (!username) {
      this.usernameError.set('Ingresá un nombre de usuario.');
      return;
    }

    if (username === profile.username) {
      this.usernameError.set('El nombre de usuario no cambió.');
      return;
    }

    if (username.length < 3 || username.length > 30) {
      this.usernameError.set(
        'El nombre de usuario debe tener entre 3 y 30 caracteres.',
      );
      return;
    }

    this.savingUsername.set(true);
    this.usernameError.set('');

    this.users
      .loadCurrentUser()
      .pipe(
        switchMap((currentUser) => {
          if (!currentUser || currentUser.idExternal !== profile.idExternal) {
            this.usernameError.set('No pudimos cargar tus datos. Intentá de nuevo.');
            this.savingUsername.set(false);
            return EMPTY;
          }

          return this.users.updateUser(currentUser.idExternal, {
            username,
            email: currentUser.email,
          });
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (updatedUser) => {
          this.users.setCurrentUser(updatedUser);
          this.viewedUser.update((current) =>
            current ? { ...current, username: updatedUser.username } : current,
          );
          this.savingUsername.set(false);
          this.usernameError.set('');
          this.usernameMessage.set('Tu nombre de usuario se actualizó correctamente.');
          this.settingsMode.set('username-updated');
          this.editingUsername.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.savingUsername.set(false);

          this.usernameError.set(
            error.status === 409
              ? 'Ese nombre de usuario ya existe. Elegí otro.'
              : 'No pudimos cambiar el nombre de usuario. Intentá de nuevo.',
          );
          this.settingsMode.set('username');
          this.editingUsername.set(true);
        },
      });
  }

  requestUsernameChange(): void {
    this.saveUsername();
  }

  confirmUsernameChange(): void {
    this.saveUsername();
  }

  // Compatibilidad temporal con la plantilla inline anterior.
  cancelUsernameEdit(): void {
    this.returnToSettingsMenu();
  }

  loadActivity(): void {
    const user = this.viewedUser();
    if (!user) return;
    this.activityRequest?.unsubscribe();
    this.activityError.set('');
    this.activityRequest = this.users
      .getProfileActivity(user.idExternal)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (activity) => {
          this.readingCounts.set({
            wantToRead: String(activity.wantToRead),
            inProgress: String(activity.inProgress),
            finished: String(activity.finished),
          });
          this.createdStoriesCount.set(String(activity.createdStories));
          this.activeGroupsCount.set(String(activity.activeGroups));
          this.tipStoryId.set(activity.tipStoryId ?? null);
        },
        error: () => {
          this.readingCounts.set({ wantToRead: '—', inProgress: '—', finished: '—' });
          this.createdStoriesCount.set('—');
          this.activeGroupsCount.set('—');
          this.tipStoryId.set(null);
          this.activityError.set('No pudimos cargar la actividad.');
        },
      });
  }
  loadAppearance(refresh = false): void {
    const user = this.viewedUser();
    if (!user) return;
    this.appearanceRequest?.unsubscribe();
    this.coverError.set('');
    this.appearanceLoading.set(true);
    this.selectedAvatarIndex = this.savedAvatarIndex = null;
    this.appearanceRequest = this.users
      .getProfileAppearance(user.idExternal, refresh)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (appearance) => {
          this.appearanceLoading.set(false);
          this.selectedAvatarIndex = this.savedAvatarIndex =
            appearance.configured && profileAvatar(appearance.avatarIndex)
              ? appearance.avatarIndex
              : null;
          const legacy = this.canEditProfile()
            ? localStorage.getItem(`profile-cover:${user.idExternal}`)
            : null;
          const index =
            !appearance.configured && legacy !== null ? Number(legacy) : appearance.coverIndex;
          this.selectedCoverIndex = this.savedCoverIndex =
            Number.isInteger(index) && index >= 0 && index < this.covers.length ? index : 0;
          if (!appearance.configured && legacy !== null) this.saveCover();
        },
        error: () => {
          this.appearanceLoading.set(false);
          this.coverError.set('No pudimos cargar la portada y el avatar.');
        },
      });
  }
  openCoverPicker(): void {
    if (
      !this.canEditProfile() ||
      this.appearanceLoading() ||
      this.savingCover() ||
      this.savingAvatar()
    )
      return;
    this.coverError.set('');
    this.coverPicker?.nativeElement.showModal();
  }
  closeCoverPicker(): void {
    if (this.savingCover()) return;
    this.selectedCoverIndex = this.savedCoverIndex;
    this.coverPicker?.nativeElement.close();
  }
  closeCoverPickerOnBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closeCoverPicker();
  }
  cancelCoverPicker(event: Event): void {
    if (this.savingCover()) {
      event.preventDefault();
      return;
    }
    this.selectedCoverIndex = this.savedCoverIndex;
  }
  selectCover(index: number): void {
    if (this.canEditProfile() && !this.savingCover() && index >= 0 && index < this.covers.length)
      this.selectedCoverIndex = index;
  }
  saveCover(): void {
    const user = this.viewedUser();
    if (!user || !this.canEditProfile() || this.savingCover() || this.savingAvatar()) return;
    this.savingCover.set(true);
    this.coverError.set('');
    this.users
      .updateProfileAppearance(this.selectedCoverIndex)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (appearance) => {
          this.savingCover.set(false);
          if (this.viewedUser()?.idExternal !== user.idExternal) return;
          this.selectedCoverIndex = this.savedCoverIndex = appearance.coverIndex;
          this.selectedAvatarIndex = this.savedAvatarIndex =
            appearance.configured && profileAvatar(appearance.avatarIndex)
              ? appearance.avatarIndex
              : null;
          localStorage.setItem(`profile-cover:${user.idExternal}`, String(appearance.coverIndex));
          this.coverPicker?.nativeElement.close();
        },
        error: () => {
          this.savingCover.set(false);
          if (this.viewedUser()?.idExternal === user.idExternal)
            this.coverError.set('No pudimos guardar la portada. Intentá de nuevo.');
        },
      });
  }
  logout(): void {
    this.users.logout();
  }

  openAvatarPicker(): void {
    if (
      !this.canEditProfile() ||
      this.appearanceLoading() ||
      this.savingAvatar() ||
      this.savingCover()
    )
      return;
    this.avatarError.set('');
    this.avatarPicker?.nativeElement.showModal();
  }

  closeAvatarPicker(event?: Event): void {
    if (this.savingAvatar()) {
      event?.preventDefault();
      return;
    }
    this.selectedAvatarIndex = this.savedAvatarIndex;
    this.avatarPicker?.nativeElement.close();
  }

  selectAvatar(index: number): void {
    if (!this.canEditProfile() || this.savingAvatar() || index < 0 || index >= this.avatars.length)
      return;
    this.selectedAvatarIndex = index;
  }

  saveAvatar(): void {
    const user = this.viewedUser();
    const avatarIndex = this.selectedAvatarIndex;
    if (
      !user ||
      avatarIndex === null ||
      !profileAvatar(avatarIndex) ||
      !this.canEditProfile() ||
      this.savingAvatar() ||
      this.savingCover()
    )
      return;
    this.savingAvatar.set(true);
    this.avatarError.set('');
    this.users
      .updateProfileAvatar(avatarIndex)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (appearance) => {
          this.savingAvatar.set(false);
          if (this.viewedUser()?.idExternal !== user.idExternal) return;
          this.selectedAvatarIndex = this.savedAvatarIndex =
            appearance.configured && profileAvatar(appearance.avatarIndex)
              ? appearance.avatarIndex
              : null;
          this.avatarPicker?.nativeElement.close();
        },
        error: () => {
          this.savingAvatar.set(false);
          if (this.viewedUser()?.idExternal === user.idExternal)
            this.avatarError.set('No pudimos guardar el avatar. Intentá de nuevo.');
        },
      });
  }

  openGroupPicker(): void {
    const userId = localStorage.getItem('userId');
    if (!userId || this.isOwnProfile() || this.groupsLoading() || this.adding()) return;
    this.showGroupPicker.set(true);
    this.groupsLoading.set(true);
    this.groupsError.set('');
    this.groupMessage.set('');
    this.groupRequest?.unsubscribe();
    this.groupRequest = this.groupsService
      .getCreatedByUser(userId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups) => {
          this.groups.set(
            groups.filter((group) => group.isActive && group.createdByUserId === userId),
          );
          this.groupsLoading.set(false);
        },
        error: () => {
          this.groupsError.set('No pudimos cargar tus grupos.');
          this.groupsLoading.set(false);
        },
      });
  }

  addToGroup(): void {
    const user = this.viewedUser();
    const group = this.groups().find((item) => item.idExternal === this.selectedGroupId);
    if (!user || !group || this.adding() || this.isOwnProfile()) return;
    this.adding.set(true);
    this.groupsError.set('');
    this.membersService
      .invite(group.idExternal, user.idExternal)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.adding.set(false);
          if (this.viewedUser()?.idExternal !== user.idExternal) return;
          this.showGroupPicker.set(false);
          this.groupMessage.set(`Invitaste a @${user.username} a ${group.name}.`);
          this.selectedGroupId = '';
        },
        error: (error: HttpErrorResponse) => {
          this.adding.set(false);
          if (this.viewedUser()?.idExternal !== user.idExternal) return;

          const responseMessage = (
            error.error as { message?: unknown } | null
          )?.message;

          const message =
            typeof responseMessage === 'string' ? responseMessage : '';

          const hasPendingProcess = message.includes('pending membership process');
          const wasRemoved = message.includes('removed user cannot rejoin');

          this.groupsError.set(
            error.status === 409 && hasPendingProcess
              ? 'Ya hay un proceso de acceso pendiente para este grupo.'
              : error.status === 409
                ? 'Este usuario ya pertenece al grupo.'
                : error.status === 403 && wasRemoved
                  ? 'Este usuario fue removido del grupo y no puede volver a ingresar.'
                  : error.status === 403
                    ? 'No tenés permisos para invitar a este usuario al grupo.'
                    : 'No pudimos enviar la invitación. Intentá de nuevo.',
          );
        },
      });
  }
}
