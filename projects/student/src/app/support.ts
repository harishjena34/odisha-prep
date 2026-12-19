export const supportEmail = 'general.inquirie@gmail.com';
export const pages = [
  { hash: '#privacy', title: 'Privacy Policy' },
  { hash: '#terms', title: 'Terms & Conditions' },
  { hash: '#refunds', title: 'Refund & Cancellation Policy' },
  { hash: '#contact', title: 'Contact Us' },
] as const;
export type SupportPage = typeof pages[number];
