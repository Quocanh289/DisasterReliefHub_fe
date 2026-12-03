import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AllocationPlan, AllocationPlanActionDto, CreateAllocationPlanDto } from '../models/models';

@Injectable({ providedIn: 'root' })
export class AllocationPlanService {
  private readonly endpoint = `${environment.apiUrl}/allocation-plans`;

  constructor(private readonly http: HttpClient) {}

  create(body: CreateAllocationPlanDto): Observable<AllocationPlan> {
    return this.http.post<AllocationPlan>(this.endpoint, body);
  }

  getAll(): Observable<AllocationPlan[]> {
    return this.http.get<AllocationPlan[]>(this.endpoint);
  }

  getById(id: string): Observable<AllocationPlan> {
    return this.http.get<AllocationPlan>(`${this.endpoint}/${encodeURIComponent(id)}`);
  }

  approve(id: string, body: AllocationPlanActionDto = {}): Observable<AllocationPlan> {
    return this.http.post<AllocationPlan>(
      `${this.endpoint}/${encodeURIComponent(id)}/approve`,
      body
    );
  }

  reject(id: string, body: { note: string }): Observable<AllocationPlan> {
    return this.http.post<AllocationPlan>(
      `${this.endpoint}/${encodeURIComponent(id)}/reject`,
      body
    );
  }
}
