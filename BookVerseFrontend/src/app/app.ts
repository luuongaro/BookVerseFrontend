import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { UserService } from './features/profile/services/user.service';

type BookVerseTheme = 'light' | 'dark';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly userService = inject(UserService);
  private readonly router = inject(Router);

  protected readonly title = signal('BookVerseFrontend');
  readonly theme = signal<BookVerseTheme>('light');

  ngOnInit(): void {
    const savedTheme = localStorage.getItem('bookverse-theme');
    this.applyTheme(savedTheme === 'dark' ? 'dark' : 'light');

    const returnedFromPremiumCheckout =
      sessionStorage.getItem('bookverse.pending-premium-return') === 'true';

    if (returnedFromPremiumCheckout) {
      void this.router.navigate(['/profile'], {
        queryParams: { subscription_return: 'true' },
      });
    }

    this.userService.loadCurrentUser().subscribe({
      error: () => this.userService.clearCurrentUser(),
    });
  }

  toggleTheme(): void {
    this.applyTheme(this.theme() === 'dark' ? 'light' : 'dark');
  }

  private applyTheme(theme: BookVerseTheme): void {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('bookverse-theme', theme);
    this.theme.set(theme);
  }
}
