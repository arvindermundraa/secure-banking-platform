import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';
import { BankService } from './bank.service';

const ignore = { next: () => {}, error: () => {} };

describe('BankService payments', () => {
  let http: HttpTestingController;
  let bank: BankService;
  let auth: AuthService;
  let router: jasmine.SpyObj<Router>;

  /** A new injector is what a page reload gives; sessionStorage is kept. */
  function startApp(): void {
    TestBed.resetTestingModule();
    router = jasmine.createSpyObj('Router', ['navigate']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    bank = TestBed.inject(BankService);
    auth = TestBed.inject(AuthService);
  }

  function login(user: string, expiresInSeconds = 1800): void {
    auth.login(user, 'password').subscribe();
    http.expectOne((r) => r.url.endsWith('/auth/login')).flush({ token: 't', expiresInSeconds });
    bank.loadPending();
  }

  const key = (r: TestRequest) => r.request.headers.get('Idempotency-Key');
  const post = (path: string) => http.expectOne((r) => r.method === 'POST' && r.url.endsWith(path));
  const answer = (r: TestRequest, status: number) => r.flush({ error: 'x' }, { status, statusText: 'x' });
  const loseAnswer = (r: TestRequest) => r.error(new ProgressEvent('error'));

  /** Sends a $30 transfer whose answer is lost and returns its key. */
  function lostTransfer(): string | null {
    bank.transfer(1, 2, 30).subscribe(ignore);
    const request = post('/transfer');
    loseAnswer(request);
    return key(request);
  }

  beforeEach(() => {
    sessionStorage.clear();
    startApp();
    login('alice');
  });
  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('uses a new key for each of two identical payments', () => {
    bank.deposit(1, 7).subscribe();
    const first = post('/1/deposit');
    first.flush({});
    bank.deposit(1, 7).subscribe();
    const second = post('/1/deposit');
    second.flush({});
    expect(key(first)).toBeTruthy();
    expect(key(second)).not.toBe(key(first));
    expect(bank.pending()).toBeNull();
  });

  it('retries with the same key and body, then forgets the payment', () => {
    const lost = lostTransfer();
    bank.retry(bank.pending()!).subscribe();
    const again = post('/transfer');
    expect(key(again)).toBe(lost);
    expect(again.request.body).toEqual({ fromAccountId: 1, toAccountId: 2, amount: 30 });
    again.flush({});
    expect(bank.pending()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('sends a genuine new payment under a new key after the user dismisses the old one', () => {
    bank.deposit(1, 7).subscribe(ignore);
    const lost = post('/1/deposit');
    loseAnswer(lost);
    bank.forget(bank.pending()!);
    bank.deposit(1, 7).subscribe();
    const separate = post('/1/deposit');
    expect(key(separate)).not.toBe(key(lost));
    separate.flush({});
  });

  it('keeps the key when the login has expired by the time of the retry', () => {
    const lost = lostTransfer();
    bank.retry(bank.pending()!).subscribe(ignore);
    answer(post('/transfer'), 401);
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
    login('alice');
    expect(bank.pending()?.key).toBe(lost!);
  });

  it('keeps the key across a page reload, even before any answer', () => {
    bank.transfer(1, 2, 30).subscribe(ignore);
    const sent = key(post('/transfer'));
    startApp();
    login('alice');
    expect(bank.pending()?.key).toBe(sent!);
  });

  it('does not show the payment to another user', () => {
    lostTransfer();
    startApp();
    login('bob');
    expect(bank.pending()).toBeNull();
  });

  for (const status of [400, 401, 403, 404, 422]) {
    it(`forgets a first attempt refused with ${status}`, () => {
      bank.transfer(1, 2, 30).subscribe(ignore);
      answer(post('/transfer'), status);
      expect(bank.pending()).toBeNull();
    });
  }

  for (const status of [409, 500, 503]) {
    it(`keeps a payment answered with ${status}`, () => {
      bank.transfer(1, 2, 30).subscribe(ignore);
      answer(post('/transfer'), status);
      expect(bank.pending()).not.toBeNull();
    });
  }

  it('sends the user to the login page when the browser already dropped the expired token', () => {
    login('alice', -1);
    bank.accounts().subscribe(ignore);
    const list = http.expectOne((r) => r.url.endsWith('/accounts'));
    expect(list.request.headers.has('Authorization')).toBeFalse();
    answer(list, 401);
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('stays on the login page after a wrong password', () => {
    auth.login('alice', 'wrong').subscribe(ignore);
    answer(post('/auth/login'), 401);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
