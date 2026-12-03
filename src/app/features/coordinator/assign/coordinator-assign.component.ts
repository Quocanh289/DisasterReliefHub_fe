import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { InventoryItem, ReliefRequestItemResponse, ReliefRequestResponse, ReliefRequestStatus, VolunteerProfile, Warehouse } from '../../../core/models/models';
import { AssignmentService } from '../../../core/services/assignment.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { ReliefRequestService } from '../../../core/services/relief-request.service';
import { VolunteerService } from '../../../core/services/volunteer.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusTagComponent } from '../../../shared/components/status-tag/status-tag.component';
import { UrgencyBadgeComponent } from '../../../shared/components/urgency-badge/urgency-badge.component';

type AllocationGroup = FormGroup<{
  itemId: FormControl<string>;
  quantity: FormControl<number | null>;
}>;

interface SelectOption {
  label: string;
  value: string;
}

const integerValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  Number.isInteger(Number(control.value)) ? null : { integer: true };

@Component({
  selector: 'app-coordinator-assign',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    EmptyStateComponent,
    InputNumberModule,
    InputTextModule,
    SelectModule,
    StatusTagComponent,
    UrgencyBadgeComponent
  ],
  templateUrl: './coordinator-assign.component.html',
  styleUrl: './coordinator-assign.component.scss'
})
export class CoordinatorAssignComponent implements OnInit {
  private readonly assignments = inject(AssignmentService);
  private readonly catalog = inject(CatalogService);
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);
  private readonly reliefRequests = inject(ReliefRequestService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly volunteersApi = inject(VolunteerService);
  private readonly destroyRef = inject(DestroyRef);

  requests: ReliefRequestResponse[] = [];
  assignableRequests: ReliefRequestResponse[] = [];
  warehouses: Warehouse[] = [];
  warehouseOptions: SelectOption[] = [];
  volunteers: VolunteerProfile[] = [];
  availableVolunteers: VolunteerProfile[] = [];
  requestOptions: SelectOption[] = [];
  volunteerOptions: SelectOption[] = [];
  selectedRequest: ReliefRequestResponse | null = null;
  canSubmit = false;
  hasInventoryLoaded = false;
  inventories: InventoryItem[] = [];
  requestsLoading = true;
  warehousesLoading = true;
  volunteersLoading = true;
  inventoriesLoading = false;
  requestsError = false;
  warehousesError = false;
  volunteersError = false;
  inventoriesError = false;
  inventoriesLoaded = false;
  saving = false;
  private preferredRequestId: string | null = null;
  private inventoryRequestVersion = 0;

  readonly form = this.fb.group({
    requestId: this.fb.nonNullable.control('', Validators.required),
    warehouseId: this.fb.nonNullable.control('', Validators.required),
    volunteerId: this.fb.nonNullable.control('', Validators.required),
    eta: this.fb.nonNullable.control(''),
    note: this.fb.nonNullable.control(''),
    items: this.fb.array<AllocationGroup>([])
  });

  ngOnInit(): void {
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.recomputeState());
    this.recomputeState();
    this.preferredRequestId = this.route.snapshot.queryParamMap.get('requestId');
    this.loadRequests();
    this.loadWarehouses();
    this.loadVolunteers();
  }

  get allocations(): FormArray<AllocationGroup> {
    return this.form.controls.items;
  }

  private recomputeState(): void {
    this.assignableRequests = this.requests.filter((request) =>
      request.status === 'Pending' || request.status === 'PartiallyAssigned'
    );
    this.availableVolunteers = this.volunteers.filter((volunteer) => volunteer.status === 'Available');
    this.requestOptions = this.assignableRequests.map((request) => ({
      label: `${request.requesterName} · ${request.phone} · Mức ${request.urgency} · ${this.requestStatusLabel(request.status)}`,
      value: request.id
    }));
    this.warehouseOptions = this.warehouses.map((warehouse) => ({
      label: warehouse.name + (warehouse.address ? ` · ${warehouse.address}` : ''),
      value: warehouse.id
    }));
    this.volunteerOptions = this.availableVolunteers.map((volunteer) => ({
      label: `${volunteer.fullName} · ${volunteer.currentLoad} nhiệm vụ · ${volunteer.serviceRadiusKm} km`,
      value: volunteer.id
    }));
    this.selectedRequest = this.assignableRequests.find((request) => request.id === this.form.controls.requestId.value) ?? null;
    this.hasInventoryLoaded = this.inventoriesLoaded && !this.inventoriesError;
    this.canSubmit = !this.saving
      && !this.requestsLoading
      && !this.warehousesLoading
      && !this.volunteersLoading
      && !this.inventoriesLoading
      && !this.inventoriesError
      && this.inventoriesLoaded
      && this.allocations.length > 0
      && this.form.valid
      && this.allocations.controls.every((_, index) => this.allocationMessage(index) === null);
  }

  loadRequests(): void {
    this.requestsLoading = true;
    this.requestsError = false;
    this.recomputeState();
    this.reliefRequests.list().subscribe({
      next: (requests) => {
        this.requests = requests;
        this.requestsLoading = false;
        this.recomputeState();
        const preferred = this.preferredRequestId;
        if (preferred && this.assignableRequests.some((request) => request.id === preferred)) {
          this.form.controls.requestId.setValue(preferred);
          this.onRequestChanged(preferred);
        }
      },
      error: (error: unknown) => {
        this.requestsLoading = false;
        this.requestsError = true;
        this.recomputeState();
        this.showError('Không tải được danh sách yêu cầu', error);
      }
    });
  }

  loadWarehouses(): void {
    this.warehousesLoading = true;
    this.warehousesError = false;
    this.recomputeState();
    this.catalog.warehouses().subscribe({
      next: (warehouses) => {
        this.warehouses = warehouses;
        this.warehousesLoading = false;
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.warehousesLoading = false;
        this.warehousesError = true;
        this.recomputeState();
        this.showError('Không tải được danh sách kho', error);
      }
    });
  }

  loadVolunteers(): void {
    this.volunteersLoading = true;
    this.volunteersError = false;
    this.recomputeState();
    this.volunteersApi.list().subscribe({
      next: (volunteers) => {
        this.volunteers = volunteers;
        this.volunteersLoading = false;
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.volunteersLoading = false;
        this.volunteersError = true;
        this.recomputeState();
        this.showError('Không tải được danh sách tình nguyện viên', error);
      }
    });
  }

  onRequestChanged(requestId: string | null): void {
    const request = this.assignableRequests.find((entry) => entry.id === requestId);
    this.allocations.clear();
    if (request) {
      for (const item of request.items) {
        const remaining = this.remainingQuantity(item);
        if (remaining > 0) this.allocations.push(this.createAllocation(item, remaining));
      }
    }
    this.updateAllocationValidators();
  }

  onWarehouseChanged(warehouseId: string | null): void {
    const requestVersion = ++this.inventoryRequestVersion;
    this.inventories = [];
    this.inventoriesLoaded = false;
    this.inventoriesError = false;
    if (!warehouseId) {
      this.inventoriesLoading = false;
      this.updateAllocationValidators();
      this.recomputeState();
      return;
    }

    this.inventoriesLoading = true;
    this.recomputeState();
    this.catalog.inventories(warehouseId).subscribe({
      next: (inventories) => {
        if (requestVersion !== this.inventoryRequestVersion) return;
        this.inventories = inventories;
        this.inventoriesLoading = false;
        this.inventoriesLoaded = true;
        this.updateAllocationValidators();
      },
      error: (error: unknown) => {
        if (requestVersion !== this.inventoryRequestVersion) return;
        this.inventoriesLoading = false;
        this.inventoriesError = true;
        this.recomputeState();
        this.showError('Không tải được tồn khả dụng của kho', error);
      }
    });
  }

  loadInventories(): void {
    this.onWarehouseChanged(this.form.controls.warehouseId.value);
  }

  allocationItem(index: number): ReliefRequestItemResponse | null {
    const itemId = this.allocations.at(index)?.controls.itemId.value;
    return this.selectedRequest?.items.find((item) => item.itemId === itemId) ?? null;
  }

  remainingQuantity(item: ReliefRequestItemResponse): number {
    return Math.max(0, item.quantityNeeded - item.quantityFulfilled);
  }

  remainingForIndex(index: number): number {
    const item = this.allocationItem(index);
    return item ? this.remainingQuantity(item) : 0;
  }

  isOutOfStock(itemId: string): boolean {
    const available = this.availableQuantity(itemId);
    return available !== null && available <= 0;
  }

  allocationExceedsLimits(index: number): boolean {
    const allocation = this.allocations.at(index);
    const item = this.allocationItem(index);
    const quantity = allocation?.controls.quantity.value;
    if (!allocation || !item || quantity === null || quantity === undefined) return false;
    const available = this.availableQuantity(item.itemId);
    return quantity > this.remainingQuantity(item) || (available !== null && quantity > available);
  }

  availableQuantity(itemId: string): number | null {
    if (!this.form.controls.warehouseId.value || !this.inventoriesLoaded || this.inventoriesError) return null;
    return this.inventories.find((inventory) => inventory.itemId === itemId)?.available ?? 0;
  }

  allocationMessage(index: number): string | null {
    const allocation = this.allocations.at(index);
    const item = this.allocationItem(index);
    if (!allocation || !item) return null;
    const quantity = allocation.controls.quantity.value;
    if (quantity === null || quantity < 1) return 'Số lượng phải lớn hơn 0.';
    if (allocation.controls.quantity.hasError('integer')) return 'Số lượng phải là số nguyên.';
    const remaining = this.remainingQuantity(item);
    if (quantity > remaining) return `Vượt nhu cầu còn thiếu (${remaining} ${item.unit}).`;
    const available = this.availableQuantity(item.itemId);
    if (available !== null && quantity > available) return `Vượt tồn khả dụng tại kho (${available} ${item.unit}).`;
    return null;
  }

  urgencyLevel(level: number): 1 | 2 | 3 | 4 | 5 {
    return Math.max(1, Math.min(5, Math.round(level))) as 1 | 2 | 3 | 4 | 5;
  }

  submit(): void {
    if (!this.canSubmit) {
      this.form.markAllAsTouched();
      return;
    }

    const values = this.form.getRawValue();
    const payload = {
      requestId: values.requestId,
      warehouseId: values.warehouseId,
      volunteerId: values.volunteerId,
      eta: values.eta ? new Date(values.eta).toISOString() : null,
      note: values.note.trim() || null,
      items: values.items.map(({ itemId, quantity }) => ({
        itemId,
        quantity: Number(quantity)
      }))
    };

    this.saving = true;
    this.recomputeState();
    this.assignments.create(payload).subscribe({
      next: () => {
        this.saving = false;
        this.recomputeState();
        this.messages.add({
          severity: 'success',
          summary: 'Đã phân công yêu cầu',
          detail: 'Tình nguyện viên và vật tư đã được phân công.'
        });
        void this.router.navigate(['/coordinator/requests']);
      },
      error: (error: unknown) => {
        this.saving = false;
        this.recomputeState();
        this.showError('Không thể tạo phân công', error);
      }
    });
  }

  goBack(): void {
    void this.router.navigate(['/coordinator/requests']);
  }

  private createAllocation(item: ReliefRequestItemResponse, quantity: number): AllocationGroup {
    return this.fb.group({
      itemId: this.fb.nonNullable.control(item.itemId),
      quantity: this.fb.control<number | null>(quantity, [
        Validators.required,
        Validators.min(1),
        integerValidator,
        Validators.max(this.remainingQuantity(item))
      ])
    });
  }

  private updateAllocationValidators(): void {
    this.allocations.controls.forEach((allocation, index) => {
      const item = this.allocationItem(index);
      if (!item) return;
      const validators = [
        Validators.required,
        Validators.min(1),
        integerValidator,
        Validators.max(this.remainingQuantity(item))
      ];
      const available = this.availableQuantity(item.itemId);
      if (available !== null) validators.push(Validators.max(available));
      allocation.controls.quantity.setValidators(validators);
      allocation.controls.quantity.updateValueAndValidity({ emitEvent: false });
    });
    this.recomputeState();
  }

  private requestStatusLabel(status: ReliefRequestStatus): string {
    return status === 'PartiallyAssigned' ? 'Phân công một phần' : 'Chờ xử lý';
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({
      severity: 'error',
      summary,
      detail: extractErrorMessage(error)
    });
  }
}
