import React from 'react';
import { EpixPage, EpixPlaceholder } from '../../components/EpixPage';

const AnalyticsPage: React.FC = () => (
  <EpixPage title="Analytics" subtitle="Revenue, clients, galleries and business insights">
    <EpixPlaceholder feature="Analytics" />
  </EpixPage>
);

export default AnalyticsPage;
