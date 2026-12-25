import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments';

export interface Account {
  id: number;
  maskedNumber: string;
  balance: number;
  createdAt: string;
}

export interface Entry {
  id: number;
  type: string;
  amount: number;
  balanceAfter: number;
  createdAt: string;
}

@Injectable({ providedIn: 'root' })
export class BankService {
  private http = inject(HttpClient);
  private base = `${environment.apiUrl}/accounts`;

  /** Keys of requests whose outcome is unknown, by URL and body. */
  private pendingKeys = new Map<string, string>();

  /**
   * One key per user action. If no answer arrives (network error or 5xx) the money may already have
   * moved, so sending the same request again reuses its key and the server applies it only once.
   */
  private postOnce(url: string, body: object): Observable<Account> {
    const request = `${url} ${JSON.stringify(body)}`;
    const key = this.pendingKeys.get(request) ?? crypto.randomUUID();
    this.pendingKeys.set(request, key);
    return this.http.post<Account>(url, body, { headers: { 'Idempotency-Key': key } }).pipe(
      tap({
        next: () => this.pendingKeys.delete(request),
        error: (e: HttpErrorResponse) => {
          if (e.status >= 400 && e.status < 500) this.pendingKeys.delete(request);
        },
      }),
    );
  }

  accounts(): Observable<Account[]> {
    return this.http.get<Account[]>(this.base);
  }

  open(): Observable<Account> {
    return this.http.post<Account>(this.base, {});
  }

  history(id: number): Observable<Entry[]> {
    return this.http.get<Entry[]>(`${this.base}/${id}/transactions`);
  }

  deposit(id: number, amount: number): Observable<Account> {
    return this.postOnce(`${this.base}/${id}/deposit`, { amount });
  }

  transfer(fromAccountId: number, toAccountId: number, amount: number): Observable<Account> {
    return this.postOnce(`${this.base}/transfer`, { fromAccountId, toAccountId, amount });
  }
}
