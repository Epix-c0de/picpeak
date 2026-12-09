import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const InboxPage: React.FC = () => (
  <EpixPage title="Inbox" subtitle="Messages from your clients">
    <EpixPlaceholder feature="Inbox" />
  </EpixPage>
);

export default InboxPage;
