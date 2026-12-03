import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { GeoLocation, VolunteerProfile, VolunteerStatus } from '../../../core/models/models';
import { VolunteerService } from '../../../core/services/volunteer.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MapMarker, MapPickerComponent } from '../../../shared/components/map-picker/map-picker.component';
import { StatusTagComponent } from '../../../shared/components/status-tag/status-tag.component';

interface StatusOption {
  label: string;
  value: VolunteerStatus | '';
}

@Component({
  selector: 'app-coordinator-volunteers',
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
    TagModule
  ],
  templateUrl: './coordinator-volunteers.component.html',
  styleUrl: './coordinator-volunteers.component.scss'
})
export class CoordinatorVolunteersComponent implements OnInit {
  private readonly messages = inject(MessageService);
  private readonly volunteersApi = inject(VolunteerService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  volunteers: VolunteerProfile[] = [];
  skillOptions: Array<{ label: string; value: string }> = [{ label: 'Tất cả kỹ năng', value: '' }];
  filteredVolunteers: VolunteerProfile[] = [];
  mapMarkers: MapMarker[] = [];
  mapCenter: GeoLocation | null = null;
  loading = true;
  loadError = false;
  focusedLocation: GeoLocation | null = null;

  readonly filters = this.fb.nonNullable.group({
    status: '' as VolunteerStatus | '',
    search: '',
    skill: ''
  });
  readonly statusOptions: StatusOption[] = [
    { label: 'Tất cả trạng thái', value: '' },
    { label: 'Available', value: 'Available' },
    { label: 'Busy', value: 'Busy' },
    { label: 'Offline', value: 'Offline' }
  ];

  ngOnInit(): void {
    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.recomputeState());
    this.recomputeState();
    this.loadVolunteers();
  }

  private recomputeState(): void {
    const { status, search, skill } = this.filters.getRawValue();
    const query = search.trim().toLocaleLowerCase();
    this.skillOptions = [
      { label: 'Tất cả kỹ năng', value: '' },
      ...[...new Set(this.volunteers.flatMap((volunteer) => volunteer.skills))]
        .sort((left, right) => left.localeCompare(right, 'vi'))
        .map((entry) => ({ label: entry, value: entry }))
    ];
    this.filteredVolunteers = this.volunteers.filter((volunteer) =>
      (!status || volunteer.status === status)
      && (!skill || volunteer.skills.includes(skill))
      && (!query || volunteer.fullName.toLocaleLowerCase().includes(query) || volunteer.email.toLocaleLowerCase().includes(query))
    );
    this.mapMarkers = this.filteredVolunteers.flatMap((volunteer) => volunteer.location
      ? [{
          location: volunteer.location,
          label: `${volunteer.fullName} · ${volunteer.status}`,
          color: volunteer.status === 'Available' ? 'green' : volunteer.status === 'Busy' ? 'orange' : 'blue'
        }]
      : []);
    this.mapCenter = this.focusedLocation
      ?? this.filteredVolunteers.find((volunteer) => volunteer.location)?.location
      ?? null;
  }

  focusVolunteer(location: GeoLocation): void {
    this.focusedLocation = location;
    this.recomputeState();
  }

  loadVolunteers(): void {
    this.loading = true;
    this.loadError = false;
    this.volunteersApi.list().subscribe({
      next: (volunteers) => {
        this.volunteers = volunteers;
        this.loading = false;
        this.recomputeState();
      },
      error: (error: unknown) => {
        this.loading = false;
        this.loadError = true;
        this.messages.add({
          severity: 'error',
          summary: 'Không tải được danh sách tình nguyện viên',
          detail: extractErrorMessage(error)
        });
      }
    });
  }
}
