import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TableModule } from 'primeng/table';
import { TextareaModule } from 'primeng/textarea';
import {
  DuplicateReliefRequestResponse,
  GeoLocation,
  ReliefRequestItemResponse,
  ResolveDuplicateDto
} from '../../../core/models/models';
import { ReliefRequestService } from '../../../core/services/relief-request.service';
import { SignalRService } from '../../../core/services/signalr.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MapMarker, MapPickerComponent } from '../../../shared/components/map-picker/map-picker.component';

type DuplicateResolutionAction = ResolveDuplicateDto['action'];

@Component({
  selector: 'app-coordinator-duplicate-requests',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ButtonModule,
    DialogModule,
    EmptyStateComponent,
    MapPickerComponent,
    TableModule,
    TextareaModule
  ],
  templateUrl: './coordinator-duplicate-requests.component.html',
  styleUrl: './coordinator-duplicate-requests.component.scss'
})
export class CoordinatorDuplicateRequestsComponent implements OnInit {
  private readonly reliefRequests = inject(ReliefRequestService);
  private readonly realtime = inject(SignalRService);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  duplicates: DuplicateReliefRequestResponse[] = [];
  selectedDuplicate: DuplicateReliefRequestResponse | null = null;
  mapMarkers: MapMarker[] = [];
  mapCenter: GeoLocation | null = null;
  sharedItemIds = new Set<string>();
  loading = false;
  loadError = false;
  dialogVisible = false;
  resolutionAction: DuplicateResolutionAction | null = null;
  resolutionNote = '';
  resolving = false;

  ngOnInit(): void {
    this.realtime.duplicateDetected$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadDuplicates());
    this.loadDuplicates();
  }

  loadDuplicates(): void {
    this.loading = true;
    this.loadError = false;
    this.reliefRequests.getDuplicates()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (duplicates) => {
          const selectedId = this.selectedDuplicate?.id;
          this.duplicates = duplicates;
          this.selectedDuplicate = duplicates.find((item) => item.id === selectedId)
            ?? duplicates[0]
            ?? null;
          this.loading = false;
          this.recomputeState();
        },
        error: (error: unknown) => {
          this.loading = false;
          this.loadError = true;
          this.showError('Không tải được danh sách yêu cầu nghi trùng', error);
        }
      });
  }

  selectDuplicate(duplicate: DuplicateReliefRequestResponse): void {
    this.selectedDuplicate = duplicate;
    this.recomputeState();
  }

  openResolutionDialog(action: DuplicateResolutionAction): void {
    this.resolutionAction = action;
    this.resolutionNote = '';
    this.dialogVisible = true;
  }

  closeResolutionDialog(): void {
    if (this.resolving) return;
    this.dialogVisible = false;
    this.resolutionAction = null;
    this.resolutionNote = '';
  }

  confirmResolution(): void {
    const duplicate = this.selectedDuplicate;
    const action = this.resolutionAction;
    if (!duplicate || !action || this.resolving) return;

    const body: ResolveDuplicateDto = { action };
    const note = this.resolutionNote.trim();
    if (note) body.note = note;

    this.resolving = true;
    this.reliefRequests.resolveDuplicate(duplicate.id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.resolving = false;
          this.dialogVisible = false;
          this.resolutionAction = null;
          this.resolutionNote = '';
          this.messages.add({
            severity: 'success',
            summary: action === 'Merge' ? 'Đã gộp yêu cầu' : 'Đã giữ yêu cầu độc lập',
            detail: action === 'Merge'
              ? 'Thông tin đã được gộp vào yêu cầu gốc.'
              : 'Yêu cầu đã được chuyển về trạng thái chờ xử lý.'
          });
          this.duplicates = this.duplicates.filter((item) => item.id !== duplicate.id);
          this.selectedDuplicate = this.duplicates[0] ?? null;
          this.recomputeState();
          this.loadDuplicates();
        },
        error: (error: unknown) => {
          this.resolving = false;
          this.showError('Không thể xử lý yêu cầu nghi trùng', error);
        }
      });
  }

  isSharedItem(item: ReliefRequestItemResponse): boolean {
    return this.sharedItemIds.has(item.itemId);
  }

  private recomputeState(): void {
    const selected = this.selectedDuplicate;
    if (!selected) {
      this.sharedItemIds = new Set<string>();
      this.mapMarkers = [];
      this.mapCenter = null;
      return;
    }

    const originalItemIds = new Set(selected.originalRequest.items.map((item) => item.itemId));
    this.sharedItemIds = new Set(
      selected.items
        .filter((item) => originalItemIds.has(item.itemId))
        .map((item) => item.itemId)
    );
    this.mapMarkers = [
      {
        location: selected.originalRequest.location,
        label: `Yêu cầu gốc · ${selected.originalRequest.requesterName}`,
        color: 'blue'
      },
      {
        location: selected.location,
        label: `Yêu cầu nghi trùng · ${selected.requesterName}`,
        color: 'orange'
      }
    ];
    this.mapCenter = selected.originalRequest.location;
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({
      severity: 'error',
      summary,
      detail: extractErrorMessage(error)
    });
  }
}
