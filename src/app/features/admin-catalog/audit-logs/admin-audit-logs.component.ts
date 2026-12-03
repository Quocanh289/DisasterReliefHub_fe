import { CommonModule, DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { PaginatorModule } from 'primeng/paginator';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { AuditLogItem, AuditLogQuery, PagedResult } from '../../../core/models/models';
import { AuditLogService } from '../../../core/services/audit-log.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

interface AuditActionOption {
  label: string;
  value: string;
}

@Component({
  selector: 'app-admin-audit-logs',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    ReactiveFormsModule,
    ButtonModule,
    DialogModule,
    EmptyStateComponent,
    InputTextModule,
    PaginatorModule,
    SelectModule,
    TableModule
  ],
  templateUrl: './admin-audit-logs.component.html',
  styleUrl: './admin-audit-logs.component.scss'
})
export class AdminAuditLogsComponent implements OnInit {
  private readonly auditLogs = inject(AuditLogService);
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly filters = this.fb.nonNullable.group({
    action: '',
    from: '',
    to: ''
  });
  readonly actionOptions: AuditActionOption[] = [
    { label: 'Tất cả hành động', value: '' },
    { label: 'Phê duyệt phương án', value: 'ApproveAllocationPlan' },
    { label: 'Từ chối phương án', value: 'RejectAllocationPlan' },
    { label: 'Xử lý yêu cầu trùng', value: 'ResolveDuplicateRequest' },
    { label: 'Phân công thủ công', value: 'ManualAssign' }
  ];
  readonly pageSizeOptions = [10, 20, 50, 100];
  readonly pageReportTemplate = 'Hiển thị {first}–{last} trên {totalRecords} nhật ký';

  items: AuditLogItem[] = [];
  loading = false;
  loadError = false;
  filterError = '';
  page = 1;
  pageSize = 20;
  first = 0;
  totalCount = 0;
  selectedItem: AuditLogItem | null = null;
  beforeJsonText = '';
  afterJsonText = '';
  detailDialogVisible = false;

  private requestVersion = 0;

  ngOnInit(): void {
    this.loadPage();
  }

  applyFilters(): void {
    this.page = 1;
    this.first = 0;
    this.loadPage();
  }

  resetFilters(): void {
    this.filters.reset({ action: '', from: '', to: '' });
    this.page = 1;
    this.pageSize = 20;
    this.first = 0;
    this.loadPage();
  }

  onPageChange(event: { first?: number | null; rows?: number | null; page?: number | null }): void {
    this.first = event.first ?? 0;
    this.pageSize = event.rows ?? this.pageSize;
    this.page = (event.page ?? Math.floor(this.first / this.pageSize)) + 1;
    this.loadPage();
  }

  showComparison(item: AuditLogItem): void {
    this.selectedItem = item;
    this.beforeJsonText = this.formatJson(item.beforeJson);
    this.afterJsonText = this.formatJson(item.afterJson);
    this.detailDialogVisible = true;
  }

  retry(): void {
    this.loadPage();
  }

  private loadPage(): void {
    const query = this.buildQuery();
    if (!query) {
      this.requestVersion++;
      this.loading = false;
      return;
    }

    const requestVersion = ++this.requestVersion;
    this.loading = true;
    this.loadError = false;
    this.filterError = '';
    this.auditLogs.query(query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result: PagedResult<AuditLogItem>) => {
          if (requestVersion !== this.requestVersion) return;
          this.items = result.items;
          this.page = result.page;
          this.pageSize = result.pageSize;
          this.first = (result.page - 1) * result.pageSize;
          this.totalCount = result.totalCount;
          this.loading = false;
        },
        error: (error: unknown) => {
          if (requestVersion !== this.requestVersion) return;
          this.loading = false;
          this.loadError = true;
          this.items = [];
          this.totalCount = 0;
          this.messages.add({
            severity: 'error',
            summary: 'Không tải được nhật ký hệ thống',
            detail: extractErrorMessage(error)
          });
        }
      });
  }

  private buildQuery(): AuditLogQuery | null {
    const values = this.filters.getRawValue();
    const from = values.from ? this.toUtcIso(values.from) : undefined;
    const to = values.to ? this.toUtcIso(values.to) : undefined;

    if (values.from && !from || values.to && !to) {
      this.filterError = 'Thời gian lọc không hợp lệ.';
      return null;
    }
    if (from && to && new Date(from).getTime() > new Date(to).getTime()) {
      this.filterError = 'Thời gian bắt đầu không được sau thời gian kết thúc.';
      return null;
    }

    const query: AuditLogQuery = {
      page: this.page,
      pageSize: this.pageSize
    };
    if (values.action) query.action = values.action;
    if (from) query.from = from;
    if (to) query.to = to;
    return query;
  }

  private toUtcIso(value: string): string | null {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  private formatJson(value: string | null): string {
    if (value === null) return 'null';
    try {
      return JSON.stringify(JSON.parse(value), null, 2) ?? value;
    } catch {
      return value;
    }
  }
}
