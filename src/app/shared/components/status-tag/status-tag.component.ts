import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

type StatusTone = 'success' | 'info' | 'warn' | 'danger' | 'neutral';

@Component({
  selector: 'app-status-tag',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="status-tag" [ngClass]="'status-tag-' + tone" [attr.aria-label]="status">
      {{ status }}
    </span>
  `,
  styles: [`
    .status-tag {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.5;
      white-space: nowrap;
    }
    .status-tag-info { color: var(--primary); background: var(--primary-soft); }
    .status-tag-warn { color: #B45309; background: var(--warning-soft); }
    .status-tag-danger { color: var(--danger); background: var(--danger-soft); }
    .status-tag-success { color: var(--success); background: var(--success-soft); }
    .status-tag-neutral { color: var(--muted); background: var(--neutral-soft); }
  `]
})
export class StatusTagComponent {
  @Input({ required: true }) status = '';

  get tone(): StatusTone {
    switch (this.status) {
      case 'Pending':
      case 'Draft':
        return 'info';
      case 'PartiallyAssigned':
      case 'Assigned':
      case 'Accepted':
      case 'InTransit':
      case 'Busy':
        return 'warn';
      case 'Fulfilled':
      case 'Delivered':
      case 'Available':
      case 'Approved':
        return 'success';
      case 'Failed':
      case 'Rejected':
        return 'danger';
      case 'Cancelled':
      case 'Offline':
      case 'Superseded':
        return 'neutral';
      default:
        return 'neutral';
    }
  }
}
