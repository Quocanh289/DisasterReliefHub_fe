import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  DisasterEvent,
  DisasterEventStatus,
  DisasterEventType,
  InventoryItem,
  Item,
  UpsertInventoryRequest,
  Warehouse,
  WarehouseStatus
} from '../models/models';

interface DisasterEventApiResponse extends Partial<DisasterEvent> {
  id: string;
  name: string;
}

interface WarehouseApiResponse extends Partial<Warehouse> {
  id: string;
  name: string;
  longitude?: number | null;
  latitude?: number | null;
}

interface CreateEventPayload {
  name: string;
  type: DisasterEventType;
  startAt: string;
  endAt: string | null;
}

interface UpdateEventPayload extends CreateEventPayload {
  status: DisasterEventStatus;
}

interface CreateWarehousePayload {
  name: string;
  address: string;
  capacity: number;
  longitude: number;
  latitude: number;
}

interface UpdateWarehousePayload extends CreateWarehousePayload {
  status: WarehouseStatus;
}

@Injectable({ providedIn: 'root' })
export class CatalogService {
  constructor(private readonly http: HttpClient) {}

  events(): Observable<DisasterEvent[]> {
    return this.http.get<DisasterEventApiResponse[]>(`${environment.apiUrl}/events`)
      .pipe(map((events) => events.map((event) => this.normalizeEvent(event))));
  }

  event(id: string): Observable<DisasterEvent> {
    return this.http.get<DisasterEventApiResponse>(`${environment.apiUrl}/events/${encodeURIComponent(id)}`)
      .pipe(map((event) => this.normalizeEvent(event)));
  }

  createEvent(body: DisasterEvent): Observable<DisasterEvent> {
    const payload = this.createEventPayload(body);
    if (!payload) return throwError(() => new Error('Thời gian bắt đầu sự kiện là bắt buộc.'));
    return this.http.post<DisasterEventApiResponse>(`${environment.apiUrl}/events`, payload)
      .pipe(map((event) => this.normalizeEvent(event)));
  }

  updateEvent(id: string, body: DisasterEvent): Observable<DisasterEvent> {
    const payload = this.updateEventPayload(body);
    if (!payload) return throwError(() => new Error('Thời gian bắt đầu sự kiện là bắt buộc.'));
    return this.http.put<DisasterEventApiResponse>(
      `${environment.apiUrl}/events/${encodeURIComponent(id)}`,
      payload
    ).pipe(map((event) => this.normalizeEvent(event)));
  }

  deleteEvent(id: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/events/${encodeURIComponent(id)}`);
  }

  warehouses(): Observable<Warehouse[]> {
    return this.http.get<WarehouseApiResponse[]>(`${environment.apiUrl}/warehouses`)
      .pipe(map((warehouses) => warehouses.map((warehouse) => this.normalizeWarehouse(warehouse))));
  }

  warehouse(id: string): Observable<Warehouse> {
    return this.http.get<WarehouseApiResponse>(`${environment.apiUrl}/warehouses/${encodeURIComponent(id)}`)
      .pipe(map((warehouse) => this.normalizeWarehouse(warehouse)));
  }

  createWarehouse(body: Warehouse): Observable<Warehouse> {
    const payload = this.createWarehousePayload(body);
    if (!payload) return throwError(() => new Error('Vị trí kho hàng là bắt buộc.'));
    return this.http.post<WarehouseApiResponse>(`${environment.apiUrl}/warehouses`, payload)
      .pipe(map((warehouse) => this.normalizeWarehouse(warehouse)));
  }

  updateWarehouse(id: string, body: Warehouse): Observable<Warehouse> {
    const payload = this.updateWarehousePayload(body);
    if (!payload) return throwError(() => new Error('Vị trí kho hàng là bắt buộc.'));
    return this.http.put<WarehouseApiResponse>(
      `${environment.apiUrl}/warehouses/${encodeURIComponent(id)}`,
      payload
    ).pipe(map((warehouse) => this.normalizeWarehouse(warehouse)));
  }

  deleteWarehouse(id: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/warehouses/${encodeURIComponent(id)}`);
  }

  items(): Observable<Item[]> {
    return this.http.get<Item[]>(`${environment.apiUrl}/items`);
  }

  item(id: string): Observable<Item> {
    return this.http.get<Item>(`${environment.apiUrl}/items/${encodeURIComponent(id)}`);
  }

  createItem(body: Item): Observable<Item> {
    return this.http.post<Item>(`${environment.apiUrl}/items`, body);
  }

  updateItem(id: string, body: Item): Observable<Item> {
    return this.http.put<Item>(`${environment.apiUrl}/items/${encodeURIComponent(id)}`, body);
  }

  deleteItem(id: string): Observable<void> {
    return this.http.delete<void>(`${environment.apiUrl}/items/${encodeURIComponent(id)}`);
  }

  inventories(warehouseId?: string): Observable<InventoryItem[]> {
    const query = warehouseId ? `?warehouseId=${encodeURIComponent(warehouseId)}` : '';
    return this.http.get<InventoryItem[]>(`${environment.apiUrl}/inventories${query}`);
  }

  upsertInventory(body: UpsertInventoryRequest): Observable<InventoryItem> {
    const payload: UpsertInventoryRequest = {
      warehouseId: body.warehouseId,
      itemId: body.itemId,
      quantityOnHand: body.quantityOnHand,
      safetyStock: body.safetyStock
    };
    return this.http.put<InventoryItem>(`${environment.apiUrl}/inventories`, payload);
  }

  private normalizeEvent(event: DisasterEventApiResponse): DisasterEvent {
    const startAt = event.startAt ?? event.startTime ?? '';
    const endAt = event.endAt ?? event.endTime ?? null;
    const status = event.status ?? (event.isActive === false ? 'Closed' : 'Active');
    return {
      ...event,
      startAt,
      endAt,
      status,
      startTime: startAt,
      endTime: endAt ?? undefined,
      isActive: status === 'Active'
    };
  }

  private createEventPayload(body: DisasterEvent): CreateEventPayload | null {
    const startAt = body.startAt ?? body.startTime;
    if (!startAt) return null;
    return {
      name: body.name,
      type: body.type ?? 'Storm',
      startAt,
      endAt: body.endAt ?? body.endTime ?? null
    };
  }

  private updateEventPayload(body: DisasterEvent): UpdateEventPayload | null {
    const payload = this.createEventPayload(body);
    if (!payload) return null;
    return {
      ...payload,
      status: body.status ?? (body.isActive === false ? 'Closed' : 'Active')
    };
  }

  private normalizeWarehouse(warehouse: WarehouseApiResponse): Warehouse {
    const location = warehouse.location ?? (
      warehouse.longitude != null && warehouse.latitude != null
        ? { longitude: warehouse.longitude, latitude: warehouse.latitude }
        : null
    );
    const status = warehouse.status ?? (warehouse.isActive === false ? 'Inactive' : 'Active');
    return {
      ...warehouse,
      location,
      status,
      isActive: status === 'Active'
    };
  }

  private createWarehousePayload(body: Warehouse): CreateWarehousePayload | null {
    if (!body.location) return null;
    return {
      name: body.name,
      address: body.address ?? '',
      capacity: body.capacity ?? 0,
      longitude: body.location.longitude,
      latitude: body.location.latitude
    };
  }

  private updateWarehousePayload(body: Warehouse): UpdateWarehousePayload | null {
    const payload = this.createWarehousePayload(body);
    if (!payload) return null;
    return {
      ...payload,
      status: body.status ?? (body.isActive === false ? 'Inactive' : 'Active')
    };
  }
}
