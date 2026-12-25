import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments';
import { AuthService } from './auth.service';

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

/** A deposit or transfer that was sent and has no definite answer yet. */
export interface PendingPayment {
  key: string;
  user: string;
  accountId: number;
  /** Null for a deposit. */
  toAccountId: number | null;
  amount: number;
  sentAt: string;
}

@Injectable({ providedIn: 'root' })
export class BankService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private base = `${environment.apiUrl}/accounts`;

  /**
   * The payment whose outcome is unknown. Only the user can say whether an identical payment is a
   * retry or a new one, so the page asks instead of guessing, and blocks new payments until then.
   */
  readonly pending = signal<PendingPayment | null>(null);

  /** Reads the signed-in user's pending payment, which survives a page reload and a new login. */
  loadPending(): void {
    const saved = sessionStorage.getItem(this.storageKey(this.auth.username()));
    this.pending.set(saved ? JSON.parse(saved) : null);
  }

  /** Sends the pending payment again with its original key, so the server applies it at most once. */
  retry(payment: PendingPayment): Observable<Account> {
    return this.send(payment, true);
  }

  /** Forgets a payment once it is settled or the user has checked what happened to it. */
  forget(payment: PendingPayment): void {
    const storageKey = this.storageKey(payment.user);
    const saved = sessionStorage.getItem(storageKey);
    if (saved && JSON.parse(saved).key === payment.key) sessionStorage.removeItem(storageKey);
    if (this.pending()?.key === payment.key) this.pending.set(null);
  }

  private pay(accountId: number, toAccountId: number | null, amount: number): Observable<Account> {
    const payment: PendingPayment = {
      key: crypto.randomUUID(),
      user: this.auth.username(),
      accountId,
      toAccountId,
      amount,
      sentAt: new Date().toISOString(),
    };
    // Saved before sending: the page may be reloaded before the answer arrives.
    sessionStorage.setItem(this.storageKey(payment.user), JSON.stringify(payment));
    this.pending.set(payment);
    return this.send(payment, false);
  }

  private send(p: PendingPayment, isRetry: boolean): Observable<Account> {
    const [url, body] =
      p.toAccountId === null
        ? [`${this.base}/${p.accountId}/deposit`, { amount: p.amount }]
        : [`${this.base}/transfer`, { fromAccountId: p.accountId, toAccountId: p.toAccountId, amount: p.amount }];
    return this.http.post<Account>(url, body, { headers: { 'Idempotency-Key': p.key } }).pipe(
      tap({
        next: () => this.forget(p),
        error: (e: HttpErrorResponse) => {
          // These answers mean the payment was refused. A 401 or 403 is given before the key is
          // looked up, so on a retry it says nothing about the first attempt.
          const refused = [400, 404, 422].includes(e.status) || (!isRetry && [401, 403].includes(e.status));
          if (refused) this.forget(p);
        },
      }),
    );
  }

  private storageKey(user: string): string {
    return `pendingPayment:${user}`;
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
    return this.pay(id, null, amount);
  }

  transfer(fromAccountId: number, toAccountId: number, amount: number): Observable<Account> {
    return this.pay(fromAccountId, toAccountId, amount);
  }
}
