import React from 'react';
import EmailsView from '@/components/emails/EmailsView';

export const metadata = {
  title: 'Email quan trọng — LifeOS',
  description: 'Theo dõi và lọc tự động các email quan trọng theo từng ngày từ nhiều tài khoản.',
};

export default function EmailsPage() {
  return <EmailsView />;
}
