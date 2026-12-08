import type { Locator, Page } from '@playwright/test';

export class WelcomeBackReviewModal {
  readonly page: Page;
  readonly locator: Locator;
  readonly rows: Locator;
  readonly acceptAllButton: Locator;
  readonly categorizedSummary: Locator;
  readonly undoButton: Locator;
  readonly doneButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.locator = page.getByTestId('welcome-back-review-modal');
    this.rows = this.locator.getByTestId('welcome-back-review-row');
    this.acceptAllButton = this.locator.getByRole('button', {
      name: 'Accept all',
    });
    this.categorizedSummary = this.locator.getByTestId(
      'welcome-back-categorized-summary',
    );
    this.undoButton = this.locator.getByRole('button', { name: 'Undo' });
    this.doneButton = this.locator.getByRole('button', { name: 'Done' });
  }

  /** The row of the transaction from `payeeName`. */
  row(payeeName: string) {
    return this.rows.filter({ hasText: payeeName });
  }

  /** The category field of the transaction from `payeeName`. */
  category(payeeName: string) {
    return this.row(payeeName).getByRole('textbox', { name: 'Category' });
  }
}
