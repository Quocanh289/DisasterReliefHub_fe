import { effect, Injectable, inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import type { HubConnection } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AssignmentResponse,
  DuplicateReliefRequestResponse,
  NotificationItem
} from '../models/models';
import { extractErrorMessage } from '../utils/api-error.util';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class SignalRService {
  private readonly auth = inject(AuthService);
  private readonly messages = inject(MessageService);
  private readonly duplicateDetectedSubject = new Subject<DuplicateReliefRequestResponse>();
  private readonly receiveNotificationSubject = new Subject<NotificationItem>();
  private readonly assignmentStatusChangedSubject = new Subject<AssignmentResponse>();
  private connection: HubConnection | null = null;
  private generation = 0;

  readonly duplicateDetected$ = this.duplicateDetectedSubject.asObservable();
  readonly receiveNotification$ = this.receiveNotificationSubject.asObservable();
  readonly assignmentStatusChanged$ = this.assignmentStatusChangedSubject.asObservable();

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();
      void this.synchronizeConnection(user?.userId ?? null);
    });
  }

  async disconnect(): Promise<void> {
    this.generation++;
    const connection = this.connection;
    this.connection = null;
    if (!connection) return;

    try {
      await connection.stop();
    } catch (error: unknown) {
      this.reportConnectionFailure(error);
    }
  }

  private async synchronizeConnection(userId: string | null): Promise<void> {
    const generation = ++this.generation;
    const previousConnection = this.connection;
    this.connection = null;

    if (previousConnection) {
      try {
        await previousConnection.stop();
      } catch (error: unknown) {
        this.reportConnectionFailure(error);
      }
    }

    if (generation !== this.generation || !userId) return;

    try {
      const { HubConnectionBuilder } = await import('@microsoft/signalr');
      if (generation !== this.generation) return;

      const connection = new HubConnectionBuilder()
        .withUrl(new URL('/hubs/notifications', environment.apiUrl).toString(), {
          accessTokenFactory: () => this.auth.currentUser()?.accessToken ?? ''
        })
        .withAutomaticReconnect()
        .build();
      this.connection = connection;

      connection.on('DuplicateDetected', (payload: DuplicateReliefRequestResponse) => {
        this.duplicateDetectedSubject.next(payload);
      });
      connection.on('ReceiveNotification', (payload: NotificationItem) => {
        this.receiveNotificationSubject.next(payload);
      });
      connection.on('AssignmentStatusChanged', (payload: AssignmentResponse) => {
        this.assignmentStatusChangedSubject.next(payload);
      });

      let connected = false;
      connection.onclose((error) => {
        if (connected && this.connection === connection && error) {
          this.reportConnectionFailure(error);
        }
      });

      await connection.start();
      connected = true;
    } catch (error: unknown) {
      if (generation === this.generation) {
        this.connection = null;
        this.reportConnectionFailure(error);
      }
    }
  }

  private reportConnectionFailure(error: unknown): void {
    this.messages.add({
      severity: 'warn',
      summary: 'Thông báo thời gian thực chưa khả dụng',
      detail: extractErrorMessage(error)
    });
  }
}
