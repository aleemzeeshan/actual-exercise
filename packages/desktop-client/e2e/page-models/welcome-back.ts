import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { BudgetPage } from './budget-page';
import { MobileBudgetPage } from './mobile-budget-page';
import { WelcomeBackReviewModal } from './welcome-back-review-modal';

const LAST_SEEN_PREF = 'welcomeBack.lastSeen';

export class WelcomeBackPanel {
  readonly page: Page;
  readonly locator: Locator;
  readonly uncategorizedCount: Locator;
  readonly reviewButton: Locator;
  readonly overspentSection: Locator;
  readonly overspentCategoryNames: Locator;
  readonly overspentCategoryAmounts: Locator;
  readonly moreOverspent: Locator;
  readonly budgetLink: Locator;
  readonly allCaughtUp: Locator;
  readonly dismissButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.locator = page.getByRole('region', { name: 'Welcome back' });
    this.uncategorizedCount = this.locator.getByTestId(
      'welcome-back-uncategorized-count',
    );
    this.reviewButton = this.locator.getByRole('button', { name: 'Review' });
    this.overspentSection = this.locator.getByRole('group', {
      name: 'Overspent this month',
    });
    this.overspentCategoryNames = this.overspentSection.getByTestId(
      'welcome-back-overspent-name',
    );
    this.overspentCategoryAmounts = this.overspentSection.getByTestId(
      'welcome-back-overspent-amount',
    );
    this.moreOverspent = this.overspentSection.getByTestId(
      'welcome-back-overspent-more',
    );
    this.budgetLink = this.overspentSection.getByRole('link', {
      name: 'Go to budget',
    });
    this.allCaughtUp = this.locator.getByTestId('welcome-back-all-caught-up');
    this.dismissButton = this.locator.getByRole('button', { name: 'Dismiss' });
  }

  /**
   * The last visit recorded for the open budget on this device, as the
   * `YYYY-MM-DD` string the app stores, or null when none is stored.
   */
  async lastSeen(): Promise<string | null> {
    return this.page.evaluate(prefName => {
      const key = Object.keys(localStorage).find(k =>
        k.endsWith(`-${prefName}`),
      );
      const raw = key ? localStorage.getItem(key) : null;
      const value: unknown = raw ? JSON.parse(raw) : null;
      return typeof value === 'string' ? value : null;
    }, LAST_SEEN_PREF);
  }

  /**
   * Waits until the app has recorded a visit for the open budget, which it
   * does right after deciding whether to show the panel, and returns it.
   */
  async waitForVisitRecorded(): Promise<string> {
    await expect.poll(() => this.lastSeen()).not.toBeNull();
    const lastSeen = await this.lastSeen();
    if (!lastSeen) {
      throw new Error('No visit recorded for the open budget');
    }
    return lastSeen;
  }

  /**
   * Pretends the last visit was `days` days before the visit the app just
   * recorded (the app's "today"), the way the client's QA tooling does.
   * The app stores it JSON-quoted; `{ plain: true }` writes a bare
   * `YYYY-MM-DD`, which QA tooling may do instead.
   */
  async setLastSeenDaysAgo(days: number, { plain = false } = {}) {
    const today = await this.waitForVisitRecorded();
    const [year, month, day] = today.split('-').map(Number);
    const lastSeen = new Date(Date.UTC(year, month - 1, day - days))
      .toISOString()
      .slice(0, 10);

    await this.page.evaluate(
      ({ prefName, value, plain }) => {
        const key = Object.keys(localStorage).find(k =>
          k.endsWith(`-${prefName}`),
        );
        if (!key) {
          throw new Error(`No ${prefName} stored`);
        }
        localStorage.setItem(key, plain ? value : JSON.stringify(value));
      },
      { prefName: LAST_SEEN_PREF, value: lastSeen, plain },
    );
  }

  /** Reloads the app, which reopens the same budget. */
  async reopenBudget() {
    await this.page.reload();
    await new BudgetPage(this.page).waitFor();
  }

  /** Like `reopenBudget()`, for the narrow (mobile) layout. */
  async reopenMobileBudget() {
    await this.page.reload();
    await new MobileBudgetPage(this.page).waitFor();
  }

  async goToBudget() {
    await this.budgetLink.click();

    const budgetPage = new BudgetPage(this.page);
    await budgetPage.waitFor({ state: 'visible' });
    return budgetPage;
  }

  /**
   * From the next page load on, records whether the "all caught up" message
   * ever appears, even for a moment. Read it with `hasShownAllCaughtUp()`.
   */
  async watchForAllCaughtUp() {
    await this.page.addInitScript(() => {
      new MutationObserver(() => {
        if (
          document.querySelector('[data-testid="welcome-back-all-caught-up"]')
        ) {
          sessionStorage.setItem('e2e-shown-all-caught-up', 'true');
        }
      }).observe(document, { subtree: true, childList: true });
    });
  }

  async hasShownAllCaughtUp(): Promise<boolean> {
    return this.page.evaluate(
      () => sessionStorage.getItem('e2e-shown-all-caught-up') === 'true',
    );
  }

  async review() {
    await this.reviewButton.click();

    const modal = new WelcomeBackReviewModal(this.page);
    await expect(modal.locator).toBeVisible();
    return modal;
  }

  async dismiss() {
    await this.dismissButton.click();
  }
}

/**
 * Adds a payee named `payeeName` with one past transaction per entry in
 * `categoryNames` (in that category), then one uncategorized transaction of
 * -12.34 from them. Returns the payee's id.
 */
export async function addPayeeWithHistory(
  page: Page,
  payeeName: string,
  categoryNames: string[],
): Promise<string> {
  return page.evaluate(
    async ({ payeeName, categoryNames }) => {
      const $send = (
        window as unknown as {
          $send: <T>(type: string, args?: unknown) => Promise<T>;
        }
      ).$send;
      const accounts =
        await $send<{ id: string; name: string }[]>('accounts-get');
      const { list: categories } = await $send<{
        list: { id: string; name: string }[];
      }>('get-categories');
      const bankOfAmerica = accounts.find(a => a.name === 'Bank of America');
      if (!bankOfAmerica) {
        throw new Error('Missing test account');
      }
      const payeeId = await $send<string>('payee-create', { name: payeeName });

      await $send('transactions-batch-update', {
        added: [
          ...categoryNames.map((categoryName, i) => {
            const category = categories.find(c => c.name === categoryName);
            if (!category) {
              throw new Error(`Missing test category ${categoryName}`);
            }
            return {
              id: crypto.randomUUID(),
              account: bankOfAmerica.id,
              date: `2000-01-${String(i + 1).padStart(2, '0')}`,
              amount: -1000,
              payee: payeeId,
              category: category.id,
            };
          }),
          {
            id: crypto.randomUUID(),
            account: bankOfAmerica.id,
            date: '2000-02-01',
            amount: -1234,
            payee: payeeId,
          },
        ],
      });
      return payeeId;
    },
    { payeeName, categoryNames },
  );
}
