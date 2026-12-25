import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AccountsComponent } from './accounts.component';

describe('AccountsComponent payment with an unknown outcome', () => {
  let http: HttpTestingController;
  let page: ComponentFixture<AccountsComponent>;

  const button = (text: string) =>
    [...page.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) =>
      b.textContent!.includes(text),
    ) as HTMLButtonElement | undefined;

  function loadAccounts(): void {
    const account = { id: 1, maskedNumber: '****1234', balance: 100, createdAt: '2026-01-01T00:00:00Z' };
    http.match((r) => r.method === 'GET').forEach((r) => r.flush([account]));
    page.detectChanges();
  }

  function deposit(amount: number): void {
    page.componentInstance.depositForm.setValue({ accountId: 1, amount });
    page.detectChanges();
    button('Deposit')!.click();
  }

  const depositRequest = () => http.expectOne((r) => r.url.endsWith('/1/deposit'));

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      imports: [AccountsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    page = TestBed.createComponent(AccountsComponent);
    page.detectChanges();
    loadAccounts();
    deposit(7);
    depositRequest().error(new ProgressEvent('error'));
    loadAccounts();
  });
  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('asks the user and blocks new payments', () => {
    expect(page.nativeElement.querySelector('.warning').textContent).toContain('$7.00');
    expect(page.nativeElement.querySelector('.message')).toBeNull();
    expect(button('Deposit')!.disabled).toBeTrue();
    page.componentInstance.deposit();
    http.expectNone((r) => r.method === 'POST');
  });

  it('allows payments again after a successful retry', () => {
    button('Try again')!.click();
    depositRequest().flush({});
    loadAccounts();
    expect(page.nativeElement.querySelector('.warning')).toBeNull();
    expect(page.nativeElement.querySelector('.message').textContent).toContain('Deposit complete.');
    deposit(3);
    depositRequest().flush({});
    loadAccounts();
  });

  it('sends a separate identical payment after dismissing', () => {
    button('dismiss')!.click();
    loadAccounts();
    expect(page.nativeElement.querySelector('.warning')).toBeNull();
    deposit(7);
    depositRequest().flush({});
    loadAccounts();
  });
});
