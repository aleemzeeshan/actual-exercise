import type { Locator, Page } from '@playwright/test';

export class WelcomeBackPanel {
  readonly page: Page;
  readonly panel: Locator;
  readonly heading: Locator;
  readonly dismissButton: Locator;
  readonly uncategorizedSummary: Locator;
  readonly reviewButton: Locator;
  readonly overspentList: Locator;
  readonly goToBudgetButton: Locator;
  readonly reviewModal: Locator;
  readonly acceptAllButton: Locator;
  readonly undoButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.panel = page.getByTestId('welcome-back-panel');
    this.heading = this.panel.getByRole('heading', { name: 'Welcome back' });
    this.dismissButton = this.panel.getByRole('button', {
      name: 'Dismiss welcome back panel',
    });
    this.uncategorizedSummary = this.panel.getByTestId(
      'welcome-back-uncategorized',
    );
    this.reviewButton = this.panel.getByRole('button', { name: 'Review' });
    this.overspentList = this.panel.getByRole('list', {
      name: 'Overspent this month',
    });
    this.goToBudgetButton = this.panel.getByRole('button', {
      name: 'Go to budget',
    });
    this.reviewModal = page.getByRole('dialog', {
      name: 'Review uncategorized transactions',
    });
    this.acceptAllButton = this.reviewModal.getByRole('button', {
      name: 'Accept all',
    });
    this.undoButton = this.panel.getByRole('button', { name: 'Undo' });
  }

  reviewCategoryInput(payee: string) {
    return this.reviewModal.getByLabel(`Category for ${payee}`);
  }

  async chooseReviewCategory(payee: string, category: string) {
    const input = this.reviewCategoryInput(payee);
    await input.click();
    await input.selectText();
    await input.pressSequentially(category);
    await this.page.keyboard.press('Enter');
  }

  /**
   * Simulates time away the way QA tooling does: set the budget's
   * `welcomeBack.lastSeen` local pref, then reopen the budget on the current
   * page.
   */
  async reopenBudgetLastSeenOn(
    lastSeen: string,
    { format = 'json' }: { format?: 'json' | 'bare' } = {},
  ) {
    await this.setLastSeen(lastSeen, format);
    await this.page.reload();
    // Wait for the budget to load on whichever page it reopens to.
    await this.page.getByText('All accounts').first().waitFor();
  }

  /** The stored `welcomeBack.lastSeen` value, exactly as in localStorage. */
  async storedLastSeen() {
    return this.page.evaluate(() => {
      const key = Object.keys(localStorage).find(k =>
        k.endsWith('-welcomeBack.lastSeen'),
      );
      return key ? localStorage.getItem(key) : null;
    });
  }

  async setLastSeen(lastSeen: string, format: 'json' | 'bare' = 'json') {
    await this.page.evaluate(
      ({ value, format }) => {
        const key = Object.keys(localStorage).find(k =>
          k.endsWith('-welcomeBack.lastSeen'),
        );
        if (!key) {
          throw new Error('welcomeBack.lastSeen pref was never written');
        }
        localStorage.setItem(
          key,
          format === 'json' ? JSON.stringify(value) : value,
        );
      },
      { value: lastSeen, format },
    );
  }
}
