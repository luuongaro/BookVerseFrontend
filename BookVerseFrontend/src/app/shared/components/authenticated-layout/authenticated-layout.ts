import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Sidebar } from '../sidebar/sidebar';
import { SessionExpiredService } from '../../../core/services/session-expired.service';
import { TokenService } from '../../../core/services/token.service';
import { UserService } from '../../../features/profile/services/user.service';

@Component({
  selector: 'app-authenticated-layout',
  standalone: true,
  imports: [Sidebar, RouterOutlet],
  templateUrl: './authenticated-layout.html',
  styleUrl: './authenticated-layout.css',
})
export class AuthenticatedLayout implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  private readonly tokenService = inject(TokenService);
  private readonly userService = inject(UserService);
  readonly sessionExpired = inject(SessionExpiredService);

  ngOnInit(): void {
    const expirationTimestamp = this.tokenService.getExpirationTimestamp();

    if (expirationTimestamp !== null) {
      this.sessionExpired.scheduleExpiry(
        expirationTimestamp,
        () => this.router.url,
      );
    }
  }

  ngOnDestroy(): void {
    this.sessionExpired.cancelScheduledExpiry();
  }

  goToLogin(): void {
    const returnUrl = this.sessionExpired.returnUrl();

    this.sessionExpired.clear();
    this.userService.logout();

    void this.router.navigate(['/login'], {
      queryParams: { returnUrl },
    });
  }
}
