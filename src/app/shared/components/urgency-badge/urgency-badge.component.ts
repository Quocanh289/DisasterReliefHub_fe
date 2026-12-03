import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-urgency-badge',
  standalone: true,
  template: `
    <span
      class="urgency-badge"
      [class.urgency-low]="level <= 2"
      [class.urgency-medium]="level === 3"
      [class.urgency-high]="level >= 4"
      [attr.aria-label]="label"
      [title]="label"
    >{{ level }}</span>
  `,
  styles: [`
    .urgency-badge {
      display: inline-grid;
      width: 24px;
      height: 24px;
      place-items: center;
      border-radius: 6px;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      line-height: 1;
    }
    .urgency-low { background: #60A5FA; }
    .urgency-medium { background: var(--warning); }
    .urgency-high { background: var(--danger); }
  `]
})
export class UrgencyBadgeComponent {
  @Input({ required: true }) level: 1 | 2 | 3 | 4 | 5 = 1;

  get label(): string {
    return `Mức khẩn cấp ${this.level}`;
  }
}
