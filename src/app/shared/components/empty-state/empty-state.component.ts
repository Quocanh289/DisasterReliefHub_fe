import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section class="empty-state" role="status">
      <span class="empty-icon" aria-hidden="true"><i class="pi pi-inbox"></i></span>
      <h2>{{ title }}</h2>
      <p *ngIf="description">{{ description }}</p>
    </section>
  `,
  styles: [`
    .empty-state { display: grid; justify-items: center; padding: 40px 20px; text-align: center; }
    .empty-icon {
      display: grid;
      width: 48px;
      height: 48px;
      place-items: center;
      border-radius: 50%;
      color: var(--primary);
      background: var(--primary-soft);
      font-size: 20px;
    }
    .empty-state h2 { margin: 12px 0 0; color: var(--text); font-size: 16px; }
    .empty-state p { max-width: 440px; margin: 6px 0 0; color: var(--muted); }
  `]
})
export class EmptyStateComponent {
  @Input() title = 'Chưa có dữ liệu';
  @Input() description = '';
}
