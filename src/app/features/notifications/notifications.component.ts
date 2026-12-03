import { CommonModule, DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { NotificationItem } from '../../core/models/models';
import { NotificationService } from '../../core/services/notification.service';
import { extractErrorMessage } from '../../core/utils/api-error.util';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, DatePipe, EmptyStateComponent],
  template: `
    <section class="page-head">
      <div>
      <h1>Thông báo</h1>
      <p>100 thông báo gần nhất</p>
      </div>
    </section>

    <section class="notification-list card">
      <div class="notification-tabs" role="group" aria-label="Lọc thông báo">
        <button type="button" [attr.aria-pressed]="activeTab === 'all'" [class.active]="activeTab === 'all'" (click)="setActiveTab('all')">Tất cả</button>
        <button type="button" [attr.aria-pressed]="activeTab === 'unread'" [class.active]="activeTab === 'unread'" (click)="setActiveTab('unread')">Chưa đọc ({{ unreadCount }})</button>
      </div>

      <article class="notification" *ngFor="let notification of visibleNotifications" [class.unread]="!notification.isRead">
        <span class="notification-icon" [ngClass]="notificationIconClass(notification.type)">
          <i [class]="notificationIcon(notification.type)" aria-hidden="true"></i>
        </span>
        <div class="notification-content">
          <div class="notification-head">
            <strong>{{ notification.title }}</strong>
            <time [attr.datetime]="notification.createdAt">{{ relativeTime(notification.createdAt) }}</time>
          </div>
          <p>{{ notification.message }}</p>
        </div>
        <span class="unread-dot" *ngIf="!notification.isRead" aria-label="Chưa đọc"></span>
      </article>

      <section *ngIf="visibleNotifications.length === 0">
        <app-empty-state
          [title]="loading ? 'Đang tải thông báo…' : (activeTab === 'unread' ? 'Không có thông báo chưa đọc' : 'Bạn chưa có thông báo')"
          description="Các cập nhật về yêu cầu và nhiệm vụ cứu trợ sẽ xuất hiện tại đây."
        ></app-empty-state>
      </section>
    </section>
  `,
  styles: [`
    .notification-list { padding: 0; overflow: hidden; }
    .notification-tabs { display: flex; gap: 4px; padding: 0 20px; border-bottom: 1px solid var(--border); }
    .notification-tabs button { padding: 12px 14px; border: 0; border-bottom: 2px solid transparent; color: var(--muted); background: transparent; font: inherit; font-weight: 600; cursor: pointer; }
    .notification-tabs button.active { border-color: var(--primary); color: var(--primary); }
    .notification-tabs button:focus-visible { outline: 2px solid var(--primary); outline-offset: -2px; }
    .notification { display: flex; gap: 12px; align-items: flex-start; padding: 14px 20px; border-bottom: 1px solid var(--border); }
    .notification:last-child { border-bottom: 0; }
    .notification.unread { background: #F8FBFF; }
    .notification-icon { display: grid; width: 36px; height: 36px; flex: none; place-items: center; border-radius: 50%; color: var(--primary); background: var(--primary-soft); }
    .notification-icon.success { color: var(--success); background: var(--success-soft); }
    .notification-icon.warning { color: #B45309; background: var(--warning-soft); }
    .notification-icon.neutral { color: var(--muted); background: var(--neutral-soft); }
    .notification-content { flex: 1; min-width: 0; }
    .notification-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
    .notification.unread .notification-head strong { color: var(--text); font-weight: 700; }
    .notification p { margin: 4px 0 0; color: var(--muted); }
    .notification time { flex: none; color: var(--muted); font-size: 12px; white-space: nowrap; }
    .unread-dot { width: 8px; height: 8px; margin-top: 6px; flex: none; border-radius: 50%; background: var(--primary); }
    @media (max-width: 560px) {
      .notification-tabs { padding: 0 12px; }
      .notification-tabs button { padding: 12px 10px; }
      .notification { gap: 10px; padding: 12px; }
      .notification-head { flex-direction: column; gap: 3px; }
    }
  `]
})
export class NotificationsComponent implements OnInit {
  private readonly service = inject(NotificationService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  notifications: NotificationItem[] = [];
  visibleNotifications: NotificationItem[] = [];
  unreadCount = 0;
  loading = true;
  activeTab: 'all' | 'unread' = 'all';

  setActiveTab(tab: 'all' | 'unread'): void {
    this.activeTab = tab;
    this.recomputeState();
  }

  private recomputeState(): void {
    this.unreadCount = 0;
    for (const notification of this.notifications) {
      if (!notification.isRead) this.unreadCount += 1;
    }
    this.visibleNotifications = this.activeTab === 'unread'
      ? this.notifications.filter((item) => !item.isRead)
      : this.notifications;
  }

  notificationIcon(type: string): string {
    if (type === 'Delivered') return 'pi pi-check';
    if (type.includes('Assignment') || type.includes('Warehouse')) return 'pi pi-box';
    if (type === 'Warning' || type === 'Failed') return 'pi pi-exclamation-triangle';
    return 'pi pi-info-circle';
  }

  notificationIconClass(type: string): string {
    if (type === 'Delivered') return 'success';
    if (type === 'Warning' || type === 'Failed') return 'warning';
    if (!type) return 'neutral';
    return '';
  }

  relativeTime(value: string): string {
    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return '';
    const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
    if (minutes < 1) return 'Vừa xong';
    if (minutes < 60) return `${minutes} phút trước`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} giờ trước`;
    const days = Math.floor(hours / 24);
    return `${days} ngày trước`;
  }

  ngOnInit(): void {
    this.service.mine().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (notifications) => {
        this.notifications = notifications;
        this.loading = false;
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.messages.add({
          severity: 'error',
          summary: 'Không tải được thông báo',
          detail: extractErrorMessage(error)
        });
      }
    });
  }
}
