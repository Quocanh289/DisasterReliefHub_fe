import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators
} from '@angular/forms';
import { forkJoin } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TextareaModule } from 'primeng/textarea';
import {
  AllocationPlan,
  AllocationPlanItemResponse,
  CreateAllocationPlanDto,
  DisasterEvent,
  InventoryItem,
  Item,
  ReliefRequestResponse,
  VolunteerProfile,
  Warehouse
} from '../../../core/models/models';
import { AllocationPlanService } from '../../../core/services/allocation-plan.service';
import { AuthService } from '../../../core/services/auth.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { ReliefRequestService } from '../../../core/services/relief-request.service';
import { VolunteerService } from '../../../core/services/volunteer.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusTagComponent } from '../../../shared/components/status-tag/status-tag.component';

type PlanItemForm = FormGroup<{
  itemId: FormControl<string>;
  quantity: FormControl<number | null>;
}>;

type PlanAllocationForm = FormGroup<{
  requestId: FormControl<string>;
  warehouseId: FormControl<string>;
  volunteerId: FormControl<string>;
  eta: FormControl<string>;
  items: FormArray<PlanItemForm>;
}>;

interface AllocationRowState {
  warehouseId: string;
  inventories: InventoryItem[];
  loading: boolean;
  error: boolean;
  requestVersion: number;
}

interface AllocationDisplayRow {
  id: string;
  requestName: string;
  warehouseName: string;
  volunteerName: string;
  itemName: string;
  quantity: number;
  eta: string | null;
}

type PlanAction = 'approve' | 'reject';

const integerValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  Number.isInteger(Number(control.value)) ? null : { integer: true };

@Component({
  selector: 'app-coordinator-allocation-plans',
  standalone: true,
  imports: [
    CommonModule,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    ButtonModule,
    DialogModule,
    EmptyStateComponent,
    InputNumberModule,
    InputTextModule,
    SelectModule,
    StatusTagComponent,
    TableModule,
    TextareaModule
  ],
  templateUrl: './coordinator-allocation-plans.component.html',
  styleUrl: './coordinator-allocation-plans.component.scss'
})
export class CoordinatorAllocationPlansComponent implements OnInit {
  private readonly planService = inject(AllocationPlanService);
  private readonly catalog = inject(CatalogService);
  private readonly reliefRequests = inject(ReliefRequestService);
  private readonly volunteersApi = inject(VolunteerService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = this.fb.group({
    eventId: this.fb.nonNullable.control(''),
    note: this.fb.nonNullable.control(''),
    allocations: this.fb.array<PlanAllocationForm>([])
  });
  readonly actionForm = this.fb.nonNullable.group({ note: '' });

  plans: AllocationPlan[] = [];
  events: DisasterEvent[] = [];
  requests: ReliefRequestResponse[] = [];
  pendingRequests: ReliefRequestResponse[] = [];
  warehouses: Warehouse[] = [];
  volunteers: VolunteerProfile[] = [];
  items: Item[] = [];
  allocationRowStates: AllocationRowState[] = [];
  selectedPlan: AllocationPlan | null = null;
  allocationDisplayRows: AllocationDisplayRow[] = [];

  plansLoading = false;
  plansError = false;
  referencesLoading = true;
  referencesError = false;
  creating = false;
  createAttempted = false;
  createDialogVisible = false;
  detailDialogVisible = false;
  detailLoading = false;
  detailError = false;
  actionDialogVisible = false;
  actionSubmitting = false;
  planAction: PlanAction | null = null;
  canCreatePlan = false;
  stockIssueMessage = '';

  private detailRequestVersion = 0;

  ngOnInit(): void {
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.recomputeState());
    this.loadPlans();
    this.loadReferenceData();
    this.addAllocation();
  }

  loadPlans(): void {
    this.plansLoading = true;
    this.plansError = false;
    this.planService.getAll()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plans) => {
          this.plans = [...plans].sort(
            (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
          );
          this.plansLoading = false;
        },
        error: (error: unknown) => {
          this.plansLoading = false;
          this.plansError = true;
          this.showError('Không tải được danh sách phương án', error);
        }
      });
  }

  loadReferenceData(): void {
    this.referencesLoading = true;
    this.referencesError = false;
    forkJoin({
      events: this.catalog.events(),
      requests: this.reliefRequests.list(),
      warehouses: this.catalog.warehouses(),
      volunteers: this.volunteersApi.list(),
      items: this.catalog.items()
    }).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ events, requests, warehouses, volunteers, items }) => {
          this.events = events;
          this.requests = requests;
          this.pendingRequests = requests.filter((request) => request.status === 'Pending');
          this.warehouses = warehouses.filter((warehouse) => warehouse.status === 'Active');
          this.volunteers = volunteers.filter((volunteer) => volunteer.status === 'Available');
          this.items = items;
          this.referencesLoading = false;
          this.recomputeState();
        },
        error: (error: unknown) => {
          this.referencesLoading = false;
          this.referencesError = true;
          this.showError('Không tải được dữ liệu tham chiếu cho phương án', error);
          this.recomputeState();
        }
      });
  }

  openCreateDialog(): void {
    if (this.referencesLoading || this.referencesError) return;
    if (this.form.controls.allocations.length === 0) this.addAllocation();
    this.createAttempted = false;
    this.createDialogVisible = true;
    this.recomputeState();
  }

  closeCreateDialog(): void {
    if (this.creating) return;
    this.createDialogVisible = false;
  }

  addAllocation(): void {
    this.form.controls.allocations.push(this.createAllocationForm());
    this.allocationRowStates.push({
      warehouseId: '',
      inventories: [],
      loading: false,
      error: false,
      requestVersion: 0
    });
    this.recomputeState();
  }

  removeAllocation(index: number): void {
    if (this.form.controls.allocations.length <= 1) return;
    const state = this.allocationRowStates[index];
    if (state) state.requestVersion++;
    this.form.controls.allocations.removeAt(index);
    this.allocationRowStates.splice(index, 1);
    this.recomputeState();
  }

  addItem(index: number): void {
    const allocation = this.form.controls.allocations.at(index);
    if (!allocation) return;
    allocation.controls.items.push(this.createItemForm());
    this.recomputeState();
  }

  removeItem(allocationIndex: number, itemIndex: number): void {
    const allocation = this.form.controls.allocations.at(allocationIndex);
    if (!allocation || allocation.controls.items.length <= 1) return;
    allocation.controls.items.removeAt(itemIndex);
    this.recomputeState();
  }

  onWarehouseChanged(index: number, warehouseId: string | null): void {
    const allocation = this.form.controls.allocations.at(index);
    const state = this.allocationRowStates[index];
    if (!allocation || !state) return;

    state.requestVersion++;
    state.warehouseId = warehouseId ?? '';
    state.inventories = [];
    state.loading = false;
    state.error = false;
    allocation.controls.items.clear();
    allocation.controls.items.push(this.createItemForm());

    if (warehouseId) {
      this.loadInventories(index, warehouseId);
    } else {
      this.recomputeState();
    }
  }

  retryInventories(index: number): void {
    const warehouseId = this.form.controls.allocations.at(index)?.controls.warehouseId.value;
    if (warehouseId) this.loadInventories(index, warehouseId);
  }

  onItemChanged(allocationIndex: number, itemIndex: number): void {
    const item = this.form.controls.allocations.at(allocationIndex)?.controls.items.at(itemIndex);
    if (!item) return;
    this.updateQuantityValidators(allocationIndex, itemIndex);
    this.recomputeState();
  }

  selectedInventory(allocationIndex: number, itemIndex: number): InventoryItem | null {
    const allocation = this.form.controls.allocations.at(allocationIndex);
    const state = this.allocationRowStates[allocationIndex];
    const itemId = allocation?.controls.items.at(itemIndex)?.controls.itemId.value;
    if (!state || !itemId) return null;
    return state.inventories.find((inventory) => inventory.itemId === itemId) ?? null;
  }

  creatorName(createdBy: string): string {
    const user = this.auth.currentUser();
    return user?.userId === createdBy ? user.fullName : createdBy;
  }

  shortId(id: string): string {
    return id.slice(0, 8);
  }

  openPlanDetails(plan: AllocationPlan): void {
    this.selectedPlan = plan;
    this.detailDialogVisible = true;
    this.detailLoading = true;
    this.detailError = false;
    this.recomputeState();
    this.loadPlanDetails(plan.id);
  }

  retryPlanDetails(): void {
    if (!this.selectedPlan) return;
    this.detailLoading = true;
    this.detailError = false;
    this.loadPlanDetails(this.selectedPlan.id);
  }

  openApproveDialog(): void {
    if (!this.selectedPlan || this.selectedPlan.status !== 'Draft') return;
    this.planAction = 'approve';
    this.actionForm.reset({ note: '' });
    this.actionDialogVisible = true;
  }

  openRejectDialog(): void {
    if (!this.selectedPlan || this.selectedPlan.status !== 'Draft') return;
    this.planAction = 'reject';
    this.actionForm.reset({ note: '' });
    this.actionDialogVisible = true;
  }

  closeActionDialog(): void {
    if (this.actionSubmitting) return;
    this.actionDialogVisible = false;
    this.planAction = null;
    this.actionForm.reset({ note: '' });
  }

  confirmPlanAction(): void {
    const plan = this.selectedPlan;
    const action = this.planAction;
    if (!plan || plan.status !== 'Draft' || !action || this.actionSubmitting) return;

    const note = this.actionForm.controls.note.value.trim();
    if (action === 'reject' && !note) {
      this.actionForm.controls.note.markAsTouched();
      return;
    }

    this.actionSubmitting = true;
    const request = action === 'approve'
      ? this.planService.approve(plan.id, note ? { note } : {})
      : this.planService.reject(plan.id, { note });
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (updatedPlan) => {
        this.actionSubmitting = false;
        this.actionDialogVisible = false;
        this.planAction = null;
        this.actionForm.reset({ note: '' });
        this.selectedPlan = updatedPlan;
        this.recomputeState();
        this.messages.add({
          severity: 'success',
          summary: action === 'approve' ? 'Đã phê duyệt phương án' : 'Đã từ chối phương án',
          detail: action === 'approve'
            ? 'Tồn kho đã được giữ và nhiệm vụ được giao theo phương án.'
            : 'Phương án đã được chuyển sang trạng thái Rejected.'
        });
        this.loadPlans();
      },
      error: (error: unknown) => {
        this.actionSubmitting = false;
        const conflict = error instanceof HttpErrorResponse && error.status === 409;
        this.messages.add({
          severity: 'error',
          summary: conflict
            ? 'Không thể phê duyệt phương án'
            : action === 'approve' ? 'Không thể phê duyệt phương án' : 'Không thể từ chối phương án',
          detail: conflict
            ? `${extractErrorMessage(error)} Kho có thể không đủ tồn khả dụng hoặc tình nguyện viên đã chuyển sang Busy.`
            : extractErrorMessage(error)
        });
      }
    });
  }

  createPlan(): void {
    this.createAttempted = true;
    this.form.markAllAsTouched();
    this.recomputeState();
    if (!this.canCreatePlan) {
      if (this.stockIssueMessage) {
        this.messages.add({
          severity: 'warn',
          summary: 'Vượt tồn khả dụng',
          detail: this.stockIssueMessage
        });
      }
      return;
    }

    const values = this.form.getRawValue();
    const payload: CreateAllocationPlanDto = {
      eventId: values.eventId || null,
      note: values.note.trim() || null,
      allocations: values.allocations.map((allocation) => ({
        requestId: allocation.requestId,
        warehouseId: allocation.warehouseId,
        volunteerId: allocation.volunteerId,
        eta: allocation.eta ? new Date(allocation.eta).toISOString() : null,
        items: allocation.items.map((item) => ({
          itemId: item.itemId,
          quantity: Number(item.quantity)
        }))
      }))
    };

    this.creating = true;
    this.recomputeState();
    this.planService.create(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => {
          this.creating = false;
          this.createDialogVisible = false;
          this.resetCreateForm();
          this.messages.add({
            severity: 'success',
            summary: 'Đã tạo phương án nháp',
            detail: 'Phương án được lưu ở trạng thái Draft; tồn kho chưa bị giữ.'
          });
          this.loadPlans();
          this.openPlanDetails(plan);
        },
        error: (error: unknown) => {
          this.creating = false;
          this.recomputeState();
          this.showError('Không thể tạo phương án nháp', error);
        }
      });
  }

  private loadPlanDetails(id: string): void {
    const requestVersion = ++this.detailRequestVersion;
    this.planService.getById(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (plan) => {
          if (requestVersion !== this.detailRequestVersion) return;
          this.selectedPlan = plan;
          this.detailLoading = false;
          this.recomputeState();
        },
        error: (error: unknown) => {
          if (requestVersion !== this.detailRequestVersion) return;
          this.detailLoading = false;
          this.detailError = true;
          this.showError('Không tải được chi tiết phương án', error);
        }
      });
  }

  private loadInventories(index: number, warehouseId: string): void {
    const state = this.allocationRowStates[index];
    if (!state) return;
    const requestVersion = ++state.requestVersion;
    state.warehouseId = warehouseId;
    state.loading = true;
    state.error = false;
    this.recomputeState();

    this.catalog.inventories(warehouseId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (inventories) => {
          if (!this.allocationRowStates.includes(state)
            || requestVersion !== state.requestVersion
            || state.warehouseId !== warehouseId) return;
          state.inventories = inventories;
          state.loading = false;
          this.form.controls.allocations.at(index)?.controls.items.controls.forEach((_, itemIndex) =>
            this.updateQuantityValidators(index, itemIndex)
          );
          this.recomputeState();
        },
        error: (error: unknown) => {
          if (!this.allocationRowStates.includes(state)
            || requestVersion !== state.requestVersion
            || state.warehouseId !== warehouseId) return;
          state.loading = false;
          state.error = true;
          this.recomputeState();
          this.showError('Không tải được tồn khả dụng của kho', error);
        }
      });
  }

  private createAllocationForm(): PlanAllocationForm {
    return this.fb.group({
      requestId: this.fb.nonNullable.control('', Validators.required),
      warehouseId: this.fb.nonNullable.control('', Validators.required),
      volunteerId: this.fb.nonNullable.control('', Validators.required),
      eta: this.fb.nonNullable.control(''),
      items: this.fb.array<PlanItemForm>([this.createItemForm()])
    });
  }

  private createItemForm(): PlanItemForm {
    return this.fb.group({
      itemId: this.fb.nonNullable.control('', Validators.required),
      quantity: this.fb.control<number | null>(1, [
        Validators.required,
        Validators.min(1),
        integerValidator
      ])
    });
  }

  private updateQuantityValidators(allocationIndex: number, itemIndex: number): void {
    const item = this.form.controls.allocations.at(allocationIndex)?.controls.items.at(itemIndex);
    if (!item) return;
    const validators = [Validators.required, Validators.min(1), integerValidator];
    const available = this.selectedInventory(allocationIndex, itemIndex)?.available;
    if (available !== undefined) validators.push(Validators.max(available));
    item.controls.quantity.setValidators(validators);
    item.controls.quantity.updateValueAndValidity({ emitEvent: false });
  }

  private resetCreateForm(): void {
    this.allocationRowStates.forEach((state) => state.requestVersion++);
    this.allocationRowStates = [];
    this.form.reset({ eventId: '', note: '' });
    this.form.controls.allocations.clear();
    this.addAllocation();
    this.createAttempted = false;
  }

  private recomputeState(): void {
    this.allocationDisplayRows = this.selectedPlan?.allocations.map((allocation) =>
      this.toDisplayRow(allocation)
    ) ?? [];
    this.stockIssueMessage = this.findStockIssue();
    this.canCreatePlan = !this.creating
      && !this.referencesLoading
      && !this.referencesError
      && this.form.valid
      && this.form.controls.allocations.length > 0
      && this.inventoriesReady()
      && !this.stockIssueMessage;
  }

  private toDisplayRow(allocation: AllocationPlanItemResponse): AllocationDisplayRow {
    const request = this.requests.find((item) => item.id === allocation.requestId);
    const warehouse = this.warehouses.find((item) => item.id === allocation.warehouseId);
    const volunteer = this.volunteersApiProfile(allocation.volunteerId);
    const item = this.items.find((entry) => entry.id === allocation.itemId);
    return {
      id: allocation.id,
      requestName: request ? `${request.requesterName} · ${request.phone}` : allocation.requestId,
      warehouseName: warehouse?.name ?? allocation.warehouseId,
      volunteerName: volunteer?.fullName ?? allocation.volunteerId,
      itemName: item ? `${item.name} (${item.unit})` : allocation.itemId,
      quantity: allocation.quantity,
      eta: allocation.eta
    };
  }

  private volunteersApiProfile(volunteerId: string): VolunteerProfile | undefined {
    return this.volunteers.find((volunteer) => volunteer.id === volunteerId);
  }

  private inventoriesReady(): boolean {
    return this.form.controls.allocations.controls.every((allocation, index) => {
      const warehouseId = allocation.controls.warehouseId.value;
      if (!warehouseId) return true;
      const state = this.allocationRowStates[index];
      return !!state
        && state.warehouseId === warehouseId
        && !state.loading
        && !state.error;
    });
  }

  private findStockIssue(): string {
    const totals = new Map<string, { quantity: number; available: number; itemName: string; unit: string }>();
    this.form.controls.allocations.controls.forEach((allocation, allocationIndex) => {
      const warehouseId = allocation.controls.warehouseId.value;
      const state = this.allocationRowStates[allocationIndex];
      if (!warehouseId || state?.warehouseId !== warehouseId) return;
      allocation.controls.items.controls.forEach((itemForm) => {
        const itemId = itemForm.controls.itemId.value;
        const inventory = state.inventories.find((entry) => entry.itemId === itemId);
        if (!itemId || !inventory) return;
        const key = `${warehouseId}:${itemId}`;
        const current = totals.get(key);
        totals.set(key, {
          quantity: (current?.quantity ?? 0) + Number(itemForm.controls.quantity.value ?? 0),
          available: inventory.available,
          itemName: inventory.itemName,
          unit: inventory.unit
        });
      });
    });

    for (const total of totals.values()) {
      if (total.quantity > total.available) {
        return `Tổng lượng ${total.itemName} vượt tồn khả dụng (${total.available} ${total.unit}).`;
      }
    }
    return '';
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({
      severity: 'error',
      summary,
      detail: extractErrorMessage(error)
    });
  }
}
