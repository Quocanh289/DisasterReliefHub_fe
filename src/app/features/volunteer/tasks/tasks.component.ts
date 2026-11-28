import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { AbstractControl, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TextareaModule } from 'primeng/textarea';
import { AssignmentResponse, AssignmentStatus, GeoLocation, Warehouse } from '../../../core/models/models';
import { AssignmentService } from '../../../core/services/assignment.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MapMarker, MapPickerComponent } from '../../../shared/components/map-picker/map-picker.component';
import { StatusTagComponent } from '../../../shared/components/status-tag/status-tag.component';

type AssignmentTab = 'active' | 'completed' | 'failed';
type FailureForm = FormGroup<{ note: FormControl<string> }>;

const trimmedNoteValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  typeof control.value === 'string' && control.value.trim().length >= 5 ? null : { trimmedMinLength: true };

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    DialogModule,
    EmptyStateComponent,
    MapPickerComponent,
    StatusTagComponent,
    TableModule,
    TabsModule,
    TextareaModule
  ],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.scss'
})
export class TasksComponent implements OnInit {
  private readonly assignmentsApi = inject(AssignmentService);
  private readonly catalog = inject(CatalogService);
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);

  assignments: AssignmentResponse[] = [];
  warehouses: Warehouse[] = [];
  loading = true;
  warehousesLoading = true;
  loadError = false;
  warehousesError = false;
  activeTab: AssignmentTab = 'active';
  selectedAssignmentId: string | null = null;
  updatingId: string | null = null;
  failureDialogVisible = false;
  failureAssignment: AssignmentResponse | null = null;
  readonly failureForm: FailureForm = this.fb.nonNullable.group({
    note: ['', [Validators.required, trimmedNoteValidator, Validators.maxLength(500)]]
  });

  ngOnInit(): void {
    this.loadAssignments();
    this.loadWarehouses();
  }

  get activeAssignments(): AssignmentResponse[] {
    return this.assignments.filter((assignment) =>
      assignment.status === 'Pending' || assignment.status === 'Accepted' || assignment.status === 'InTransit'
    );
  }

  get completedAssignments(): AssignmentResponse[] {
    return this.assignments.filter((assignment) => assignment.status === 'Delivered');
  }

  get failedAssignments(): AssignmentResponse[] {
    return this.assignments.filter((assignment) => assignment.status === 'Failed');
  }

  get visibleAssignments(): AssignmentResponse[] {
    if (this.activeTab === 'completed') return this.completedAssignments;
    if (this.activeTab === 'failed') return this.failedAssignments;
    return this.activeAssignments;
  }

  get selectedAssignment(): AssignmentResponse | null {
    return this.visibleAssignments.find((assignment) => assignment.id === this.selectedAssignmentId)
      ?? this.visibleAssignments[0]
      ?? null;
  }

  get selectedWarehouse(): Warehouse | null {
    const assignment = this.selectedAssignment;
    return this.warehouses.find((warehouse) => warehouse.id === assignment?.warehouseId) ?? null;
  }

  get mapMarkers(): MapMarker[] {
    const warehouse = this.selectedWarehouse;
    if (!warehouse?.location) return [];
    return [{
      location: warehouse.location,
      label: `Kho lấy hàng: ${warehouse.name}`,
      color: 'green'
    }];
  }

  get mapCenter(): GeoLocation | null {
    return this.selectedWarehouse?.location ?? null;
  }

  get counts(): Record<AssignmentTab, number> {
    return {
      active: this.activeAssignments.length,
      completed: this.completedAssignments.length,
      failed: this.failedAssignments.length
    };
  }

  changeTab(value: string | number): void {
    if (value !== 'active' && value !== 'completed' && value !== 'failed') return;
    this.activeTab = value;
    this.selectedAssignmentId = this.visibleAssignments[0]?.id ?? null;
  }

  selectAssignment(id: string): void {
    this.selectedAssignmentId = id;
  }

  nextStatus(status: AssignmentStatus): Exclude<AssignmentStatus, 'Pending'> | null {
    if (status === 'Pending') return 'Accepted';
    if (status === 'Accepted') return 'InTransit';
    if (status === 'InTransit') return 'Delivered';
    return null;
  }

  nextStatusLabel(status: AssignmentStatus): string {
    if (status === 'Pending') return 'Nhận nhiệm vụ';
    if (status === 'Accepted') return 'Bắt đầu giao hàng';
    return 'Đã giao thành công';
  }

  canReportFailure(status: AssignmentStatus): boolean {
    return status === 'Pending' || status === 'Accepted' || status === 'InTransit';
  }

  openFailureDialog(assignment: AssignmentResponse): void {
    if (this.updatingId) return;
    this.failureAssignment = assignment;
    this.failureForm.reset({ note: '' });
    this.failureDialogVisible = true;
  }

  submitFailure(): void {
    if (!this.failureAssignment || this.failureForm.invalid || this.updatingId) {
      this.failureForm.markAllAsTouched();
      return;
    }
    this.updateStatus(this.failureAssignment, 'Failed', this.failureForm.controls.note.value.trim());
  }

  updateAssignmentStatus(assignment: AssignmentResponse): void {
    const status = this.nextStatus(assignment.status);
    if (!status || this.updatingId) return;
    this.updateStatus(assignment, status, null);
  }

  loadAssignments(): void {
    this.loading = true;
    this.loadError = false;
    this.assignmentsApi.mine().subscribe({
      next: (assignments) => {
        this.assignments = assignments;
        this.loading = false;
        if (!this.visibleAssignments.some((assignment) => assignment.id === this.selectedAssignmentId)) {
          this.selectedAssignmentId = this.visibleAssignments[0]?.id ?? null;
        }
      },
      error: (error: unknown) => {
        this.loading = false;
        this.loadError = true;
        this.showError('Không tải được nhiệm vụ', error);
      }
    });
  }

  loadWarehouses(): void {
    this.warehousesLoading = true;
    this.warehousesError = false;
    this.catalog.warehouses().subscribe({
      next: (warehouses) => {
        this.warehouses = warehouses;
        this.warehousesLoading = false;
      },
      error: (error: unknown) => {
        this.warehousesLoading = false;
        this.warehousesError = true;
        this.showError('Không tải được vị trí kho', error);
      }
    });
  }

  private updateStatus(
    assignment: AssignmentResponse,
    status: Exclude<AssignmentStatus, 'Pending'>,
    note: string | null
  ): void {
    this.updatingId = assignment.id;
    this.assignmentsApi.updateStatus(assignment.id, { status, note }).subscribe({
      next: (updated) => {
        this.assignments = this.assignments.map((entry) => entry.id === updated.id ? updated : entry);
        this.updatingId = null;
        this.failureDialogVisible = false;
        this.failureAssignment = null;
        if (!this.visibleAssignments.some((entry) => entry.id === this.selectedAssignmentId)) {
          this.selectedAssignmentId = this.visibleAssignments[0]?.id ?? null;
        }
        this.messages.add({
          severity: 'success',
          summary: 'Đã cập nhật nhiệm vụ',
          detail: `Trạng thái mới: ${this.statusLabel(updated.status)}.`
        });
      },
      error: (error: unknown) => {
        this.updatingId = null;
        this.showError('Không thể cập nhật trạng thái nhiệm vụ', error);
      }
    });
  }

  private statusLabel(status: AssignmentStatus): string {
    const labels: Record<AssignmentStatus, string> = {
      Pending: 'Chờ nhận',
      Accepted: 'Đã nhận',
      InTransit: 'Đang giao',
      Delivered: 'Đã giao',
      Failed: 'Thất bại'
    };
    return labels[status];
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({
      severity: 'error',
      summary,
      detail: extractErrorMessage(error)
    });
  }
}
