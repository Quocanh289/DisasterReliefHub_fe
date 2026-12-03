import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { GeoLocation, UpdateVolunteerProfileRequest, VolunteerProfile } from '../../../core/models/models';
import { VolunteerService } from '../../../core/services/volunteer.service';
import { extractErrorMessage } from '../../../core/utils/api-error.util';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MapPickerComponent } from '../../../shared/components/map-picker/map-picker.component';
import { StatusTagComponent } from '../../../shared/components/status-tag/status-tag.component';

interface SkillOption {
  label: string;
  value: string;
}

const SKILL_SUGGESTIONS: SkillOption[] = [
  { label: 'Sơ cứu (FirstAid)', value: 'FirstAid' },
  { label: 'Lái xe', value: 'Lái xe' },
  { label: 'Bơi lội', value: 'Bơi lội' },
  { label: 'Nấu ăn', value: 'Nấu ăn' },
  { label: 'Hậu cần', value: 'Hậu cần' }
];

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    ButtonModule,
    EmptyStateComponent,
    InputNumberModule,
    InputTextModule,
    MapPickerComponent,
    MultiSelectModule,
    StatusTagComponent,
    ToggleSwitchModule
  ],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss'
})
export class ProfileComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);
  private readonly volunteersApi = inject(VolunteerService);

  profile: VolunteerProfile | null = null;
  loading = true;
  loadError = false;
  savingProfile = false;
  savingStatus = false;
  skillOptions: SkillOption[] = SKILL_SUGGESTIONS;

  readonly availabilityControl = this.fb.nonNullable.control(false);
  readonly profileForm = this.fb.group({
    skills: this.fb.nonNullable.control<string[]>([]),
    skillDraft: this.fb.nonNullable.control(''),
    serviceRadiusKm: this.fb.nonNullable.control(15, [
      Validators.required,
      Validators.min(0.1)
    ]),
    location: this.fb.control<GeoLocation | null>(null)
  });

  ngOnInit(): void {
    this.loadProfile();
  }

  get isBusy(): boolean {
    return this.profile?.status === 'Busy';
  }

  get location(): GeoLocation | null {
    return this.profileForm.controls.location.value;
  }

  loadProfile(): void {
    this.loading = true;
    this.loadError = false;
    this.volunteersApi.mine().subscribe({
      next: (profile) => {
        this.setProfile(profile);
        this.loading = false;
      },
      error: (error: unknown) => {
        this.loading = false;
        this.loadError = true;
        this.showError('Không tải được hồ sơ tình nguyện viên', error);
      }
    });
  }

  onAvailabilityChange(available: boolean): void {
    if (!this.profile || this.isBusy || this.savingStatus) {
      this.availabilityControl.setValue(this.profile?.status === 'Available');
      return;
    }

    const nextStatus = available ? 'Available' : 'Offline';
    if (nextStatus === this.profile.status) return;

    const previousStatus = this.profile.status;
    this.savingStatus = true;
    this.volunteersApi.updateStatus(nextStatus).subscribe({
      next: (profile) => {
        this.setProfile(profile);
        this.savingStatus = false;
        this.messages.add({
          severity: 'success',
          summary: 'Đã cập nhật trạng thái',
          detail: profile.status === 'Available' ? 'Bạn đang sẵn sàng nhận nhiệm vụ.' : 'Bạn đang ngoại tuyến.'
        });
      },
      error: (error: unknown) => {
        this.savingStatus = false;
        this.availabilityControl.setValue(previousStatus === 'Available');
        this.showError('Không thể cập nhật trạng thái', error);
      }
    });
  }

  addSkill(): void {
    const newSkill = this.profileForm.controls.skillDraft.value.trim();
    if (!newSkill) return;
    const skills = this.profileForm.controls.skills.value;
    if (skills.some((skill) => skill.toLocaleLowerCase() === newSkill.toLocaleLowerCase())) {
      this.messages.add({
        severity: 'info',
        summary: 'Kỹ năng đã có',
        detail: 'Kỹ năng này đã nằm trong hồ sơ của bạn.'
      });
      return;
    }
    this.profileForm.controls.skills.setValue([...skills, newSkill]);
    this.refreshSkillOptions([...skills, newSkill]);
    this.profileForm.controls.skills.markAsDirty();
    this.profileForm.controls.skillDraft.setValue('');
  }

  onLocationChange(location: GeoLocation): void {
    this.profileForm.controls.location.setValue(location);
    this.profileForm.controls.location.markAsDirty();
  }

  clearLocation(): void {
    this.profileForm.controls.location.setValue(null);
    this.profileForm.controls.location.markAsDirty();
  }

  saveProfile(): void {
    if (!this.profile || this.profileForm.invalid || this.savingProfile || this.loading) {
      this.profileForm.markAllAsTouched();
      return;
    }

    const values = this.profileForm.getRawValue();
    const location = values.location;
    const payload: UpdateVolunteerProfileRequest = {
      skills: values.skills.map((skill) => skill.trim()).filter(Boolean),
      serviceRadiusKm: values.serviceRadiusKm,
      longitude: location?.longitude ?? null,
      latitude: location?.latitude ?? null
    };

    this.savingProfile = true;
    this.volunteersApi.updateMine(payload).subscribe({
      next: (profile) => {
        this.setProfile(profile);
        this.savingProfile = false;
        this.messages.add({
          severity: 'success',
          summary: 'Đã lưu hồ sơ',
          detail: 'Thông tin tình nguyện viên đã được cập nhật.'
        });
      },
      error: (error: unknown) => {
        this.savingProfile = false;
        this.showError('Không thể lưu hồ sơ', error);
      }
    });
  }

  cancelEdits(): void {
    if (this.profile) this.setProfile(this.profile);
  }

  private setProfile(profile: VolunteerProfile): void {
    this.profile = profile;
    this.refreshSkillOptions(profile.skills);
    this.profileForm.reset({
      skills: [...profile.skills],
      skillDraft: '',
      serviceRadiusKm: profile.serviceRadiusKm,
      location: profile.location
    });
    this.availabilityControl.setValue(profile.status === 'Available');
  }

  private refreshSkillOptions(skills: string[]): void {
    const customOptions = skills
      .filter((skill) => !SKILL_SUGGESTIONS.some((suggestion) => suggestion.value === skill))
      .map((skill) => ({ label: skill, value: skill }));
    this.skillOptions = [...SKILL_SUGGESTIONS, ...customOptions];
  }

  private showError(summary: string, error: unknown): void {
    this.messages.add({
      severity: 'error',
      summary,
      detail: extractErrorMessage(error)
    });
  }
}
