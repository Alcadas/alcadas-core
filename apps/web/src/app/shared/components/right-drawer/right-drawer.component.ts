import { Component, ElementRef, HostListener, afterRenderEffect, input, output, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';

import { StatusBadgeComponent, type DrawerBadgeVariant } from '../status-badge/status-badge.component';

export type { DrawerBadgeVariant } from '../status-badge/status-badge.component';

export interface DrawerBadge {
  text: string;
  variant?: DrawerBadgeVariant;
}

@Component({
  selector: 'app-right-drawer',
  standalone: true,
  imports: [CommonModule, StatusBadgeComponent],
  templateUrl: './right-drawer.component.html',
  styleUrl: './right-drawer.component.scss',
})
export class RightDrawerComponent {
  readonly isOpen = input<boolean>(false);
  readonly title = input<string>('');
  readonly subtitle = input<string | undefined>(undefined);
  readonly icon = input<string | undefined>(undefined);
  readonly width = input<string>('540px');
  readonly showClose = input<boolean>(true);
  readonly closeOnBackdrop = input<boolean>(true);
  readonly positionMode = input<'contained' | 'fixed'>('contained');
  readonly badge = input<DrawerBadge | undefined>(undefined);

  readonly ariaLabel = input<string>();
  readonly showFooter = input(true);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('drawerTitle');
  private opener: HTMLElement | null = null;
  private wasOpen = false;

  constructor() {
    afterRenderEffect(() => {
      const open = this.isOpen();
      if (open === this.wasOpen) return;
      this.wasOpen = open;
      if (open) {
        const heading = this.heading()?.nativeElement;
        const active = heading?.ownerDocument.activeElement;
        this.opener = active instanceof HTMLElement ? active : null;
        heading?.focus();
      } else {
        this.opener?.focus();
        this.opener = null;
      }
    });
  }

  readonly closed = output<void>();

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.closed.emit();
    }
  }

  onBackdropClick(): void {
    if (this.closeOnBackdrop()) {
      this.closed.emit();
    }
  }
}
