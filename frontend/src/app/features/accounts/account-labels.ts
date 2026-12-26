import { AccountType } from '@app/core/models/models';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  Bank: 'Bank account', Cash: 'Cash', CreditCard: 'Credit card', Wallet: 'Wallet / UPI', Investment: 'Investment', Loan: 'Loan',
};
