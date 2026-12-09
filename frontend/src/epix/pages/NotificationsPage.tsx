import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const NotificationsPage: React.FC = () => (
  <EpixPage title="Notifications" subtitle="Send in-app notifications and SMS to your clients">
    <EpixPlaceholder feature="Notifications" />
  </EpixPage>
);

export default NotificationsPage;
