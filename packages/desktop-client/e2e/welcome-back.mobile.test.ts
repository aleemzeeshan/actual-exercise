import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { ConfigurationPage } from './page-models/configuration-page';
import {
  addPayeeWithHistory,
  WelcomeBackPanel,
} from './page-models/welcome-back';

test.describe('Welcome back panel on mobile', () => {
  let page: Page;
  let configurationPage: ConfigurationPage;
  let welcomeBack: WelcomeBackPanel;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    configurationPage = new ConfigurationPage(page);
    welcomeBack = new WelcomeBackPanel(page);

    await page.setViewportSize({
      width: 350,
      height: 600,
    });
    await page.goto('/');
    await configurationPage.createTestFile();
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('Review then Accept all categorizes the transactions', async () => {
    await addPayeeWithHistory(page, 'Welcome Back Bakery', ['Food']);
    await addPayeeWithHistory(page, 'Welcome Back Gym', ['General']);
    await welcomeBack.setLastSeenDaysAgo(8);
    await welcomeBack.reopenMobileBudget();
    await expect(welcomeBack.uncategorizedCount).toHaveText(
      '2 transactions need a category',
    );

    const review = await welcomeBack.review();
    await review.acceptAllButton.click();

    await expect(review.categorizedSummary).toHaveText(
      'Categorized 2 transactions',
    );
    await review.doneButton.click();
    await expect(review.locator).toBeHidden();
    await expect(welcomeBack.uncategorizedCount).toBeHidden();
  });
});
