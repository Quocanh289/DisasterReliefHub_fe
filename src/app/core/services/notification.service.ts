import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, switchMap, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { NotificationItem } from '../models/models';

@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly itemsSubject = new BehaviorSubject<NotificationItem[]>([]);
  readonly items$ = this.itemsSubject.asObservable();

  constructor(private http: HttpClient) {}

  mine(): Observable<NotificationItem[]> {
    return this.http.get<NotificationItem[]>(`${environment.apiUrl}/notifications/mine`).pipe(
      tap((items) => this.mergeServerItems(items)),
      switchMap(() => this.items$)
    );
  }

  addRealtimeNotification(notification: NotificationItem): void {
    const updated = [
      notification,
      ...this.itemsSubject.value.filter((item) => item.id !== notification.id)
    ].slice(0, 100);
    this.itemsSubject.next(updated);
  }

  private mergeServerItems(items: NotificationItem[]): void {
    const mergedById = new Map(items.map((item) => [item.id, item]));
    for (const item of this.itemsSubject.value) {
      if (!mergedById.has(item.id)) mergedById.set(item.id, item);
    }

    const merged = [...mergedById.values()]
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, 100);
    this.itemsSubject.next(merged);
  }
}
