import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateReliefRequestDto,
  DuplicateReliefRequestResponse,
  ReliefRequestResponse,
  ResolveDuplicateDto
} from '../models/models';

@Injectable({ providedIn: 'root' })
export class ReliefRequestService {
  constructor(private http: HttpClient) {}
  mine(): Observable<ReliefRequestResponse[]> { return this.http.get<ReliefRequestResponse[]>(`${environment.apiUrl}/relief-requests/mine`); }
  list(): Observable<ReliefRequestResponse[]> { return this.http.get<ReliefRequestResponse[]>(`${environment.apiUrl}/relief-requests`); }
  create(body: CreateReliefRequestDto): Observable<ReliefRequestResponse> { return this.http.post<ReliefRequestResponse>(`${environment.apiUrl}/relief-requests`, body); }
  cancel(id: string): Observable<void> { return this.http.post<void>(`${environment.apiUrl}/relief-requests/${id}/cancel`, null); }
  getDuplicates(): Observable<DuplicateReliefRequestResponse[]> {
    return this.http.get<DuplicateReliefRequestResponse[]>(`${environment.apiUrl}/relief-requests/duplicates`);
  }
  resolveDuplicate(id: string, body: ResolveDuplicateDto): Observable<ReliefRequestResponse> {
    return this.http.post<ReliefRequestResponse>(
      `${environment.apiUrl}/relief-requests/${encodeURIComponent(id)}/resolve-duplicate`,
      body
    );
  }
}
