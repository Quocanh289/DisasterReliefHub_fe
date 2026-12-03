import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { NotificationService } from '../../../core/services/notification.service';
import {
  AssignmentResponse,
  DuplicateReliefRequestResponse,
  NotificationItem
} from '../../../core/models/models';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { SignalRService } from '../../../core/services/signalr.service';

@Component({
  selector: 'app-notification-bell',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <button
      class="bell"
      type="button"
      aria-label="Mở thông báo"
      [attr.aria-expanded]="panelOpen"
      (click)="togglePanel()"
    >
      <i class="pi pi-bell" aria-hidden="true"></i>
      <span class="count" *ngIf="unreadCount">{{ unreadCount }}</span>
    </button>
    <section class="notification-panel" *ngIf="panelOpen" aria-label="Thông báo mới nhất">
      <header>
        <strong>Thông báo mới nhất</strong>
        <span>{{ unreadCount }} chưa đọc</span>
      </header>
      <article *ngFor="let notification of previewNotifications; trackBy: trackNotification">
        <strong>{{ notification.title }}</strong>
        <p>{{ notification.message }}</p>
      </article>
      <p class="empty" *ngIf="previewNotifications.length === 0">Bạn chưa có thông báo.</p>
      <a routerLink="/notifications" (click)="panelOpen = false">Xem tất cả</a>
    </section>
  `,
  styleUrl: './notification-bell.component.scss'
})
export class NotificationBellComponent implements OnInit {
  private readonly notificationService = inject(NotificationService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly realtime = inject(SignalRService);
  notifications: NotificationItem[] = [];
  previewNotifications: NotificationItem[] = [];
  unreadCount = 0;
  panelOpen = false;

  ngOnInit(): void {
    this.notificationService.items$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => this.applyNotifications(items));

    this.notificationService.mine().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      error: (error: unknown) => this.messages.add({
        severity: 'error',
        summary: 'Không tải được thông báo',
        detail: extractErrorMessage(error)
      })
    });

    this.realtime.receiveNotification$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((notification) => {
        this.notificationService.addRealtimeNotification(notification);
        this.messages.add({
          severity: 'info',
          summary: notification.title,
          detail: notification.message,
          life: 5000
        });
      });

    this.realtime.duplicateDetected$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((duplicate) => this.showDuplicateToast(duplicate));

    this.realtime.assignmentStatusChanged$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((assignment) => this.showAssignmentToast(assignment));
  }

  togglePanel(): void {
    this.panelOpen = !this.panelOpen;
  }

  trackNotification(_index: number, notification: NotificationItem): string {
    return notification.id;
  }

  private applyNotifications(items: NotificationItem[]): void {
    this.notifications = items;
    this.recomputeState();
  }

  private recomputeState(): void {
    this.unreadCount = this.notifications.filter((item) => !item.isRead).length;
    this.previewNotifications = this.notifications.slice(0, 5);
  }

  private showDuplicateToast(duplicate: DuplicateReliefRequestResponse): void {
    this.messages.add({
      severity: 'warn',
      summary: 'Phát hiện yêu cầu có thể trùng lặp',
      detail: `${duplicate.requesterName} · ${Math.round(duplicate.distanceMeters)} m`,
      life: 7000
    });
  }

  private showAssignmentToast(assignment: AssignmentResponse): void {
    this.messages.add({
      severity: 'info',
      summary: 'Cập nhật nhiệm vụ cứu trợ',
      detail: `${assignment.requesterName} · ${assignment.status}`,
      life: 5000
    });
  }
}
