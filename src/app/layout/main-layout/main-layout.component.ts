import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { extractErrorMessage } from '../../core/utils/api-error.util';
import { Role } from '../../core/models/models';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import { NotificationBellComponent } from '../../shared/components/notification-bell/notification-bell.component';
import { SignalRService } from '../../core/services/signalr.service';

interface MenuItem {
  label: string;
  icon: string;
  route: string;
}

const MENU_ITEMS_BY_ROLE: Record<Role, MenuItem[]> = {
  Requester: [
    { label: 'Gửi yêu cầu', icon: 'pi pi-plus-circle', route: '/requester/new' },
    { label: 'Yêu cầu của tôi', icon: 'pi pi-list', route: '/requester/my' }
  ],
  Volunteer: [
    { label: 'Nhiệm vụ của tôi', icon: 'pi pi-truck', route: '/volunteer/assignments' },
    { label: 'Hồ sơ của tôi', icon: 'pi pi-user', route: '/volunteer/profile' }
  ],
  Coordinator: [
    { label: 'Yêu cầu cứu trợ', icon: 'pi pi-map-marker', route: '/coordinator/requests' },
    { label: 'Yêu cầu trùng lặp', icon: 'pi pi-clone', route: '/coordinator/duplicates' },
    { label: 'Phương án phân bổ', icon: 'pi pi-sitemap', route: '/coordinator/plans' },
    { label: 'Tình nguyện viên', icon: 'pi pi-users', route: '/coordinator/volunteers' },
    { label: 'Tồn kho', icon: 'pi pi-box', route: '/admin/inventory' }
  ],
  Admin: [
    { label: 'Yêu cầu cứu trợ', icon: 'pi pi-map-marker', route: '/coordinator/requests' },
    { label: 'Yêu cầu trùng lặp', icon: 'pi pi-clone', route: '/coordinator/duplicates' },
    { label: 'Phương án phân bổ', icon: 'pi pi-sitemap', route: '/coordinator/plans' },
    { label: 'Tình nguyện viên', icon: 'pi pi-users', route: '/coordinator/volunteers' },
    { label: 'Tồn kho', icon: 'pi pi-box', route: '/admin/inventory' },
    { label: 'Danh mục', icon: 'pi pi-cog', route: '/admin/catalog' },
    { label: 'Nhật ký hệ thống', icon: 'pi pi-history', route: '/admin/audit-logs' }
  ]
};

const NAV_LABELS: Record<Role, string> = {
  Requester: 'Người yêu cầu',
  Volunteer: 'Tình nguyện viên',
  Coordinator: 'Điều phối viên',
  Admin: 'Quản trị'
};

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive, ToastModule, NotificationBellComponent],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.scss'
})
export class MainLayoutComponent implements OnInit {
  readonly auth = inject(AuthService);
  private readonly realtime = inject(SignalRService);
  private readonly catalog = inject(CatalogService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  menuOpen = false;
  menu: MenuItem[] = [];
  activeEvent = 'Chưa có sự kiện đang hoạt động';

  get navLabel(): string {
    return NAV_LABELS[this.auth.currentUser()?.role ?? 'Requester'];
  }

  ngOnInit(): void {
    const role = this.auth.currentUser()?.role;
    this.menu = role ? MENU_ITEMS_BY_ROLE[role] : [];

    this.catalog.events().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (events) => {
        this.activeEvent = events.find((event) => event.isActive)?.name
          ?? events[0]?.name
          ?? 'Chưa có sự kiện đang hoạt động';
      },
      error: (error: unknown) => this.messages.add({
        severity: 'error',
        summary: 'Không tải được sự kiện',
        detail: extractErrorMessage(error)
      })
    });
  }

  closeMenu(): void {
    this.menuOpen = false;
  }

  logout(): void {
    void this.realtime.disconnect();
    this.auth.logout();
  }
}
