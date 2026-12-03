import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { DisasterEvent, GeoLocation, ReliefRequestResponse, VolunteerProfile, Warehouse } from '../../../core/models/models';
import { CatalogService } from '../../../core/services/catalog.service';
import { ReliefRequestService } from '../../../core/services/relief-request.service';
import { VolunteerService } from '../../../core/services/volunteer.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MapMarker, MapPickerComponent } from '../../../shared/components/map-picker/map-picker.component';
import { StatusTagComponent } from '../../../shared/components/status-tag/status-tag.component';
import { UrgencyBadgeComponent } from '../../../shared/components/urgency-badge/urgency-badge.component';

interface FilterOption<T> {
  label: string;
  value: T;
}

@Component({
  selector: 'app-coordinator-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    EmptyStateComponent,
    InputTextModule,
    MapPickerComponent,
    SelectModule,
    StatusTagComponent,
    TableModule,
    UrgencyBadgeComponent
  ],
  templateUrl: './coordinator-dashboard.component.html',
  styleUrl: './coordinator-dashboard.component.scss'
})
export class CoordinatorDashboardComponent implements OnInit {
  private readonly catalog = inject(CatalogService);
  private readonly messages = inject(MessageService);
  private readonly reliefRequests = inject(ReliefRequestService);
  private readonly router = inject(Router);
  private readonly volunteersApi = inject(VolunteerService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  requests: ReliefRequestResponse[] = [];
  filteredRequests: ReliefRequestResponse[] = [];
  events: DisasterEvent[] = [];
  warehouses: Warehouse[] = [];
  volunteers: VolunteerProfile[] = [];
  assignedCount = 0;
  pendingCount = 0;
  urgentCount = 0;
  fulfilledCount = 0;
  mapMarkers: MapMarker[] = [];
  mapCenter: GeoLocation | null = null;
  requestsLoading = true;
  eventsLoading = true;
  warehousesLoading = true;
  volunteersLoading = true;
  requestsError = false;
  eventsError = false;
  warehousesError = false;
  volunteersError = false;
  focusedLocation: GeoLocation | null = null;

  readonly filters = this.fb.nonNullable.group({
    eventId: '',
    status: '',
    urgency: '',
    search: ''
  });

  readonly eventOptions: FilterOption<string>[] = [{ label: 'Tất cả sự kiện', value: '' }];
  readonly statusOptions: FilterOption<string>[] = [
    { label: 'Tất cả trạng thái', value: '' },
    { label: 'Chờ xử lý', value: 'Pending' },
    { label: 'Phân công một phần', value: 'PartiallyAssigned' },
    { label: 'Đã phân công', value: 'Assigned' },
    { label: 'Hoàn thành', value: 'Fulfilled' },
    { label: 'Đã hủy', value: 'Cancelled' }
  ];
  readonly urgencyOptions: FilterOption<string>[] = [
    { label: 'Tất cả mức khẩn cấp', value: '' },
    { label: 'Khẩn cấp (4–5)', value: 'high' },
    { label: 'Mức 3', value: 'medium' },
    { label: 'Mức 1–2', value: 'low' }
  ];

  ngOnInit(): void {
    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.recomputeState());
    this.recomputeState();
    this.loadRequests();
    this.loadEvents();
    this.loadWarehouses();
    this.loadVolunteers();
  }

  private recomputeState(): void {
    const { eventId, status, urgency, search } = this.filters.getRawValue();
    const query = search.trim().toLocaleLowerCase();
    this.filteredRequests = this.requests.filter((request) =>
      (!eventId || request.eventId === eventId)
      && (!status || request.status === status)
      && (!query || request.requesterName.toLocaleLowerCase().includes(query) || request.phone.includes(query))
      && (!urgency
        || (urgency === 'high' && request.urgency >= 4)
        || (urgency === 'medium' && request.urgency === 3)
        || (urgency === 'low' && request.urgency <= 2))
    );
    const requestMarkers: MapMarker[] = this.filteredRequests.map((request) => ({
      location: request.location,
      label: `${request.requesterName} · Khẩn cấp ${request.urgency} · ${request.affectedPeople} người`,
      color: request.urgency >= 4 ? 'red' : 'blue'
    }));
    const warehouseMarkers: MapMarker[] = this.warehouses.flatMap((warehouse) => warehouse.location
      ? [{
          location: warehouse.location,
          label: `Kho: ${warehouse.name}`,
          color: 'green'
        }]
      : []);
    const volunteerMarkers: MapMarker[] = this.volunteers.flatMap((volunteer) => volunteer.location
      ? [{
          location: volunteer.location,
          label: `TNV: ${volunteer.fullName} · ${volunteer.status}`,
          color: 'purple'
        }]
      : []);
    this.mapMarkers = [...requestMarkers, ...warehouseMarkers, ...volunteerMarkers];
    this.mapCenter = this.focusedLocation
      ?? this.filteredRequests[0]?.location
      ?? this.warehouses.find((warehouse) => warehouse.location)?.location
      ?? this.volunteers.find((volunteer) => volunteer.location)?.location
      ?? null;
    this.assignedCount = 0;
    this.pendingCount = 0;
    this.urgentCount = 0;
    this.fulfilledCount = 0;
    for (const request of this.requests) {
      if (request.status === 'PartiallyAssigned' || request.status === 'Assigned') this.assignedCount += 1;
      if (request.status === 'Pending') this.pendingCount += 1;
      if (request.urgency >= 4) this.urgentCount += 1;
      if (request.status === 'Fulfilled') this.fulfilledCount += 1;
    }
  }

  urgencyLevel(level: number): 1 | 2 | 3 | 4 | 5 {
    return Math.max(1, Math.min(5, Math.round(level))) as 1 | 2 | 3 | 4 | 5;
  }

  itemProgressPercent(quantityFulfilled: number, quantityNeeded: number): number {
    if (quantityNeeded <= 0) return 0;
    return Math.min(100, Math.max(0, quantityFulfilled / quantityNeeded * 100));
  }

  focusRequest(location: GeoLocation): void {
    this.focusedLocation = location;
    this.recomputeState();
  }

  assignRequest(request: ReliefRequestResponse): void {
    void this.router.navigate(['/coordinator/assign'], {
      queryParams: { requestId: request.id }
    });
  }

  loadRequests(): void {
    this.requestsLoading = true;
    this.requestsError = false;
    this.reliefRequests.list().subscribe({
      next: (requests) => {
        this.requests = requests;
        this.requestsLoading = false;
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.requestsLoading = false;
        this.requestsError = true;
        this.showError('Không tải được danh sách yêu cầu', error);
      }
    });
  }

  loadEvents(): void {
    this.eventsLoading = true;
    this.eventsError = false;
    this.catalog.events().subscribe({
      next: (events) => {
        this.events = events;
        this.eventOptions.splice(1, this.eventOptions.length - 1, ...events.map((event) => ({
          label: event.name,
          value: event.id
        })));
        this.eventsLoading = false;
      },
      error: (error: unknown) => {
        this.eventsLoading = false;
        this.eventsError = true;
        this.showError('Không tải được danh sách sự kiện', error);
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
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.warehousesLoading = false;
        this.warehousesError = true;
        this.showError('Không tải được vị trí kho hàng', error);
      }
    });
  }

  loadVolunteers(): void {
    this.volunteersLoading = true;
    this.volunteersError = false;
    this.volunteersApi.list().subscribe({
      next: (volunteers) => {
        this.volunteers = volunteers;
        this.volunteersLoading = false;
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.volunteersLoading = false;
        this.volunteersError = true;
        this.showError('Không tải được vị trí tình nguyện viên', error);
      }
    });
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({
      severity: 'error',
      summary,
      detail: extractErrorMessage(error)
    });
  }
}
